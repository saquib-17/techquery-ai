import * as React from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth.context";
import { useToast } from "@/components/ui/toast";
import { useNavigate } from "react-router-dom";
import { ApiClientError } from "@/lib/api";

export interface GoogleSignInButtonProps {
  disabled?: boolean;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Error {
  type?: "popup_failed_to_open" | "popup_closed" | "unknown" | string;
  message?: string;
}

export function GoogleSignInButton({ disabled }: GoogleSignInButtonProps) {
  const { googleAuth } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = React.useState(false);

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const tokenClientRef = React.useRef<GoogleTokenClient | null>(null);
  const tokenClientIdRef = React.useRef<string | null>(null);

  const handleTokenResponse = React.useCallback(
    async (tokenResponse: GoogleTokenResponse) => {
      if (tokenResponse?.error || !tokenResponse?.access_token) {
        setIsLoading(false);
        if (tokenResponse?.error && tokenResponse.error !== "access_denied") {
          toast({
            title: "Google Sign-In Cancelled",
            description:
              tokenResponse.error_description || "Google authentication was not completed.",
            variant: "info",
          });
        }
        return;
      }

      try {
        const user = await googleAuth({ access_token: tokenResponse.access_token });
        toast({
          title: `Welcome, ${user.name}`,
          description: "Signed in with Google successfully.",
          variant: "success",
        });
        navigate("/dashboard", { replace: true });
      } catch (err: any) {
        toast({
          title: "Google Sign-In Failed",
          description:
            err instanceof ApiClientError
              ? err.message
              : "Unable to authenticate with Google. Please try again.",
          variant: "error",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [googleAuth, navigate, toast]
  );

  const handleTokenError = React.useCallback(
    (err: GoogleOAuth2Error) => {
      setIsLoading(false);
      if (err?.type === "popup_closed") {
        toast({
          title: "Google Sign-In Cancelled",
          description: "The Google sign-in window was closed before completing authentication.",
          variant: "info",
        });
      } else if (err?.type === "popup_failed_to_open") {
        toast({
          title: "Popup Blocked",
          description: "Please allow popups for this site so the Google sign-in window can open.",
          variant: "error",
        });
      } else {
        toast({
          title: "Google Sign-In Failed",
          description: err?.message || "Unable to complete Google authentication.",
          variant: "error",
        });
      }
    },
    [toast]
  );

  const callbackRef = React.useRef(handleTokenResponse);
  const errorCallbackRef = React.useRef(handleTokenError);

  React.useEffect(() => {
    callbackRef.current = handleTokenResponse;
  }, [handleTokenResponse]);

  React.useEffect(() => {
    errorCallbackRef.current = handleTokenError;
  }, [handleTokenError]);

  const ensureTokenClient = React.useCallback((): GoogleTokenClient | null => {
    if (!googleClientId || typeof window === "undefined") return null;
    const oauth2 = (window as any).google?.accounts?.oauth2;
    if (!oauth2?.initTokenClient) return null;

    if (!tokenClientRef.current || tokenClientIdRef.current !== googleClientId) {
      tokenClientRef.current = oauth2.initTokenClient({
        client_id: googleClientId,
        scope: "openid email profile",
        callback: (response: GoogleTokenResponse) => {
          void callbackRef.current(response);
        },
        error_callback: (error: GoogleOAuth2Error) => {
          errorCallbackRef.current(error);
        },
      });
      tokenClientIdRef.current = googleClientId;
    }

    return tokenClientRef.current;
  }, [googleClientId]);

  React.useEffect(() => {
    if (!googleClientId) return;

    if (ensureTokenClient()) return;

    let script = document.getElementById("google-gsi-script") as HTMLScriptElement | null;
    const onLoad = () => {
      ensureTokenClient();
    };

    if (!script) {
      script = document.createElement("script");
      script.id = "google-gsi-script";
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", onLoad);
      document.body.appendChild(script);
    } else {
      script.addEventListener("load", onLoad);
    }

    return () => {
      script?.removeEventListener("load", onLoad);
    };
  }, [googleClientId, ensureTokenClient]);

  const handleGoogleClick = () => {
    if (!googleClientId) {
      toast({
        title: "Google Sign-In Setup",
        description: "Add VITE_GOOGLE_CLIENT_ID to your .env file to enable 1-click Google Sign-In.",
        variant: "info",
      });
      return;
    }

    const client = ensureTokenClient();
    if (!client) {
      toast({
        title: "Google Services Initializing",
        description: "Google Sign-In is still loading. Please try again in a moment.",
        variant: "info",
      });
      return;
    }

    setIsLoading(true);
    try {
      client.requestAccessToken({ prompt: "select_account" });
    } catch {
      setIsLoading(false);
      toast({
        title: "Google Sign-In Failed",
        description: "Unable to open Google sign-in popup. Please try again.",
        variant: "error",
      });
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      isLoading={isLoading}
      disabled={disabled || isLoading}
      onClick={handleGoogleClick}
      className="w-full flex items-center justify-center gap-3 bg-[#151518] hover:bg-[#1A1A1F] border-[#242429] hover:border-[#10B981]/50 text-white font-medium py-2.5 h-10 transition-colors shadow-sm cursor-pointer"
    >
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        />
      </svg>
      <span>Continue with Google</span>
    </Button>
  );
}
