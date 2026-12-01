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
  error?: string;
}

export interface IEmailService {
  sendVerificationEmail(params: SendVerificationEmailParams): Promise<EmailDeliveryResult>;
  sendOtpEmail?(params: SendOtpEmailParams): Promise<EmailSendResult>;
  isDeliveryAvailable(): boolean;
}

export class EmailService implements IEmailService {
  private getSmtpCredentials() {
    const smtpUser = process.env.SMTP_USER ?? config.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS ?? config.SMTP_PASS;
    const smtpHost = process.env.SMTP_HOST ?? config.SMTP_HOST ?? "smtp.gmail.com";
    const smtpPortRaw = process.env.SMTP_PORT ?? config.SMTP_PORT ?? 465;
    const smtpPort = Number(smtpPortRaw) || 465;
    return { smtpHost, smtpPort, smtpUser, smtpPass };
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
    const resendApiKey = process.env.RESEND_API_KEY ?? config.RESEND_API_KEY;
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
   * Generates a styled Obsidian Precision dark HTML email template.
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
   * Dispatches an OTP email via:
   * 1. Primary — Nodemailer SMTP (Gmail SMTP default)
   * 2. Secondary — Resend REST API
   * 3. Fallback — Dev/Test Console
   */
  public async sendOtpEmail(params: SendOtpEmailParams): Promise<EmailSendResult> {
    const { subject, html } = this.generateHtmlTemplate(params);
    const to = params.email;
    const nodeEnv = process.env.NODE_ENV ?? config.NODE_ENV;
    const { smtpHost, smtpPort, smtpUser, smtpPass } = this.getSmtpCredentials();
    const resendApiKey = process.env.RESEND_API_KEY ?? config.RESEND_API_KEY;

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

        await transporter.sendMail({
          from: smtpFrom,
          to,
          subject,
          html,
        });

        logger.info(
          { email: to, purpose: params.purpose, host: smtpHost, port: smtpPort },
          `[emailService] Sent ${params.purpose} OTP to ${to} via Nodemailer SMTP`
        );
        return { delivered: true, provider: "smtp" };
      } catch (err: any) {
        logger.error(
          { err, email: to, purpose: params.purpose, host: smtpHost, port: smtpPort },
          `[emailService] Nodemailer SMTP delivery failed for ${to}: ${err?.message || "Unknown SMTP error"}`
        );
        if (nodeEnv !== "production") {
          this.logDevEmail(params);
          return { delivered: true, provider: "console" };
        }
        return { delivered: false, provider: "smtp", error: err?.message || "SMTP delivery failed" };
      }
    }

    // 2. Secondary — Resend REST API
    if (resendApiKey) {
      const resendFrom = process.env.EMAIL_FROM || config.EMAIL_FROM || "TechQuery AI <onboarding@resend.dev>";
      try {
        const response = await fetch("https://api.resend.com/emails", {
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

        if (!response.ok) {
          const errorData = await response.text();
          logger.error(
            { status: response.status, statusText: response.statusText, errorData, email: to, purpose: params.purpose },
            `[emailService] Resend API error (${response.status} ${response.statusText}): ${errorData}`
          );
          if (nodeEnv !== "production") {
            this.logDevEmail(params);
            return { delivered: true, provider: "console" };
          }
          return { delivered: false, provider: "resend", error: errorData };
        }

        logger.info({ email: to, purpose: params.purpose }, `[emailService] Sent ${params.purpose} OTP to ${to} via Resend API`);
        return { delivered: true, provider: "resend" };
      } catch (err: any) {
        logger.error({ err, email: to, purpose: params.purpose }, `[emailService] Resend API network failure: ${err?.message}`);
        if (nodeEnv !== "production") {
          this.logDevEmail(params);
          return { delivered: true, provider: "console" };
        }
        return { delivered: false, provider: "resend", error: err?.message };
      }
    }

    // 3. Fallback — Dev / Test Console
    this.logDevEmail(params);
    return { delivered: true, provider: "console" };
  }

  private logDevEmail(params: SendOtpEmailParams): void {
    logger.info(
      { email: params.email, purpose: params.purpose, otp: params.otp },
      `[DEV-EMAIL] To: ${params.email} | Purpose: ${params.purpose} | OTP: ${params.otp}`
    );
  }
}

export const emailService = new EmailService();
