import * as React from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth.context";
import { useToast } from "@/components/ui/toast";
import { useNavigate } from "react-router-dom";
import { ApiClientError } from "@/lib/api";

export interface GoogleSignInButtonProps {
  disabled?: boolean;
}

export function GoogleSignInButton({ disabled }: GoogleSignInButtonProps) {
  const { googleAuth } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = React.useState(false);

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const initializedClientIdRef = React.useRef<string | null>(null);

  const handleCredentialResponse = React.useCallback(
    async (response: { credential?: string }) => {
      if (!response.credential) {
        setIsLoading(false);
        return;
      }

      try {
        const user = await googleAuth(response.credential);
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

  const callbackRef = React.useRef(handleCredentialResponse);
  React.useEffect(() => {
    callbackRef.current = handleCredentialResponse;
  }, [handleCredentialResponse]);

  const ensureGsiInitialized = React.useCallback((): boolean => {
    if (!googleClientId || typeof window === "undefined") return false;
    const google = (window as any).google;
    if (!google?.accounts?.id) return false;

    if (initializedClientIdRef.current !== googleClientId) {
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response: { credential?: string }) => {
          void callbackRef.current(response);
        },
        use_fedcm_for_prompt: true,
      });
      initializedClientIdRef.current = googleClientId;
    }
    return true;
  }, [googleClientId]);

  React.useEffect(() => {
    if (!googleClientId) return;

    if (ensureGsiInitialized()) return;

    let script = document.getElementById("google-gsi-script") as HTMLScriptElement | null;
    const onLoad = () => {
      ensureGsiInitialized();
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
  }, [googleClientId, ensureGsiInitialized]);

  const handleGoogleClick = async () => {
    // If client ID is not configured, display a clear setup hint
    if (!googleClientId) {
      toast({
        title: "Google Sign-In Setup",
        description: "Add VITE_GOOGLE_CLIENT_ID to your .env file to enable 1-click Google Sign-In.",
        variant: "info",
      });
      return;
    }

    setIsLoading(true);
    try {
      if (ensureGsiInitialized()) {
        const google = (window as any).google;
        google.accounts.id.prompt((notification: any) => {
          if (notification?.isDismissedMoment?.()) {
            setIsLoading(false);
            return;
          }
          if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
            setIsLoading(false);
            const reason =
              notification?.getNotDisplayedReason?.() ||
              notification?.getSkippedReason?.() ||
              "prompt_suppressed";
            toast({
              title: "Google Prompt Unavailable",
              description: `Browser suppressed Google One Tap (${reason}). Ensure popups/third-party sign-in are allowed for this origin.`,
              variant: "info",
            });
          }
        });
      } else {
        setIsLoading(false);
        toast({
          title: "Google Services Initializing",
          description: "Google Sign-In script is still loading. Please try again in a moment.",
          variant: "info",
        });
      }
    } catch {
      setIsLoading(false);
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
