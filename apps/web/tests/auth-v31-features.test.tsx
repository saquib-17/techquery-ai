import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/features/auth/auth.context";
import { LoginPage } from "@/features/auth/pages/LoginPage";
import { RegisterPage } from "@/features/auth/pages/RegisterPage";
import { VerifyEmailPage } from "@/features/auth/pages/VerifyEmailPage";
import { ForgotPasswordPage } from "@/features/auth/pages/ForgotPasswordPage";
import * as authApi from "@/features/auth/auth.api";

vi.mock("@/features/auth/auth.api", async () => {
  const actual = await vi.importActual<typeof import("@/features/auth/auth.api")>(
    "@/features/auth/auth.api"
  );
  return {
    ...actual,
    refreshApi: vi.fn(),
    loginApi: vi.fn(),
    registerApi: vi.fn(),
    verifyEmailApi: vi.fn(),
    verifyOtpApi: vi.fn(),
    resendOtpApi: vi.fn(),
    forgotPasswordApi: vi.fn(),
    resetPasswordApi: vi.fn(),
    googleAuthApi: vi.fn(),
  };
});

describe("V3.1 Production Authentication Upgrade (Google OAuth, 6-Digit OTP, Forgot Password)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authApi.refreshApi).mockRejectedValue(new Error("No session"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete (window as any).google;
  });

  it("1. LoginPage renders 'Continue with Google' button and 'Forgot password?' link", async () => {
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/login"]}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<div>Forgot Password Page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /forgot password\?/i })).toBeInTheDocument();
    });

    const forgotLink = screen.getByRole("link", { name: /forgot password\?/i });
    expect(forgotLink.getAttribute("href")).toBe("/forgot-password");
  });

  it("2. RegisterPage renders 'Continue with Google' button alongside registration form", async () => {
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/register"]}>
            <Routes>
              <Route path="/register" element={<RegisterPage />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
    });
  });

  it("3. ForgotPasswordPage walks through Step 1 (email request) and Step 2 (OTP reset)", async () => {
    vi.mocked(authApi.forgotPasswordApi).mockResolvedValue({
      message: "If an account exists, a 6-digit reset code has been sent.",
    });
    vi.mocked(authApi.resetPasswordApi).mockResolvedValue({
      message: "Password has been successfully reset.",
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/forgot-password"]}>
            <Routes>
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/login" element={<div>Sign In Screen</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    // Step 1: Verify elements
    expect(screen.getByRole("heading", { name: /forgot your password\?/i })).toBeInTheDocument();
    const emailInput = screen.getByLabelText(/account email address/i);
    const sendBtn = screen.getByRole("button", { name: /send 6-digit reset code/i });

    // Submit valid email
    fireEvent.change(emailInput, { target: { value: "candidate@example.com" } });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(authApi.forgotPasswordApi).toHaveBeenCalledWith({ email: "candidate@example.com" });
      expect(screen.getByRole("heading", { name: /reset your password/i })).toBeInTheDocument();
    });

    // Step 2: Fill OTP, New Password, Confirm Password
    const digit1 = screen.getByLabelText("Digit 1");
    fireEvent.change(digit1, { target: { value: "1" } });
    const digit2 = screen.getByLabelText("Digit 2");
    fireEvent.change(digit2, { target: { value: "2" } });
    const digit3 = screen.getByLabelText("Digit 3");
    fireEvent.change(digit3, { target: { value: "3" } });
    const digit4 = screen.getByLabelText("Digit 4");
    fireEvent.change(digit4, { target: { value: "4" } });
    const digit5 = screen.getByLabelText("Digit 5");
    fireEvent.change(digit5, { target: { value: "5" } });
    const digit6 = screen.getByLabelText("Digit 6");
    fireEvent.change(digit6, { target: { value: "6" } });

    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: "BrandNewPassword123!" } });
    fireEvent.change(screen.getByLabelText(/^confirm new password$/i), { target: { value: "BrandNewPassword123!" } });

    const resetSubmitBtn = screen.getByRole("button", { name: /reset password & sign in/i });
    fireEvent.click(resetSubmitBtn);

    await waitFor(() => {
      expect(authApi.resetPasswordApi).toHaveBeenCalledWith({
        email: "candidate@example.com",
        otp: "123456",
        newPassword: "BrandNewPassword123!",
      });
      expect(screen.getByText("Sign In Screen")).toBeInTheDocument();
    });
  });

  it("4. VerifyEmailPage verifies 6-digit OTP and logs in to /dashboard", async () => {
    vi.mocked(authApi.verifyOtpApi).mockResolvedValue({
      user: {
        id: "user-42",
        name: "Verified Tester",
        email: "verified@example.com",
        role: "CANDIDATE",
        tier: "FREE",
        isVerified: true,
      },
      accessToken: "mock.access.token",
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/verify-email?email=verified@example.com"]}>
            <Routes>
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/dashboard" element={<div>Candidate Dashboard Page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    // Verify elements
    expect(screen.getByRole("heading", { name: /verify your email address/i })).toBeInTheDocument();
    expect(screen.getByText(/verified@example.com/i)).toBeInTheDocument();

    // Paste or type 6 digits
    const digit1 = screen.getByLabelText("Digit 1");
    fireEvent.paste(digit1, {
      clipboardData: { getData: () => "654321" },
    });

    const verifyBtn = screen.getByRole("button", { name: /verify email/i });
    expect(verifyBtn).toBeEnabled();
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(authApi.verifyOtpApi).toHaveBeenCalledWith({
        email: "verified@example.com",
        otp: "654321",
      });
      expect(screen.getByText("Candidate Dashboard Page")).toBeInTheDocument();
    });
  });

  it("5. Continue with Google opens OAuth2 popup via initTokenClient (no One Tap prompt) and handles popup close cleanly", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-oauth-client.apps.googleusercontent.com");

    let capturedConfig: any = null;
    const requestAccessToken = vi.fn();
    const promptSpy = vi.fn();

    (window as any).google = {
      accounts: {
        id: { prompt: promptSpy },
        oauth2: {
          initTokenClient: vi.fn((cfg: any) => {
            capturedConfig = cfg;
            return { requestAccessToken };
          }),
        },
      },
    };

    vi.mocked(authApi.googleAuthApi).mockResolvedValue({
      user: {
        id: "google-user-1",
        name: "Popup User",
        email: "popup@example.com",
        role: "CANDIDATE",
        tier: "FREE",
        isVerified: true,
      },
      accessToken: "jwt.access.token",
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/login"]}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/dashboard" element={<div>Candidate Dashboard Page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    const googleBtn = await screen.findByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    expect(promptSpy).not.toHaveBeenCalled();
    expect(requestAccessToken).toHaveBeenCalledWith({ prompt: "select_account" });
    expect(capturedConfig).toBeTruthy();

    // Simulate user closing popup manually
    capturedConfig.error_callback({ type: "popup_closed" });
    await waitFor(() => {
      expect(screen.getByText(/google sign-in cancelled/i)).toBeInTheDocument();
      expect(googleBtn).toBeEnabled();
    });

    // Click again and simulate OAuth2 popup returning access_token
    fireEvent.click(googleBtn);
    await capturedConfig.callback({ access_token: "ya29.popup_access_token" });

    await waitFor(() => {
      expect(authApi.googleAuthApi).toHaveBeenCalledWith({
        access_token: "ya29.popup_access_token",
      });
      expect(screen.getByText("Candidate Dashboard Page")).toBeInTheDocument();
    });
  });
});
