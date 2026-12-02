import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/core/database/index.js";
import { assertTestDatabase, cleanTestDatabase } from "../helpers/test-db.js";
import { createHash } from "node:crypto";
import { PasswordService } from "../../src/core/security/password.service.js";

describe("OAuth 2.0 & 6-Digit OTP Auth Flows (Phase V3.1)", () => {
  const app = createApp();

  beforeEach(async () => {
    await assertTestDatabase();
    await cleanTestDatabase();
  });

  it("1. register generates an OtpCode record with 6-digit hashed OTP and 10-minute expiry", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Test Candidate",
        email: "candidate@example.com",
        password: "StrongPassword123!",
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe("candidate@example.com");
    expect(res.body.data.user.isVerified).toBe(false);

    // Verify OTP record exists in DB
    const otps = await prisma.otpCode.findMany({
      where: { email: "candidate@example.com", purpose: "EMAIL_VERIFY" },
    });
    expect(otps.length).toBe(1);
    expect(otps[0].codeHash).toHaveLength(64); // SHA-256
    expect(otps[0].attempts).toBe(0);
    expect(otps[0].usedAt).toBeNull();
    expect(otps[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("2. verify-otp with valid 6-digit code verifies user and returns accessToken + refresh cookie", async () => {
    // Register candidate
    await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Candidate One",
        email: "candidate1@example.com",
        password: "StrongPassword123!",
      });

    // Directly seed a known OTP for verification testing
    const testOtp = "123456";
    const testCodeHash = createHash("sha256").update(testOtp).digest("hex");
    await prisma.otpCode.create({
      data: {
        email: "candidate1@example.com",
        codeHash: testCodeHash,
        purpose: "EMAIL_VERIFY",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const verifyRes = await request(app)
      .post("/api/v1/auth/verify-otp")
      .send({
        email: "candidate1@example.com",
        otp: "123456",
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.data.user.isVerified).toBe(true);
    expect(verifyRes.body.data.accessToken).toBeDefined();

    // Verify refresh cookie
    const cookies = verifyRes.headers["set-cookie"];
    expect(cookies).toBeDefined();
    const cookieHeader = Array.isArray(cookies) ? cookies.join(";") : cookies;
    expect(cookieHeader).toContain("refreshToken=");
    expect(cookieHeader).toContain("HttpOnly");

    // Verify DB user is now verified
    const dbUser = await prisma.user.findUnique({ where: { email: "candidate1@example.com" } });
    expect(dbUser?.isVerified).toBe(true);
  });

  it("3. verify-otp tracks failed attempts and locks out after 5 failures", async () => {
    await prisma.user.create({
      data: {
        name: "Unverified User",
        email: "lockout@example.com",
        passwordHash: "dummyHash123",
        isVerified: false,
      },
    });

    const correctOtp = "654321";
    const correctHash = createHash("sha256").update(correctOtp).digest("hex");
    await prisma.otpCode.create({
      data: {
        email: "lockout@example.com",
        codeHash: correctHash,
        purpose: "EMAIL_VERIFY",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    // Make 5 wrong attempts
    for (let i = 1; i <= 5; i++) {
      const wrongRes = await request(app)
        .post("/api/v1/auth/verify-otp")
        .send({
          email: "lockout@example.com",
          otp: "000000",
        });
      expect(wrongRes.status).toBe(400);
    }

    // 6th attempt (even with correct OTP) must be locked out
    const lockedRes = await request(app)
      .post("/api/v1/auth/verify-otp")
      .send({
        email: "lockout@example.com",
        otp: "654321",
      });

    expect(lockedRes.status).toBe(400);
    expect(lockedRes.body.error.message).toContain("Too many incorrect attempts");
  });

  it("4. resend-otp enforces 60-second cooldown", async () => {
    await prisma.user.create({
      data: {
        name: "Cooldown User",
        email: "cooldown@example.com",
        passwordHash: "dummyHash123",
        isVerified: false,
      },
    });

    // Initial OTP created just now
    await prisma.otpCode.create({
      data: {
        email: "cooldown@example.com",
        codeHash: "hash1",
        purpose: "EMAIL_VERIFY",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        createdAt: new Date(),
      },
    });

    // Immediate resend should be rejected with 400 cooldown
    const resendRes = await request(app)
      .post("/api/v1/auth/resend-otp")
      .send({ email: "cooldown@example.com" });

    expect(resendRes.status).toBe(400);
    expect(resendRes.body.error.message).toContain("seconds before requesting a new code");
  });

  it("5. forgot-password returns generic 200 OK and generates PASSWORD_RESET OTP", async () => {
    const passwordHash = await PasswordService.hashPassword("OldPassword123!");
    await prisma.user.create({
      data: {
        name: "Forgot User",
        email: "forgot@example.com",
        passwordHash,
        isVerified: true,
      },
    });

    const forgotRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "forgot@example.com" });

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.success).toBe(true);

    const resetOtp = await prisma.otpCode.findFirst({
      where: { email: "forgot@example.com", purpose: "PASSWORD_RESET" },
    });
    expect(resetOtp).toBeDefined();
    expect(resetOtp?.codeHash).toHaveLength(64);
  });

  it("6. reset-password validates OTP, updates password, and allows login with new password", async () => {
    const oldPasswordHash = await PasswordService.hashPassword("OldPassword123!");
    const user = await prisma.user.create({
      data: {
        name: "Reset User",
        email: "reset@example.com",
        passwordHash: oldPasswordHash,
        isVerified: true,
      },
    });

    // Create active refresh token for user
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: "someTokenHash",
        familyId: "fam1",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const resetOtp = "445566";
    const resetHash = createHash("sha256").update(resetOtp).digest("hex");
    await prisma.otpCode.create({
      data: {
        email: "reset@example.com",
        codeHash: resetHash,
        purpose: "PASSWORD_RESET",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const resetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({
        email: "reset@example.com",
        otp: "445566",
        newPassword: "BrandNewPassword123!",
      });

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.success).toBe(true);

    // Old tokens revoked
    const revokedTokens = await prisma.refreshToken.findMany({ where: { userId: user.id, isRevoked: true } });
    expect(revokedTokens.length).toBe(1);

    // Login with old password fails
    const oldLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "reset@example.com", password: "OldPassword123!" });
    expect(oldLogin.status).toBe(401);

    // Login with new password succeeds
    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "reset@example.com", password: "BrandNewPassword123!" });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.user.email).toBe("reset@example.com");
  });

  it("7. google oauth creates a verified user and signs them in with 200 and refresh cookie", async () => {
    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({
        credential: "mock-google-token-newgoogleuser@example.com",
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe("newgoogleuser@example.com");
    expect(res.body.data.user.isVerified).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();

    // Verify cookie
    const cookies = res.headers["set-cookie"];
    expect(cookies).toBeDefined();

    // Verify user record in database
    const dbUser = await prisma.user.findUnique({ where: { email: "newgoogleuser@example.com" } });
    expect(dbUser?.authProvider).toBe("GOOGLE");
    expect(dbUser?.googleId).toBe("google-sub-newgoogleuser@example.com");
    expect(dbUser?.passwordHash).toBeNull();
  });

  it("8. google oauth links existing local user and upgrades authProvider to HYBRID", async () => {
    const passwordHash = await PasswordService.hashPassword("Password123!");
    await prisma.user.create({
      data: {
        name: "Existing User",
        email: "existing@example.com",
        passwordHash,
        authProvider: "LOCAL",
        isVerified: true,
      },
    });

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({
        credential: "mock-google-token-existing@example.com",
      });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe("existing@example.com");

    const updatedUser = await prisma.user.findUnique({ where: { email: "existing@example.com" } });
    expect(updatedUser?.authProvider).toBe("HYBRID");
    expect(updatedUser?.googleId).toBe("google-sub-existing@example.com");
  });

  it("9. register rolls back user creation and returns 503 with descriptive message when OTP email delivery throws", async () => {
    const mockFailingOtpMailService = {
      isDeliveryAvailable: () => true,
      sendVerificationEmail: async () => ({ delivered: true, provider: "console" as const }),
      sendOtpEmail: async () => {
        throw new Error("Resend API error (403): Domain not verified");
      },
    };

    const { AuthService } = await import("../../src/modules/auth/auth.service.js");
    const { AuthController } = await import("../../src/modules/auth/auth.controller.js");
    const { authRepository } = await import("../../src/modules/auth/auth.repository.js");
    const { Router } = await import("express");

    const customAuthService = new AuthService(authRepository, mockFailingOtpMailService);
    const customAuthController = new AuthController(customAuthService);

    const customRouter = Router();
    customRouter.post("/api/v1/auth-otp-fail/register", customAuthController.register);
    const testApp = createApp(customRouter);

    const res = await request(testApp)
      .post("/api/v1/auth-otp-fail/register")
      .send({
        name: "Rollback User",
        email: "otpfail@example.com",
        password: "StrongPassword123!",
      });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(res.body.error.message).toContain("Resend API error (403): Domain not verified");

    const userInDb = await prisma.user.findUnique({ where: { email: "otpfail@example.com" } });
    expect(userInDb).toBeNull();
  });

  it("10. google oauth verifies access_token against Google userinfo endpoint, creates verified user, and rejects unverified emails", async () => {
    const originalFetch = globalThis.fetch;

    try {
      // A. Valid verified Google access_token
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe("https://www.googleapis.com/oauth2/v3/userinfo");
        expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer ya29.valid_popup_token");
        return new Response(
          JSON.stringify({
            sub: "google-sub-userinfo-101",
            email: "PopupUser@Example.com",
            email_verified: true,
            name: "Popup Candidate",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch;

      const okRes = await request(app)
        .post("/api/v1/auth/google")
        .send({ access_token: "ya29.valid_popup_token" });

      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);
      expect(okRes.body.data.user.email).toBe("popupuser@example.com");
      expect(okRes.body.data.user.isVerified).toBe(true);
      expect(okRes.body.data.accessToken).toBeDefined();

      const cookies = okRes.headers["set-cookie"];
      const cookieHeader = Array.isArray(cookies) ? cookies.join(";") : cookies;
      expect(cookieHeader).toContain("refreshToken=");
      expect(cookieHeader).toContain("HttpOnly");

      // B. Unverified email in Google userinfo payload must be rejected with 401
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            sub: "google-sub-unverified-202",
            email: "unverified@example.com",
            email_verified: false,
            name: "Unverified Google User",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      const unverifiedRes = await request(app)
        .post("/api/v1/auth/google")
        .send({ access_token: "ya29.unverified_token" });

      expect(unverifiedRes.status).toBe(401);
      expect(unverifiedRes.body.success).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("11. sends welcome email once upon initial OTP verification, skips on password reset & re-verification, and stays non-blocking on error", async () => {
    const welcomeSpy = vi.fn().mockRejectedValueOnce(new Error("Simulated Resend downtime")).mockResolvedValue({
      delivered: true,
      provider: "console" as const,
    });

    const mockMailService = {
      isDeliveryAvailable: () => true,
      sendVerificationEmail: async () => ({ delivered: true, provider: "console" as const }),
      sendOtpEmail: async () => ({ delivered: true, provider: "console" as const }),
      sendWelcomeEmail: welcomeSpy,
    };

    const { AuthService } = await import("../../src/modules/auth/auth.service.js");
    const { AuthController } = await import("../../src/modules/auth/auth.controller.js");
    const { authRepository } = await import("../../src/modules/auth/auth.repository.js");
    const { Router } = await import("express");

    const customAuthService = new AuthService(authRepository, mockMailService);
    const customAuthController = new AuthController(customAuthService);

    const customRouter = Router();
    customRouter.post("/api/v1/welcome-test/register", customAuthController.register);
    customRouter.post("/api/v1/welcome-test/verify-otp", customAuthController.verifyOtp);
    customRouter.post("/api/v1/welcome-test/forgot-password", customAuthController.forgotPassword);
    customRouter.post("/api/v1/welcome-test/reset-password", customAuthController.resetPassword);
    const testApp = createApp(customRouter);

    // 1. Register (unverified -> should NOT send welcome email yet)
    await request(testApp)
      .post("/api/v1/welcome-test/register")
      .send({
        name: "Welcome Candidate",
        email: "welcome.manual@example.com",
        password: "StrongPassword123!",
      });
    expect(welcomeSpy).not.toHaveBeenCalled();

    // 2. Verify OTP (transitions isVerified: false -> true -> sends welcome email once, even if promise rejects!)
    const otp1 = "111222";
    await prisma.otpCode.create({
      data: {
        email: "welcome.manual@example.com",
        codeHash: createHash("sha256").update(otp1).digest("hex"),
        purpose: "EMAIL_VERIFY",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const verifyRes = await request(testApp)
      .post("/api/v1/welcome-test/verify-otp")
      .send({ email: "welcome.manual@example.com", otp: otp1 });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.isVerified).toBe(true);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);
    expect(welcomeSpy).toHaveBeenCalledWith("welcome.manual@example.com", "Welcome Candidate");

    // 3. Re-verifying an already verified user must NOT resend welcome email
    const otp2 = "333444";
    await prisma.otpCode.create({
      data: {
        email: "welcome.manual@example.com",
        codeHash: createHash("sha256").update(otp2).digest("hex"),
        purpose: "EMAIL_VERIFY",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const reVerifyRes = await request(testApp)
      .post("/api/v1/welcome-test/verify-otp")
      .send({ email: "welcome.manual@example.com", otp: otp2 });
    expect(reVerifyRes.status).toBe(200);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);

    // 4. Forgot password + reset password must NOT send welcome email
    await request(testApp)
      .post("/api/v1/welcome-test/forgot-password")
      .send({ email: "welcome.manual@example.com" });
    const resetOtp = "555666";
    await prisma.otpCode.create({
      data: {
        email: "welcome.manual@example.com",
        codeHash: createHash("sha256").update(resetOtp).digest("hex"),
        purpose: "PASSWORD_RESET",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const resetRes = await request(testApp)
      .post("/api/v1/welcome-test/reset-password")
      .send({
        email: "welcome.manual@example.com",
        otp: resetOtp,
        newPassword: "NewStrongPassword123!",
      });
    expect(resetRes.status).toBe(200);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);
  });

  it("12. sends welcome email once on brand-new Google OAuth signup and does not resend on returning login", async () => {
    const welcomeSpy = vi.fn().mockResolvedValue({ delivered: true, provider: "console" as const });
    const mockMailService = {
      isDeliveryAvailable: () => true,
      sendVerificationEmail: async () => ({ delivered: true, provider: "console" as const }),
      sendOtpEmail: async () => ({ delivered: true, provider: "console" as const }),
      sendWelcomeEmail: welcomeSpy,
    };

    const { AuthService } = await import("../../src/modules/auth/auth.service.js");
    const { AuthController } = await import("../../src/modules/auth/auth.controller.js");
    const { authRepository } = await import("../../src/modules/auth/auth.repository.js");
    const { Router } = await import("express");

    const customAuthService = new AuthService(authRepository, mockMailService);
    const customAuthController = new AuthController(customAuthService);

    const customRouter = Router();
    customRouter.post("/api/v1/welcome-google/google", customAuthController.google);
    const testApp = createApp(customRouter);

    // 1. Brand-new Google signup -> sends welcome email once
    const firstRes = await request(testApp)
      .post("/api/v1/welcome-google/google")
      .send({ access_token: "mock-google-access-token-brandnewgoogle@example.com" });

    expect(firstRes.status).toBe(200);
    expect(firstRes.body.data.user.isVerified).toBe(true);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);
    expect(welcomeSpy).toHaveBeenCalledWith("brandnewgoogle@example.com", "Google Test User");

    // 2. Returning Google login -> must NOT send welcome email again
    const secondRes = await request(testApp)
      .post("/api/v1/welcome-google/google")
      .send({ access_token: "mock-google-access-token-brandnewgoogle@example.com" });

    expect(secondRes.status).toBe(200);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);

    // 3. Existing local user linking Google -> must NOT send welcome email
    const passwordHash = await PasswordService.hashPassword("Password123!");
    await prisma.user.create({
      data: {
        name: "Existing Local",
        email: "existinglocal@example.com",
        passwordHash,
        authProvider: "LOCAL",
        isVerified: true,
      },
    });
    const linkRes = await request(testApp)
      .post("/api/v1/welcome-google/google")
      .send({ access_token: "mock-google-access-token-existinglocal@example.com" });
    expect(linkRes.status).toBe(200);
    expect(welcomeSpy).toHaveBeenCalledTimes(1);
  });
});
