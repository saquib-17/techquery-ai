import * as React from "react";
import { api, setAccessToken } from "@/lib/api";
import {
  loginApi,
  registerApi,
  verifyEmailApi,
  resendVerificationApi,
  verifyOtpApi,
  resendOtpApi,
  forgotPasswordApi,
  resetPasswordApi,
  googleAuthApi,
  refreshApi,
  logoutApi,
  logoutAllApi,
  type AuthUser,
  type LoginPayload,
  type RegisterPayload,
  type RegisterResponse,
  type VerifyEmailResponse,
  type MessageResponse,
} from "./auth.api";

export interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<RegisterResponse>;
  verifyEmail: (token: string) => Promise<VerifyEmailResponse>;
  resendVerification: (email: string) => Promise<MessageResponse>;
  verifyOtp: (email: string, otp: string) => Promise<AuthUser>;
  resendOtp: (email: string) => Promise<MessageResponse>;
  forgotPassword: (email: string) => Promise<MessageResponse>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<MessageResponse>;
  googleAuth: (input: string | { access_token: string } | { credential: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

function decodeJwtClaims(token: string): {
  userId?: string;
  role?: "CANDIDATE" | "ADMIN";
  tier?: "FREE" | "PRO";
} {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return {};
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(base64);
    const parsed = JSON.parse(json) as {
      sub?: string;
      userId?: string;
      role?: "CANDIDATE" | "ADMIN";
      tier?: "FREE" | "PRO";
    };
    return {
      userId: parsed.sub || parsed.userId,
      role: parsed.role,
      tier: parsed.tier,
    };
  } catch {
    return {};
  }
}

interface RestoredSession {
  accessToken: string;
  user: AuthUser;
}

// Module-level single-flight lock prevents React 19 <StrictMode> double-mounts
// from firing two concurrent POST /auth/refresh requests (which triggers
// refresh token rotation reuse detection and revokes the session).
let inFlightRestorePromise: Promise<RestoredSession> | null = null;

function restoreSessionSingleFlight(): Promise<RestoredSession> {
  if (inFlightRestorePromise) {
    return inFlightRestorePromise;
  }

  inFlightRestorePromise = (async () => {
    const { accessToken: refreshedToken } = await refreshApi();
    setAccessToken(refreshedToken);
    const claims = decodeJwtClaims(refreshedToken);

    let restoredName = "Candidate";
    try {
      const profileRes = await api.get<{
        success: boolean;
        data: { profile?: { fullName?: string } };
      }>("/profile");
      if (profileRes.data?.data?.profile?.fullName) {
        restoredName = profileRes.data.data.profile.fullName;
      }
    } catch {
      // Profile may not be created yet (pre-onboarding); fallback safely
    }

    return {
      accessToken: refreshedToken,
      user: {
        id: claims.userId ?? "",
        name: restoredName,
        email: "",
        role: claims.role ?? "CANDIDATE",
        tier: claims.tier ?? "FREE",
        isVerified: true,
      },
    };
  })().finally(() => {
    inFlightRestorePromise = null;
  });

  return inFlightRestorePromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [accessToken, setTokenState] = React.useState<string | null>(null);
  const [isInitializing, setIsInitializing] = React.useState<boolean>(true);

  const applyAccessToken = React.useCallback((token: string | null) => {
    setAccessToken(token);
    setTokenState(token);
  }, []);

  // Silent session restoration via HttpOnly refresh cookie on initial mount
  React.useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      try {
        const restored = await restoreSessionSingleFlight();
        if (cancelled) return;

        applyAccessToken(restored.accessToken);
        setUser(restored.user);
      } catch {
        if (!cancelled) {
          applyAccessToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [applyAccessToken]);

  // Listen for forced session expiration events from Axios interceptor
  React.useEffect(() => {
    const handleSessionExpired = () => {
      applyAccessToken(null);
      setUser(null);
    };

    window.addEventListener("auth:session-expired", handleSessionExpired);
    return () => {
      window.removeEventListener("auth:session-expired", handleSessionExpired);
    };
  }, [applyAccessToken]);

  const login = React.useCallback(
    async (payload: LoginPayload): Promise<AuthUser> => {
      const data = await loginApi(payload);
      applyAccessToken(data.accessToken);
      setUser(data.user);
      return data.user;
    },
    [applyAccessToken]
  );

  const register = React.useCallback(
    async (payload: RegisterPayload): Promise<RegisterResponse> => {
      return registerApi(payload);
    },
    []
  );

  const verifyEmail = React.useCallback(
    async (token: string): Promise<VerifyEmailResponse> => {
      return verifyEmailApi({ token });
    },
    []
  );

  const resendVerification = React.useCallback(
    async (email: string): Promise<MessageResponse> => {
      return resendVerificationApi({ email });
    },
    []
  );

  const verifyOtp = React.useCallback(
    async (email: string, otp: string): Promise<AuthUser> => {
      const data = await verifyOtpApi({ email, otp });
      applyAccessToken(data.accessToken);
      setUser(data.user);
      return data.user;
    },
    [applyAccessToken]
  );

  const resendOtp = React.useCallback(
    async (email: string): Promise<MessageResponse> => {
      return resendOtpApi({ email });
    },
    []
  );

  const forgotPassword = React.useCallback(
    async (email: string): Promise<MessageResponse> => {
      return forgotPasswordApi({ email });
    },
    []
  );

  const resetPassword = React.useCallback(
    async (email: string, otp: string, newPassword: string): Promise<MessageResponse> => {
      return resetPasswordApi({ email, otp, newPassword });
    },
    []
  );

  const googleAuth = React.useCallback(
    async (input: string | { access_token: string } | { credential: string }): Promise<AuthUser> => {
      const payload = typeof input === "string" ? { credential: input } : input;
      const data = await googleAuthApi(payload);
      applyAccessToken(data.accessToken);
      setUser(data.user);
      return data.user;
    },
    [applyAccessToken]
  );

  const logout = React.useCallback(async () => {
    try {
      await logoutApi();
    } finally {
      applyAccessToken(null);
      setUser(null);
    }
  }, [applyAccessToken]);

  const logoutAll = React.useCallback(async () => {
    try {
      await logoutAllApi();
    } finally {
      applyAccessToken(null);
      setUser(null);
    }
  }, [applyAccessToken]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      isInitializing,
      login,
      register,
      verifyEmail,
      resendVerification,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      googleAuth,
      logout,
      logoutAll,
    }),
    [
      user,
      accessToken,
      isInitializing,
      login,
      register,
      verifyEmail,
      resendVerification,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      googleAuth,
      logout,
      logoutAll,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
