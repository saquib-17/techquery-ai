import nodemailer from "nodemailer";
import { config } from "../core/config/index.js";
import { logger } from "../core/logger/index.js";

export type OtpPurpose = "EMAIL_VERIFY" | "PASSWORD_RESET";

export interface SendVerificationEmailParams {
  email: string;
  name: string;
  token: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: "console" | "external" | "none";
  verificationUrl?: string;
  error?: string;
}

export interface SendOtpEmailParams {
  email: string;
  name?: string;
  otp: string;
  purpose: OtpPurpose;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: "smtp" | "resend" | "console" | "none";
  messageId?: string;
  error?: string;
}

export interface IEmailService {
  sendVerificationEmail(params: SendVerificationEmailParams): Promise<EmailDeliveryResult>;
  sendOtpEmail?(params: SendOtpEmailParams): Promise<EmailSendResult>;
  sendWelcomeEmail?(toEmail: string, userName: string): Promise<EmailSendResult>;
  isDeliveryAvailable(): boolean;
}

let hasLoggedStartupTransport = false;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export class EmailService implements IEmailService {
  private getSmtpCredentials() {
    const smtpUser = (process.env.SMTP_USER ?? config.SMTP_USER)?.trim() || undefined;
    const rawPass = process.env.SMTP_PASS ?? config.SMTP_PASS;
    const smtpPass = rawPass ? rawPass.replace(/\s+/g, "") : undefined;
    const smtpHost = (process.env.SMTP_HOST ?? config.SMTP_HOST ?? "smtp.gmail.com").trim();
    const smtpPortRaw = process.env.SMTP_PORT ?? config.SMTP_PORT ?? 465;
    const smtpPort = Number(smtpPortRaw) || 465;
    return { smtpHost, smtpPort, smtpUser, smtpPass };
  }

  private getResendApiKey(): string | undefined {
    return (process.env.RESEND_API_KEY ?? config.RESEND_API_KEY)?.trim() || undefined;
  }

  /**
   * Logs the active email transport mode once on server startup.
   */
  public logStartupTransport(force = false): void {
    if (hasLoggedStartupTransport && !force) return;
    hasLoggedStartupTransport = true;

    const { smtpUser, smtpPass } = this.getSmtpCredentials();
    const resendApiKey = this.getResendApiKey();

    if (smtpUser && smtpPass) {
      logger.info(`[emailService] Active transport: Nodemailer SMTP (${smtpUser})`);
    } else if (resendApiKey) {
      logger.info(`[emailService] Active transport: Resend HTTPS API`);
    } else {
      logger.warn(
        `[emailService] WARNING: No SMTP_USER or RESEND_API_KEY configured — running in DEV console fallback mode`
      );
    }
  }

  /**
   * Checks whether email delivery is available in the current environment.
   */
  public isDeliveryAvailable(): boolean {
    const nodeEnv = process.env.NODE_ENV ?? config.NODE_ENV;
    if (nodeEnv !== "production") {
      return true;
    }
    const { smtpUser, smtpPass } = this.getSmtpCredentials();
    const resendApiKey = this.getResendApiKey();
    return Boolean((smtpUser && smtpPass) || resendApiKey);
  }

  /**
   * Delivers account verification link (legacy support).
   */
  public async sendVerificationEmail(params: SendVerificationEmailParams): Promise<EmailDeliveryResult> {
    const verificationUrl = `${config.FRONTEND_URL}/verify-email?token=${params.token}`;
    const nodeEnv = process.env.NODE_ENV ?? config.NODE_ENV;
    if (nodeEnv !== "production") {
      logger.info({ email: params.email, verificationUrl }, `[LOCAL DEV AUTH] Account verification link: ${verificationUrl}`);
      return { delivered: true, provider: "console", verificationUrl };
    }
    if (!this.isDeliveryAvailable()) {
      return { delivered: false, provider: "none", error: "EMAIL_PROVIDER_UNAVAILABLE" };
    }
    return { delivered: true, provider: "external", verificationUrl };
  }

  /**
   * Generates a styled Obsidian Precision dark HTML email template for OTPs.
   */
  private generateHtmlTemplate(params: SendOtpEmailParams): { subject: string; html: string } {
    const isVerification = params.purpose === "EMAIL_VERIFY";
    const subject = isVerification
      ? "Verify your TechQuery AI account"
      : "Reset your TechQuery AI password";

    const title = isVerification ? "Confirm Your Email Address" : "Password Reset Code";
    const description = isVerification
      ? "Welcome to TechQuery AI! Use the 6-digit verification code below to verify your email and activate your account."
      : "We received a request to reset your password. Use the 6-digit security code below to proceed.";

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0F0F11; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #EDEDED;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #0F0F11; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 520px; background-color: #151518; border: 1px solid #242429; border-radius: 12px; overflow: hidden; padding: 36px 32px;">
          <!-- Brand Header -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 8px; width: 36px; height: 36px; text-align: center; vertical-align: middle;">
                    <span style="color: #10B981; font-size: 20px; font-weight: bold;">TQ</span>
                  </td>
                  <td style="padding-left: 12px;">
                    <span style="font-size: 18px; font-weight: 700; color: #FFFFFF; letter-spacing: -0.5px;">TechQuery AI</span>
                    <span style="display: block; font-size: 9px; font-family: monospace; letter-spacing: 1.5px; color: #10B981; text-transform: uppercase;">Interview Studio</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Title & Explanation -->
          <tr>
            <td align="center" style="padding-bottom: 16px;">
              <h1 style="margin: 0; font-size: 22px; font-weight: 700; color: #FFFFFF; letter-spacing: -0.3px;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom: 24px; color: #A1A1AA; font-size: 14px; line-height: 1.6;">
              ${description}
            </td>
          </tr>

          <!-- 6-Digit OTP Badge -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <div style="display: inline-block; background-color: #0B0B0D; border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 8px; padding: 16px 28px; box-shadow: 0 0 20px rgba(16, 185, 129, 0.15);">
                <span style="font-family: 'JetBrains Mono', Consolas, Monaco, monospace; font-size: 32px; font-weight: 700; letter-spacing: 10px; color: #10B981; margin-left: 10px;">${params.otp}</span>
              </div>
            </td>
          </tr>

          <!-- Expiry Notice -->
          <tr>
            <td align="center" style="padding-bottom: 32px; border-bottom: 1px solid #242429;">
              <p style="margin: 0; font-size: 12px; color: #71717A; line-height: 1.5;">
                This code is valid for <strong style="color: #F59E0B;">10 minutes</strong>. If you did not request this, please ignore this email.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding-top: 24px; color: #52525B; font-size: 11px;">
              &copy; ${new Date().getFullYear()} TechQuery AI. Zero-cost AI Interview Simulation &amp; Placement Platform.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();

    return { subject, html };
  }

  /**
   * Generates a clean, minimalist Obsidian Precision welcome email template.
   */
  private generateWelcomeTemplate(userName: string): { subject: string; html: string } {
    const safeName = escapeHtml(userName.trim() || "Candidate");
    const subject = "Welcome to TechQuery AI — Registration Successful";
    const dashboardUrl = `${config.FRONTEND_URL}/dashboard`;

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0F0F11; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #EDEDED;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #0F0F11; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 520px; background-color: #151518; border: 1px solid #242429; border-radius: 12px; overflow: hidden; padding: 36px 32px;">
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 8px; width: 36px; height: 36px; text-align: center; vertical-align: middle;">
                    <span style="color: #10B981; font-size: 20px; font-weight: bold;">TQ</span>
                  </td>
                  <td style="padding-left: 12px;">
                    <span style="font-size: 18px; font-weight: 700; color: #FFFFFF; letter-spacing: -0.5px;">TechQuery AI</span>
                    <span style="display: block; font-size: 9px; font-family: monospace; letter-spacing: 1.5px; color: #10B981; text-transform: uppercase;">Interview Studio</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding-bottom: 12px;">
              <h1 style="margin: 0; font-size: 22px; font-weight: 700; color: #FFFFFF; letter-spacing: -0.3px;">Welcome to TechQuery AI, ${safeName}!</h1>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding-bottom: 24px; color: #A1A1AA; font-size: 14px; line-height: 1.6;">
              Your registration is confirmed and your account is active. You now have full access to your 360&deg; placement workbench &mdash; DSA practice, coding arena, CS &amp; HR prep, ATS resume audits, adaptive roadmaps, and your 1-on-1 AI Mentor.
            </td>
          </tr>

          <tr>
            <td align="center" style="padding-bottom: 28px; border-bottom: 1px solid #242429;">
              <a href="${dashboardUrl}" style="display: inline-block; background-color: #10B981; color: #09130F; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 8px;">Open Workbench</a>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding-top: 24px; color: #52525B; font-size: 11px;">
              &copy; ${new Date().getFullYear()} TechQuery AI. Zero-cost AI Interview Simulation &amp; Placement Platform.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();

    return { subject, html };
  }

  /**
   * Shared email transport dispatcher:
   * 1. Primary — Nodemailer SMTP (Gmail SMTP default)
   * 2. Secondary — Resend HTTPS API
   * 3. Fallback — Dev/Test Console (only when neither SMTP nor Resend is configured)
   */
  private async dispatchEmail(params: {
    to: string;
    subject: string;
    html: string;
    logLabel: string;
    logMeta: Record<string, unknown>;
    devFallbackMessage: string;
  }): Promise<EmailSendResult> {
    const { to, subject, html, logLabel, logMeta, devFallbackMessage } = params;
    const { smtpHost, smtpPort, smtpUser, smtpPass } = this.getSmtpCredentials();
    const resendApiKey = this.getResendApiKey();

    // 1. Primary — Nodemailer SMTP
    if (smtpUser && smtpPass) {
      const smtpFrom = process.env.EMAIL_FROM || config.EMAIL_FROM || `TechQuery AI <${smtpUser}>`;
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        const info = await transporter.sendMail({
          from: smtpFrom,
          to,
          subject,
          html,
        });

        logger.info(
          { email: to, ...logMeta, host: smtpHost, port: smtpPort, messageId: info?.messageId },
          `[emailService] Delivered ${logLabel} to ${to} via Nodemailer`
        );
        return { delivered: true, provider: "smtp", messageId: info?.messageId };
      } catch (err: any) {
        const message = err?.message || "Unknown SMTP error";
        logger.error(
          { err, email: to, ...logMeta, host: smtpHost, port: smtpPort },
          `[emailService] Nodemailer SMTP error for ${to}: ${message}`
        );
        throw new Error(`Email delivery failed via Nodemailer SMTP (${smtpHost}:${smtpPort}): ${message}`);
      }
    }

    // 2. Secondary — Resend HTTPS API
    if (resendApiKey) {
      const resendFrom = process.env.EMAIL_FROM || config.EMAIL_FROM || "TechQuery AI <onboarding@resend.dev>";
      let response: Response;
      try {
        response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [to],
            subject,
            html,
          }),
        });
      } catch (err: any) {
        const message = err?.message || "Network error";
        logger.error(
          { err, email: to, ...logMeta },
          `[emailService] Resend API network error: ${message}`
        );
        throw new Error(`Email delivery failed via Resend HTTPS API: ${message}`);
      }

      if (!response.ok) {
        const errorText = await response.text();
        logger.error(
          { status: response.status, errorText, email: to, ...logMeta },
          `[emailService] Resend API error (${response.status}): ${errorText}`
        );
        throw new Error(`Resend API error (${response.status}): ${errorText}`);
      }

      let messageId: string | undefined;
      try {
        const bodyText = await response.text();
        if (bodyText) {
          const parsed = JSON.parse(bodyText) as { id?: string };
          messageId = parsed?.id;
        }
      } catch {
        // Non-JSON success body is acceptable
      }

      logger.info(
        { email: to, ...logMeta, messageId },
        `[emailService] Delivered ${logLabel} to ${to} via Resend HTTPS API`
      );
      return { delivered: true, provider: "resend", messageId };
    }

    // 3. Fallback — Dev / Test Console (ONLY when neither SMTP nor Resend is configured)
    logger.info({ email: to, ...logMeta }, devFallbackMessage);
    return { delivered: true, provider: "console" };
  }

  /**
   * Dispatches a 6-digit OTP email.
   */
  public async sendOtpEmail(params: SendOtpEmailParams): Promise<EmailSendResult> {
    const { subject, html } = this.generateHtmlTemplate(params);
    return this.dispatchEmail({
      to: params.email,
      subject,
      html,
      logLabel: `${params.purpose} OTP`,
      logMeta: { purpose: params.purpose, otp: params.otp },
      devFallbackMessage: `[DEV-EMAIL] To: ${params.email} | Purpose: ${params.purpose} | OTP: ${params.otp}`,
    });
  }

  /**
   * Sends a one-time Registration Successful / Welcome email upon initial account creation.
   */
  public async sendWelcomeEmail(toEmail: string, userName: string): Promise<EmailSendResult> {
    const { subject, html } = this.generateWelcomeTemplate(userName);
    return this.dispatchEmail({
      to: toEmail,
      subject,
      html,
      logLabel: "WELCOME email",
      logMeta: { purpose: "WELCOME", name: userName },
      devFallbackMessage: `[DEV-EMAIL] To: ${toEmail} | Purpose: WELCOME | Name: ${userName}`,
    });
  }
}

export const emailService = new EmailService();

export const sendWelcomeEmail = (toEmail: string, userName: string): Promise<EmailSendResult> =>
  emailService.sendWelcomeEmail(toEmail, userName);
