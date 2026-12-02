import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockSendMail, mockCreateTransport, mockLoggerInfo, mockLoggerWarn, mockLoggerError } = vi.hoisted(() => {
  const mockSendMail = vi.fn().mockResolvedValue({ messageId: "<mock-msg-id@smtp.gmail.com>" });
  const mockCreateTransport = vi.fn(() => ({
    sendMail: mockSendMail,
  }));
  const mockLoggerInfo = vi.fn();
  const mockLoggerWarn = vi.fn();
  const mockLoggerError = vi.fn();
  return { mockSendMail, mockCreateTransport, mockLoggerInfo, mockLoggerWarn, mockLoggerError };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mockCreateTransport,
  },
}));

vi.mock("../../src/core/config/index.js", () => ({
  config: {
    NODE_ENV: "test",
    FRONTEND_URL: "http://localhost:5173",
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: 465,
    SMTP_USER: undefined,
    SMTP_PASS: undefined,
    RESEND_API_KEY: undefined,
    EMAIL_FROM: undefined,
  },
}));

vi.mock("../../src/core/logger/index.js", () => ({
  logger: {
    info: mockLoggerInfo,
    error: mockLoggerError,
    warn: mockLoggerWarn,
    debug: vi.fn(),
  },
}));

import { EmailService } from "../../src/lib/emailService.js";

describe("EmailService Unit Tests (V3.1.1 Audit: Dual SMTP + Resend + Loud Errors)", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSendMail.mockResolvedValue({ messageId: "<mock-msg-id@smtp.gmail.com>" });
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("1. strips spaces from SMTP_PASS, sends via Gmail SMTP (465 secure), and logs delivery with messageId", async () => {
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "candidate@example.com",
      name: "Candidate",
      otp: "482910",
      purpose: "EMAIL_VERIFY",
    });

    expect(result).toEqual({
      delivered: true,
      provider: "smtp",
      messageId: "<mock-msg-id@smtp.gmail.com>",
    });
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: "sender@gmail.com",
        pass: "abcdefghijklmnop",
      },
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mailArgs = mockSendMail.mock.calls[0][0];
    expect(mailArgs.from).toBe("TechQuery AI <sender@gmail.com>");
    expect(mailArgs.to).toBe("candidate@example.com");
    expect(mailArgs.subject).toBe("Verify your TechQuery AI account");
    expect(mailArgs.html).toContain("482910");

    expect(mockLoggerInfo).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "candidate@example.com",
        purpose: "EMAIL_VERIFY",
        messageId: "<mock-msg-id@smtp.gmail.com>",
      }),
      "[emailService] Delivered EMAIL_VERIFY OTP to candidate@example.com via Nodemailer"
    );
  });

  it("2. throws descriptive error loudly when Nodemailer SMTP sendMail fails (no silent console fallback)", async () => {
    process.env.NODE_ENV = "development";
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "bad-pass";
    mockSendMail.mockRejectedValueOnce(new Error("Invalid login: 535-5.7.8 Username and Password not accepted"));

    const service = new EmailService();
    await expect(
      service.sendOtpEmail({
        email: "candidate@example.com",
        otp: "123456",
        purpose: "EMAIL_VERIFY",
      })
    ).rejects.toThrow("Email delivery failed via Nodemailer SMTP (smtp.gmail.com:465): Invalid login: 535-5.7.8 Username and Password not accepted");

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({ email: "candidate@example.com", purpose: "EMAIL_VERIFY" }),
      "[emailService] Nodemailer SMTP error for candidate@example.com: Invalid login: 535-5.7.8 Username and Password not accepted"
    );
  });

  it("3. uses custom SMTP_HOST, SMTP_PORT (non-465 secure:false), and EMAIL_FROM when configured", async () => {
    process.env.SMTP_HOST = "smtp.custom.org";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "noreply@custom.org";
    process.env.SMTP_PASS = "secret-pass";
    process.env.EMAIL_FROM = "Custom Studio <noreply@custom.org>";

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "reset@example.com",
      otp: "901234",
      purpose: "PASSWORD_RESET",
    });

    expect(result.delivered).toBe(true);
    expect(result.provider).toBe("smtp");
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: "smtp.custom.org",
      port: 587,
      secure: false,
      auth: {
        user: "noreply@custom.org",
        pass: "secret-pass",
      },
    });
  });

  it("4. uses Resend HTTPS API when SMTP credentials are unset and returns messageId", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "resend-msg-99" }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "resend@example.com",
      otp: "112233",
      purpose: "EMAIL_VERIFY",
    });

    expect(result).toEqual({
      delivered: true,
      provider: "resend",
      messageId: "resend-msg-99",
    });
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_test_123",
        }),
      })
    );
  });

  it("5. logs full HTTP status/error and throws descriptive error on Resend !res.ok (even in development)", async () => {
    process.env.NODE_ENV = "development";
    process.env.RESEND_API_KEY = "re_test_fail";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      text: async () => '{"message":"You can only send testing emails to your own email address"}',
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new EmailService();
    await expect(
      service.sendOtpEmail({
        email: "fail@example.com",
        otp: "778899",
        purpose: "EMAIL_VERIFY",
      })
    ).rejects.toThrow(
      'Resend API error (403): {"message":"You can only send testing emails to your own email address"}'
    );

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 403,
        errorText: '{"message":"You can only send testing emails to your own email address"}',
      }),
      '[emailService] Resend API error (403): {"message":"You can only send testing emails to your own email address"}'
    );
  });

  it("6. falls back to dev/test console logger ONLY when neither SMTP nor Resend is configured", async () => {
    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "devuser@example.com",
      otp: "554433",
      purpose: "PASSWORD_RESET",
    });

    expect(result).toEqual({ delivered: true, provider: "console" });
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockLoggerInfo).toHaveBeenCalledWith(
      {
        email: "devuser@example.com",
        purpose: "PASSWORD_RESET",
        otp: "554433",
      },
      "[DEV-EMAIL] To: devuser@example.com | Purpose: PASSWORD_RESET | OTP: 554433"
    );
  });

  it("7. logStartupTransport logs active transport mode clearly for SMTP, Resend, and DEV fallback", () => {
    const service = new EmailService();

    service.logStartupTransport(true);
    expect(mockLoggerWarn).toHaveBeenCalledWith(
      "[emailService] WARNING: No SMTP_USER or RESEND_API_KEY configured — running in DEV console fallback mode"
    );

    process.env.RESEND_API_KEY = "re_key";
    service.logStartupTransport(true);
    expect(mockLoggerInfo).toHaveBeenCalledWith("[emailService] Active transport: Resend HTTPS API");

    process.env.SMTP_USER = "user@gmail.com";
    process.env.SMTP_PASS = "apppass";
    service.logStartupTransport(true);
    expect(mockLoggerInfo).toHaveBeenCalledWith(
      "[emailService] Active transport: Nodemailer SMTP (user@gmail.com)"
    );
  });

  it("8. isDeliveryAvailable distinguishes configured production providers from unconfigured production", () => {
    const service = new EmailService();
    expect(service.isDeliveryAvailable()).toBe(true); // NODE_ENV === 'test'

    process.env.NODE_ENV = "production";
    expect(service.isDeliveryAvailable()).toBe(false);

    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "app-password";
    expect(service.isDeliveryAvailable()).toBe(true);

    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    process.env.RESEND_API_KEY = "re_live_123";
    expect(service.isDeliveryAvailable()).toBe(true);
  });

  it("9. sendWelcomeEmail delivers minimalist HTML via Resend HTTPS API and escapes userName", async () => {
    process.env.RESEND_API_KEY = "re_welcome_key";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "welcome-msg-1" }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new EmailService();
    const result = await service.sendWelcomeEmail("newuser@example.com", "Alex <Dev>");

    expect(result).toEqual({
      delivered: true,
      provider: "resend",
      messageId: "welcome-msg-1",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.to).toEqual(["newuser@example.com"]);
    expect(body.subject).toBe("Welcome to TechQuery AI — Registration Successful");
    expect(body.html).toContain("Welcome to TechQuery AI, Alex &lt;Dev&gt;!");
    expect(body.html).toContain("Your registration is confirmed");
  });

  it("10. sendWelcomeEmail works via Nodemailer SMTP when configured and falls back to console when unset", async () => {
    const service = new EmailService();

    // Console fallback
    const consoleRes = await service.sendWelcomeEmail("console@example.com", "Console User");
    expect(consoleRes).toEqual({ delivered: true, provider: "console" });

    // Nodemailer SMTP
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "abcd efgh ijkl mnop";
    const smtpRes = await service.sendWelcomeEmail("smtp@example.com", "SMTP User");
    expect(smtpRes).toEqual({
      delivered: true,
      provider: "smtp",
      messageId: "<mock-msg-id@smtp.gmail.com>",
    });
  });
});
