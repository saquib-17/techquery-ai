import { config } from "../src/core/config/index.js";
import { emailService } from "../src/lib/emailService.js";

async function main() {
  const recipient = process.argv[2]?.trim();
  if (!recipient) {
    console.error("Usage: npx tsx apps/api/scripts/test-email.ts <recipient-email>");
    process.exit(1);
  }

  console.log("Email configuration snapshot:");
  console.log(`- NODE_ENV: ${config.NODE_ENV}`);
  console.log(`- SMTP_HOST: ${config.SMTP_HOST}`);
  console.log(`- SMTP_PORT: ${config.SMTP_PORT}`);
  console.log(`- SMTP_USER: ${process.env.SMTP_USER ?? config.SMTP_USER ?? "(unset)"}`);
  console.log(`- SMTP_PASS: ${process.env.SMTP_PASS ?? config.SMTP_PASS ? "[SET]" : "(unset)"}`);
  console.log(`- RESEND_API_KEY: ${process.env.RESEND_API_KEY ?? config.RESEND_API_KEY ? "[SET]" : "(unset)"}`);

  emailService.logStartupTransport(true);

  try {
    const result = await emailService.sendOtpEmail({
      email: recipient,
      name: "CLI Verification Test",
      otp: "482910",
      purpose: "EMAIL_VERIFY",
    });

    console.log(
      `SUCCESS: Delivered test OTP email to ${recipient} via ${result.provider}${
        result.messageId ? ` (messageId: ${result.messageId})` : ""
      }`
    );
    process.exit(0);
  } catch (err: any) {
    console.error(`FAILED: ${err?.message || String(err)}`);
    process.exit(1);
  }
}

void main();
