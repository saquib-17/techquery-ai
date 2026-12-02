import { authRepository, AuthRepository } from "./auth.repository.js";
import { PasswordService } from "../../core/security/password.service.js";
import { EmailVerificationTokenService, TokenUtils } from "../../core/security/token.service.js";
import { JwtService } from "../../core/security/jwt.service.js";
import { emailService, type IEmailService } from "../../lib/emailService.js";
import { ConflictError, BadRequestError, UnauthorizedError, ServiceUnavailableError } from "../../core/errors/AppError.js";
import { config } from "../../core/config/index.js";
import { logger } from "../../core/logger/index.js";
import { randomUUID, randomInt, createHash } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { Prisma, type User } from "@prisma/client";
import type {
  RegisterInput,
  VerifyEmailInput,
  ResendVerificationInput,
  LoginInput,
  VerifyOtpInput,
  ResendOtpInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  GoogleAuthInput,
} from "./auth.schemas.js";

// Safe public user projection (never returns passwordHash or internal credentials)
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: string;
  tier: string;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface LoginResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

export interface RefreshResult {
  accessToken: string;
  refreshToken: string;
}

export class AuthService {
  private resendAttempts = new Map<string, { count: number; firstAttempt: number }>();
  private loginAttempts = new Map<string, { count: number; firstAttempt: number }>();
  private refreshAttempts = new Map<string, { count: number; firstAttempt: number }>();

  constructor(
    private repository: AuthRepository = authRepository,
    private mailService: IEmailService = emailService
  ) {}

  /**
   * Registers a new candidate.
   * In production, validates email provider availability BEFORE creating user or token records.
   * If delivery fails, performs safe rollback so no unusable user/token records remain.
   */
  public async register(input: RegisterInput): Promise<{ user: PublicUser; message: string; verificationUrl?: string }> {
    const email = input.email.toLowerCase().trim();

    // 1. Production provider availability pre-check
    if (!this.mailService.isDeliveryAvailable()) {
      throw new ServiceUnavailableError("Registration is temporarily unavailable. Please try again later.");
    }

    // 2. Application-level check
    const existing = await this.repository.findByEmail(email);
    if (existing) {
      throw new ConflictError("An account with this email address already exists", "EMAIL_ALREADY_EXISTS");
    }

    // 3. Hash password with Argon2id
    const passwordHash = await PasswordService.hashPassword(input.password);

    // 4. Generate verification token
    const tokenData = EmailVerificationTokenService.generateVerificationToken();

    // 5. Create user and store token hash in transaction
    let createdUserId: string | null = null;
    try {
      const { user } = await this.repository.createUserWithVerificationToken({
        name: input.name.trim(),
        email,
        passwordHash,
        tokenHash: tokenData.tokenHash,
        tokenExpiresAt: tokenData.expiresAt,
      });

      createdUserId = user.id;

      // 6. Generate 6-digit verification OTP and save
      const otp = randomInt(100000, 1000000).toString();
      const codeHash = createHash("sha256").update(otp).digest("hex");
      const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await this.repository.createOtpCode({
        email: user.email,
        codeHash,
        purpose: "EMAIL_VERIFY",
        expiresAt: otpExpiresAt,
      });

      // Send 6-digit OTP email
      if (this.mailService.sendOtpEmail) {
        try {
          await this.mailService.sendOtpEmail({
            email: user.email,
            name: user.name,
            otp,
            purpose: "EMAIL_VERIFY",
          });
        } catch (emailErr: any) {
          await this.cleanupFailedRegistration(createdUserId);
          throw new ServiceUnavailableError(
            `Unable to deliver verification email: ${emailErr?.message || "Email transport failed"}`
          );
        }
      }

      // 7. Send legacy verification email via abstraction (for backwards-compatibility)
      const deliveryResult = await this.mailService.sendVerificationEmail({
        email: user.email,
        name: user.name,
        token: tokenData.token,
      });

      if (!deliveryResult.delivered) {
        // Rollback: Clean up created user and cascading tokens to prevent unusable registration state
        await this.cleanupFailedRegistration(createdUserId);
        throw new ServiceUnavailableError("Unable to deliver verification email. Please try registering again.");
      }

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          tier: user.tier,
          isVerified: user.isVerified,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
        message: "Account created successfully. Please verify your email address.",
        // Only exposed in non-production environments to assist development / automated testing
        verificationUrl: deliveryResult.verificationUrl,
      };
    } catch (err) {
      // If error occurred after creation, ensure rollback cleanup was attempted
      if (createdUserId && !(err instanceof ServiceUnavailableError)) {
        await this.cleanupFailedRegistration(createdUserId).catch(() => {});
      }

      // Handle database-level concurrent race on duplicate email (P2002)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError("An account with this email address already exists", "EMAIL_ALREADY_EXISTS");
      }
      throw err;
    }
  }

  /**
   * Safely deletes a user (and cascades to tokens) if post-creation email delivery fails.
   */
  private async cleanupFailedRegistration(userId: string): Promise<void> {
    try {
      // Deleting user cascades to email_verification_tokens via FK constraint
      await this.repository.deleteUserById(userId);
    } catch {
      // Ignore cleanup error if record was not persisted
    }
  }

  /**
   * Verifies an account using a single-use verification token.
   * Atomically checks validity, expiration, and marks user as verified.
   * Guarantees race-condition safety: two concurrent requests cannot both succeed.
   */
  public async verifyEmail(input: VerifyEmailInput): Promise<{ message: string; user: PublicUser }> {
    const tokenHash = EmailVerificationTokenService.hashToken(input.token.trim());

    const tokenRecord = await this.repository.findVerificationTokenByHash(tokenHash);
    if (!tokenRecord) {
      throw new BadRequestError("Invalid or expired verification token");
    }

    if (tokenRecord.isUsed) {
      throw new BadRequestError("This verification token has already been used");
    }

    if (tokenRecord.expiresAt < new Date()) {
      throw new BadRequestError("Verification token has expired. Please request a new one.");
    }

    // Atomically mark token used and update user isVerified
    const wasAlreadyVerified = tokenRecord.user.isVerified;
    const updatedUser = await this.repository.markUserVerified(tokenRecord.id, tokenRecord.user.id);
    if (!updatedUser) {
      // Another concurrent request consumed the token between find and update
      throw new BadRequestError("This verification token has already been used");
    }

    if (!wasAlreadyVerified) {
      this.triggerWelcomeEmail(updatedUser.email, updatedUser.name);
    }

    return {
      message: "Email address verified successfully",
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
        tier: updatedUser.tier,
        isVerified: updatedUser.isVerified,
        createdAt: updatedUser.createdAt,
        updatedAt: updatedUser.updatedAt,
      },
    };
  }

  /**
   * Resends verification email.
   * - Prevents user enumeration by returning identical generic success message.
   * - Enforces in-memory sliding-window abuse throttling (max 3 resends per 15 mins per email).
   * - Invalidates prior active tokens and issues a new one.
   */
  public async resendVerification(input: ResendVerificationInput): Promise<{ message: string; verificationUrl?: string }> {
    const email = input.email.toLowerCase().trim();

    // In-memory rate limiting check (3 requests per 15 minutes per email)
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = 3;

    const record = this.resendAttempts.get(email);
    if (record) {
      if (now - record.firstAttempt < windowMs) {
        if (record.count >= maxAttempts) {
          throw new BadRequestError("Too many verification requests. Please try again later.");
        }
        record.count++;
      } else {
        this.resendAttempts.set(email, { count: 1, firstAttempt: now });
      }
    } else {
      this.resendAttempts.set(email, { count: 1, firstAttempt: now });
    }

    const user = await this.repository.findByEmail(email);

    // If user does not exist or is already verified, return generic success message to prevent enumeration
    if (!user || user.isVerified) {
      return {
        message: "If an unverified account with this email exists, a new verification link has been sent.",
      };
    }

    // Invalidate prior active tokens
    await this.repository.invalidateActiveTokensForUser(user.id);

    // Issue new token
    const tokenData = EmailVerificationTokenService.generateVerificationToken();
    await this.repository.createVerificationToken({
      userId: user.id,
      tokenHash: tokenData.tokenHash,
      expiresAt: tokenData.expiresAt,
    });

    const deliveryResult = await this.mailService.sendVerificationEmail({
      email: user.email,
      name: user.name,
      token: tokenData.token,
    });

    return {
      message: "If an unverified account with this email exists, a new verification link has been sent.",
      verificationUrl: deliveryResult.verificationUrl,
    };
  }

  /**
   * Authenticates user with email and password.
   * - Enforces rate limiting on login attempts per email.
   * - Validates password using Argon2id with constant-time verification.
   * - Checks that account is email-verified; throws UnauthorizedError if unverified.
   * - Generates 15-minute access token and 7-day refresh token in a new family.
   */
  public async login(input: LoginInput): Promise<LoginResult> {
    const email = input.email.toLowerCase().trim();

    // 1. In-memory sliding-window rate limit (5 attempts per 15 mins per email)
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = 5;

    const record = this.loginAttempts.get(email);
    if (record) {
      if (now - record.firstAttempt < windowMs) {
        if (record.count >= maxAttempts) {
          throw new UnauthorizedError("Too many login attempts. Please try again later.", "RATE_LIMIT_EXCEEDED");
        }
        record.count++;
      } else {
        this.loginAttempts.set(email, { count: 1, firstAttempt: now });
      }
    } else {
      this.loginAttempts.set(email, { count: 1, firstAttempt: now });
    }

    // 2. Fetch user by email
    const user = await this.repository.findByEmail(email);
    if (!user) {
      // Run dummy verify to mitigate timing attacks against non-existent users
      await PasswordService.verifyPassword(
        "$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHQ$dGVzdGhhc2hkdW1teQ",
        input.password
      ).catch(() => {});
      throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
    }

    // 3. Verify password
    if (!user.passwordHash) {
      throw new UnauthorizedError(
        "This account was created with Google Sign-In. Please sign in with Google or reset your password.",
        "INVALID_CREDENTIALS"
      );
    }

    const isPasswordValid = await PasswordService.verifyPassword(input.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedError("Invalid email or password", "INVALID_CREDENTIALS");
    }

    // Reset login attempt counter on successful credential validation
    this.loginAttempts.delete(email);

    // 4. Verify account status (must be verified)
    if (!user.isVerified) {
      throw new UnauthorizedError(
        "Please verify your email address before logging in",
        "EMAIL_NOT_VERIFIED"
      );
    }

    return this.issueSessionTokens(user);
  }

  /**
   * Refreshes access token and rotates refresh token.
   * - Detects reuse: If presented token is already revoked, ALL tokens in the family are revoked!
   * - Validates token existence and expiry.
   * - Atomically marks presented token as revoked and issues new refresh token in same family.
   */
  public async refreshToken(rawRefreshToken: string): Promise<RefreshResult> {
    if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
      throw new UnauthorizedError("Refresh token is required", "MISSING_REFRESH_TOKEN");
    }

    const tokenHash = TokenUtils.hashToken(rawRefreshToken);

    // Sliding-window abuse throttling for refresh token operations (max 20 requests per 10 minutes per token hash)
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const maxAttempts = 20;

    const record = this.refreshAttempts.get(tokenHash);
    if (record) {
      if (now - record.firstAttempt < windowMs) {
        if (record.count >= maxAttempts) {
          throw new UnauthorizedError("Too many refresh requests. Please try again later.", "RATE_LIMIT_EXCEEDED");
        }
        record.count++;
      } else {
        this.refreshAttempts.set(tokenHash, { count: 1, firstAttempt: now });
      }
    } else {
      this.refreshAttempts.set(tokenHash, { count: 1, firstAttempt: now });
    }

    const tokenRecord = await this.repository.findRefreshTokenByHash(tokenHash);

    if (!tokenRecord) {
      throw new UnauthorizedError("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }

    // --- REUSE DETECTION ---
    if (tokenRecord.isRevoked) {
      // Security Incident: A previously consumed or revoked token was presented again!
      logger.warn(
        { familyId: tokenRecord.familyId, userId: tokenRecord.userId },
        "Security incident: Revoked refresh token reuse detected! Invalidating entire token family."
      );
      await this.repository.revokeFamily(tokenRecord.familyId);
      throw new UnauthorizedError(
        "Invalid session. Please log in again.",
        "TOKEN_REUSE_DETECTED"
      );
    }

    // Expiration check
    if (new Date() > tokenRecord.expiresAt) {
      throw new UnauthorizedError("Refresh token has expired", "REFRESH_TOKEN_EXPIRED");
    }

    // User check (ensure user still exists)
    const user = tokenRecord.user;
    if (!user) {
      throw new UnauthorizedError("User associated with token not found", "USER_NOT_FOUND");
    }

    // Generate new refresh token in same family
    const newRawRefreshToken = TokenUtils.generateSecureToken();
    const newTokenHash = TokenUtils.hashToken(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + config.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    // Atomically rotate: old token becomes isRevoked=true, new token created
    const rotated = await this.repository.rotateRefreshToken(tokenRecord.id, {
      userId: user.id,
      tokenHash: newTokenHash,
      familyId: tokenRecord.familyId,
      expiresAt: newExpiresAt,
    });

    if (!rotated) {
      // Concurrent rotation attempt detected: another concurrent request rotated this token
      logger.warn(
        { familyId: tokenRecord.familyId, userId: tokenRecord.userId },
        "Concurrent refresh token rotation detected; invalidating family."
      );
      await this.repository.revokeFamily(tokenRecord.familyId);
      throw new UnauthorizedError(
        "Invalid session. Please log in again.",
        "TOKEN_REUSE_DETECTED"
      );
    }

    // Issue new 15-minute access token
    const accessToken = JwtService.signAccessToken({
      userId: user.id,
      role: user.role,
      tier: user.tier,
    });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  /**
   * Logs out user by revoking the presented refresh token.
   * Safe to call even if token is absent or already invalid.
   */
  public async logout(rawRefreshToken?: string): Promise<void> {
    if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
      return;
    }

    const tokenHash = TokenUtils.hashToken(rawRefreshToken);
    await this.repository.revokeRefreshTokenByHash(tokenHash);
  }

  /**
   * Logs out user from all devices / active sessions.
   * Revokes all refresh tokens belonging to the user.
   */
  public async logoutAll(userId: string): Promise<number> {
    if (!userId) {
      throw new UnauthorizedError("Unauthorized", "UNAUTHORIZED");
    }

    return this.repository.revokeAllUserRefreshTokens(userId);
  }
  /**
   * Issues JWT access token and rotating HttpOnly refresh token family for an active user.
   */
  private async issueSessionTokens(user: User): Promise<LoginResult> {
    const accessToken = JwtService.signAccessToken({
      userId: user.id,
      role: user.role,
      tier: user.tier,
    });

    const rawRefreshToken = TokenUtils.generateSecureToken();
    const tokenHash = TokenUtils.hashToken(rawRefreshToken);
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    await this.repository.createRefreshToken({
      userId: user.id,
      tokenHash,
      familyId,
      expiresAt,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        tier: user.tier,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  /**
   * Verifies a 6-digit email OTP and immediately logs in the user.
   */
  public async verifyOtp(input: VerifyOtpInput): Promise<LoginResult> {
    const email = input.email.toLowerCase().trim();
    const otp = input.otp.trim();

    // 1. Fetch latest OTP code
    const otpRecord = await this.repository.findLatestOtpCode(email, "EMAIL_VERIFY");
    if (!otpRecord || otpRecord.usedAt !== null || otpRecord.expiresAt < new Date()) {
      throw new BadRequestError("Invalid or expired verification code");
    }

    // 2. Lockout check (5 attempts)
    if (otpRecord.attempts >= 5) {
      throw new BadRequestError("Too many incorrect attempts. Please request a new verification code.");
    }

    // 3. Compare hash
    const inputHash = createHash("sha256").update(otp).digest("hex");
    if (inputHash !== otpRecord.codeHash) {
      const updated = await this.repository.incrementOtpAttempts(otpRecord.id);
      const remaining = Math.max(0, 5 - updated.attempts);
      throw new BadRequestError(`Invalid verification code. ${remaining} attempts remaining.`);
    }

    // 4. Mark OTP consumed and mark user verified (only send welcome email on false -> true transition)
    await this.repository.markOtpUsed(otpRecord.id);
    const verifiedResult = await this.repository.markUserEmailVerifiedTransition(email);
    if (!verifiedResult) {
      throw new BadRequestError("User account not found");
    }

    if (verifiedResult.newlyVerified) {
      this.triggerWelcomeEmail(verifiedResult.user.email, verifiedResult.user.name);
    }

    return this.issueSessionTokens(verifiedResult.user);
  }

  /**
   * Resends a 6-digit email verification OTP with 60-second cooldown.
   */
  public async resendOtp(input: ResendOtpInput): Promise<{ message: string }> {
    const email = input.email.toLowerCase().trim();

    const user = await this.repository.findByEmail(email);
    if (!user || user.isVerified) {
      return {
        message: "If an unverified account exists, a new 6-digit code has been sent.",
      };
    }

    // 60-second cooldown check against latest OTP
    const latestOtp = await this.repository.findLatestOtpCode(email, "EMAIL_VERIFY");
    if (latestOtp) {
      const elapsed = Date.now() - latestOtp.createdAt.getTime();
      if (elapsed < 60000) {
        const waitSec = Math.ceil((60000 - elapsed) / 1000);
        throw new BadRequestError(`Please wait ${waitSec} seconds before requesting a new code.`);
      }
    }

    // Invalidate prior unused OTPs
    await this.repository.invalidatePriorOtps(email, "EMAIL_VERIFY");

    // Generate fresh 6-digit code
    const otp = randomInt(100000, 1000000).toString();
    const codeHash = createHash("sha256").update(otp).digest("hex");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.repository.createOtpCode({
      email,
      codeHash,
      purpose: "EMAIL_VERIFY",
      expiresAt,
    });

    if (this.mailService.sendOtpEmail) {
      try {
        await this.mailService.sendOtpEmail({
          email,
          name: user.name,
          otp,
          purpose: "EMAIL_VERIFY",
        });
      } catch (emailErr: any) {
        throw new ServiceUnavailableError(
          `Unable to deliver verification email: ${emailErr?.message || "Email transport failed"}`
        );
      }
    }

    return {
      message: "A new 6-digit verification code has been sent to your email.",
    };
  }

  /**
   * Initiates forgot-password flow. Always returns generic success to prevent email enumeration.
   */
  public async forgotPassword(input: ForgotPasswordInput): Promise<{ message: string }> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repository.findByEmail(email);

    const genericResponse = {
      message: "If an account exists with this email, a 6-digit reset code has been sent.",
    };

    if (!user) {
      return genericResponse;
    }

    // Check 60-second cooldown
    const latestOtp = await this.repository.findLatestOtpCode(email, "PASSWORD_RESET");
    if (latestOtp) {
      const elapsed = Date.now() - latestOtp.createdAt.getTime();
      if (elapsed < 60000) {
        return genericResponse;
      }
    }

    // Invalidate prior unused password reset OTPs
    await this.repository.invalidatePriorOtps(email, "PASSWORD_RESET");

    // Generate fresh 6-digit code
    const otp = randomInt(100000, 1000000).toString();
    const codeHash = createHash("sha256").update(otp).digest("hex");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.repository.createOtpCode({
      email,
      codeHash,
      purpose: "PASSWORD_RESET",
      expiresAt,
    });

    if (this.mailService.sendOtpEmail) {
      try {
        await this.mailService.sendOtpEmail({
          email,
          name: user.name,
          otp,
          purpose: "PASSWORD_RESET",
        });
      } catch (emailErr: any) {
        throw new ServiceUnavailableError(
          `Unable to deliver password reset email: ${emailErr?.message || "Email transport failed"}`
        );
      }
    }

    return genericResponse;
  }

  /**
   * Resets user password using a verified 6-digit OTP and revokes active sessions.
   */
  public async resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
    const email = input.email.toLowerCase().trim();
    const otp = input.otp.trim();

    const user = await this.repository.findByEmail(email);
    if (!user) {
      throw new BadRequestError("Invalid or expired reset code");
    }

    const otpRecord = await this.repository.findLatestOtpCode(email, "PASSWORD_RESET");
    if (!otpRecord || otpRecord.usedAt !== null || otpRecord.expiresAt < new Date()) {
      throw new BadRequestError("Invalid or expired reset code");
    }

    if (otpRecord.attempts >= 5) {
      throw new BadRequestError("Too many incorrect attempts. Please request a new reset code.");
    }

    const inputHash = createHash("sha256").update(otp).digest("hex");
    if (inputHash !== otpRecord.codeHash) {
      const updated = await this.repository.incrementOtpAttempts(otpRecord.id);
      const remaining = Math.max(0, 5 - updated.attempts);
      throw new BadRequestError(`Invalid reset code. ${remaining} attempts remaining.`);
    }

    // Valid OTP: consume it
    await this.repository.markOtpUsed(otpRecord.id);

    // Hash new password and update
    const newPasswordHash = await PasswordService.hashPassword(input.newPassword);
    await this.repository.updateUserPassword(user.id, newPasswordHash);

    // Revoke all existing sessions for security
    await this.repository.revokeAllUserRefreshTokens(user.id);

    return {
      message: "Password has been successfully reset. Please log in with your new password.",
    };
  }

  /**
   * Verifies Google OAuth access_token (preferred popup flow) or ID token credential
   * and logs in or registers the verified user.
   */
  public async googleAuth(input: GoogleAuthInput): Promise<LoginResult> {
    const payload = input.access_token
      ? await this.verifyGoogleAccessToken(input.access_token)
      : await this.verifyGoogleCredential(input.credential!);

    let user = await this.repository.findByGoogleId(payload.sub);
    let isBrandNewGoogleSignup = false;

    if (!user) {
      user = await this.repository.findByEmail(payload.email);
      if (user) {
        user = await this.repository.linkGoogleToUser(user.id, payload.sub);
      } else {
        user = await this.repository.createGoogleUser({
          email: payload.email,
          name: payload.name,
          googleId: payload.sub,
        });
        isBrandNewGoogleSignup = true;
      }
    }

    if (isBrandNewGoogleSignup) {
      this.triggerWelcomeEmail(user.email, user.name);
    }

    return this.issueSessionTokens(user);
  }

  /**
   * Fires a one-time welcome email without blocking or failing the auth response.
   */
  private triggerWelcomeEmail(email: string, name: string): void {
    if (!this.mailService.sendWelcomeEmail) return;
    this.mailService.sendWelcomeEmail(email, name).catch((err) => {
      console.error("[authService] Failed to send welcome email (non-blocking):", err);
    });
  }

  /**
   * Verifies a Google OAuth 2.0 access_token via Google's userinfo endpoint.
   */
  private async verifyGoogleAccessToken(
    accessToken: string
  ): Promise<{ sub: string; email: string; name: string }> {
    // Deterministic test / dev bypass
    if (
      config.NODE_ENV !== "production" &&
      (accessToken.startsWith("mock-google-access-token-") ||
        accessToken.startsWith("test-google-access-token-"))
    ) {
      const email = accessToken.replace(/^(mock|test)-google-access-token-/, "");
      return {
        sub: `google-sub-${email}`,
        email: email.toLowerCase(),
        name: "Google Test User",
      };
    }

    let response: Response;
    try {
      response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
    } catch (err: any) {
      logger.error({ err }, "Failed to reach Google userinfo endpoint");
      throw new ServiceUnavailableError("Unable to verify Google account right now. Please try again.");
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      logger.warn(
        { status: response.status, errorBody },
        "Google userinfo endpoint rejected access token"
      );
      throw new UnauthorizedError("Invalid or expired Google access token");
    }

    const profile = (await response.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.sub || !profile.email) {
      throw new UnauthorizedError("Invalid Google profile payload");
    }

    if (profile.email_verified !== true) {
      throw new UnauthorizedError("Google account email is not verified");
    }

    return {
      sub: profile.sub,
      email: profile.email.toLowerCase(),
      name: profile.name || "Google User",
    };
  }

  /**
   * Helper to verify Google ID token with Google API or mock bypass for tests.
   */
  private async verifyGoogleCredential(credential: string): Promise<{ sub: string; email: string; name: string }> {
    // Deterministic test / dev bypass
    if (
      config.NODE_ENV !== "production" &&
      (credential.startsWith("mock-google-token-") || credential.startsWith("test-google-token-"))
    ) {
      const email = credential.replace(/^(mock|test)-google-token-/, "");
      return {
        sub: `google-sub-${email}`,
        email: email.toLowerCase(),
        name: "Google Test User",
      };
    }

    const clientId = (config.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID)?.trim();
    if (!clientId) {
      throw new ServiceUnavailableError("Google OAuth is not configured on this server");
    }

    try {
      const client = new OAuth2Client(clientId);
      const ticket = await client.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.email || !payload.sub) {
        throw new UnauthorizedError("Invalid Google credential token payload");
      }
      if (payload.email_verified === false) {
        throw new UnauthorizedError("Google account email is not verified");
      }
      return {
        sub: payload.sub,
        email: payload.email.toLowerCase(),
        name: payload.name || "Google User",
      };
    } catch (err: any) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      logger.error({ err }, "Google OAuth token verification failed");
      throw new UnauthorizedError("Invalid or expired Google credential");
    }
  }
}

export const authService = new AuthService();
