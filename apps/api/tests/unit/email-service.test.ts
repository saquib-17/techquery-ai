import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockSendMail, mockCreateTransport, mockLoggerInfo, mockLoggerError } = vi.hoisted(() => {
  const mockSendMail = vi.fn().mockResolvedValue({ messageId: "mock-msg-id" });
  const mockCreateTransport = vi.fn(() => ({
    sendMail: mockSendMail,
  }));
  const mockLoggerInfo = vi.fn();
  const mockLoggerError = vi.fn();
  return { mockSendMail, mockCreateTransport, mockLoggerInfo, mockLoggerError };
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
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import { EmailService } from "../../src/lib/emailService.js";

describe("EmailService Unit Tests (V3.1.1 Nodemailer SMTP + Resend + Fallback)", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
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

  it("1. sends OTP email via Nodemailer Gmail SMTP as primary transport when SMTP_USER and SMTP_PASS are set", async () => {
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "abcd1234efgh5678";

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "candidate@example.com",
      name: "Candidate",
      otp: "482910",
      purpose: "EMAIL_VERIFY",
    });

    expect(result).toEqual({ delivered: true, provider: "smtp" });
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: "sender@gmail.com",
        pass: "abcd1234efgh5678",
      },
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mailArgs = mockSendMail.mock.calls[0][0];
    expect(mailArgs.from).toBe("TechQuery AI <sender@gmail.com>");
    expect(mailArgs.to).toBe("candidate@example.com");
    expect(mailArgs.subject).toBe("Verify your TechQuery AI account");
    expect(mailArgs.html).toContain("482910");
    expect(mailArgs.html).toContain("#0F0F11");
    expect(mailArgs.html).toContain("#10B981");

    expect(mockLoggerInfo).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "candidate@example.com",
        purpose: "EMAIL_VERIFY",
      }),
      "[emailService] Sent EMAIL_VERIFY OTP to candidate@example.com via Nodemailer SMTP"
    );
  });

  it("2. uses custom SMTP_HOST, SMTP_PORT (non-465 secure:false), and EMAIL_FROM when configured", async () => {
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

    expect(result).toEqual({ delivered: true, provider: "smtp" });
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: "smtp.custom.org",
      port: 587,
      secure: false,
      auth: {
        user: "noreply@custom.org",
        pass: "secret-pass",
      },
    });
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Custom Studio <noreply@custom.org>",
        to: "reset@example.com",
        subject: "Reset your TechQuery AI password",
      })
    );
  });

  it("3. falls back to Resend REST API as secondary transport when SMTP credentials are unset", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => "",
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "resend@example.com",
      otp: "112233",
      purpose: "EMAIL_VERIFY",
    });

    expect(result).toEqual({ delivered: true, provider: "resend" });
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

  it("4. logs full error details when Resend API responds with !res.ok and returns failure in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.RESEND_API_KEY = "re_test_fail";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      text: async () => '{"message":"Domain not verified"}',
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new EmailService();
    const result = await service.sendOtpEmail({
      email: "fail@example.com",
      otp: "778899",
      purpose: "EMAIL_VERIFY",
    });

    expect(result).toEqual({
      delivered: false,
      provider: "resend",
      error: '{"message":"Domain not verified"}',
    });
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 403,
        statusText: "Forbidden",
        errorData: '{"message":"Domain not verified"}',
      }),
      expect.stringContaining("Resend API error (403 Forbidden)")
    );
  });

  it("5. falls back cleanly to dev/test console logger when neither SMTP nor Resend is configured", async () => {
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

  it("6. isDeliveryAvailable distinguishes configured production providers from unconfigured production", () => {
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
});
