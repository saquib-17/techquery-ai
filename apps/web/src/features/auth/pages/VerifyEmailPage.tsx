import * as React from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Mail, MailCheck } from "lucide-react";
import { AuthSplitLayout } from "@/features/auth/components/AuthSplitLayout";
import { useAuth } from "@/features/auth/auth.context";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { OtpInput } from "../components/OtpInput";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { verifyOtp, resendOtp, verifyEmail } = useAuth();
  const { toast } = useToast();

  const tokenFromUrl = searchParams.get("token")?.trim() || "";
  const emailFromUrl = searchParams.get("email")?.trim() || "";
  const devTokenFromState =
    (location.state as { devToken?: string } | null)?.devToken || "";

  const [email, setEmail] = React.useState(emailFromUrl);
  const [otp, setOtp] = React.useState("");
  const [manualToken, setManualToken] = React.useState(
    tokenFromUrl || devTokenFromState
  );

  const [status, setStatus] = React.useState<"idle" | "verifying" | "verified" | "error">(
    tokenFromUrl ? "verifying" : "idle"
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isResending, setIsResending] = React.useState(false);
  const [resendCooldown, setResendCooldown] = React.useState(0);

  // 10-minute timer display
  const [timeLeft, setTimeLeft] = React.useState(600);

  React.useEffect(() => {
    if (timeLeft <= 0) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [timeLeft]);

  // Resend cooldown timer
  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Auto-verify if legacy ?token=... is present in URL
  React.useEffect(() => {
    if (tokenFromUrl) {
      void handleLegacyTokenVerification(tokenFromUrl);
    }
  }, [tokenFromUrl]);

  const handleLegacyTokenVerification = async (tokenToVerify: string) => {
    if (!tokenToVerify) {
      setStatus("error");
      setErrorMessage("Please enter a 64-character verification token.");
      return;
    }
    setStatus("verifying");
    setErrorMessage(null);
    try {
      await verifyEmail(tokenToVerify);
      setStatus("verified");
      toast({
        title: "Email verified",
        description: "Your account is active. You may now sign in.",
        variant: "success",
      });
    } catch (err: any) {
      setStatus("error");
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Verification failed. The token may be invalid or expired."
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // If manualToken is 32+ characters, run legacy verification
    if (manualToken.trim().length >= 32) {
      await handleLegacyTokenVerification(manualToken.trim());
      return;
    }

    const codeToVerify = otp.trim() || manualToken.trim();
    if (!email.trim()) {
      setErrorMessage("Email address is required.");
      return;
    }
    if (codeToVerify.length !== 6) {
      setErrorMessage("Please enter a valid 6-digit verification code.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const user = await verifyOtp(email.trim().toLowerCase(), codeToVerify);
      setStatus("verified");
      toast({
        title: `Welcome, ${user.name}!`,
        description: "Your email has been verified. Welcome to your interview studio.",
        variant: "success",
      });
      navigate("/dashboard", { replace: true });
    } catch (err: any) {
      setStatus("error");
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Verification failed. The code may be invalid or expired.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim() || resendCooldown > 0 || isResending) return;
    setIsResending(true);
    setErrorMessage(null);
    try {
      const res = await resendOtp(email.trim().toLowerCase());
      setResendCooldown(60);
      setTimeLeft(600); // Reset 10-minute timer
      toast({
        title: "Verification code sent",
        description: res.message,
        variant: "info",
      });
    } catch (err: any) {
      toast({
        title: "Unable to resend",
        description: err instanceof ApiClientError ? err.message : "Please wait before requesting a new code.",
        variant: "error",
      });
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Verify your email address"
      subtitle="Enter the 6-digit verification code sent to your email to activate your account."
    >
      {status === "verifying" ? (
        <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
          <Spinner size="lg" className="text-primary" />
          <p className="text-sm font-medium text-ink">Verifying token...</p>
        </div>
      ) : status === "verified" ? (
        <div className="space-y-5 text-center py-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft border border-primary/20 text-primary">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink">Email Verified</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Your candidate account is verified and ready for sign in.
            </p>
          </div>
          <Link to="/login" className="block">
            <Button className="w-full">Continue to Sign In</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {emailFromUrl && (
            <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary-soft p-3 text-xs text-primary">
              <MailCheck className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                A 6-digit code has been dispatched to <strong>{emailFromUrl}</strong>.
              </span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!emailFromUrl && (
              <div className="space-y-1.5">
                <Label htmlFor="verify-email">Email Address</Label>
                <div className="relative">
                  <Input
                    id="verify-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="candidate@example.com"
                    autoComplete="email"
                  />
                  <Mail className="absolute right-3 top-3 h-4 w-4 text-ink-subtle pointer-events-none" />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>6-Digit Verification Code</Label>
                <div className="flex items-center gap-1.5 text-xs text-ink-subtle font-mono">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  <span>{formatTimer(timeLeft)}</span>
                </div>
              </div>
              <OtpInput
                value={otp}
                onChange={(val) => {
                  setOtp(val);
                  if (errorMessage) setErrorMessage(null);
                }}
                error={undefined}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="verify-token">Verification Token</Label>
              <Input
                id="verify-token"
                type="text"
                value={manualToken}
                onChange={(e) => {
                  setManualToken(e.target.value);
                  if (/^\d{6}$/.test(e.target.value.trim())) {
                    setOtp(e.target.value.trim());
                  }
                }}
                placeholder="Paste 6-digit code or 64-character token"
                className="font-mono text-xs"
              />
            </div>

            <Button
              type="submit"
              isLoading={isSubmitting}
              className="w-full"
            >
              Verify Email
            </Button>

            <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
              <button
                type="button"
                disabled={resendCooldown > 0 || isResending}
                onClick={handleResend}
                className="text-[#10B981] hover:underline disabled:text-ink-subtle disabled:no-underline cursor-pointer"
              >
                {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
              </button>
              <Link to="/login" className="text-primary hover:underline font-medium">
                Sign in instead
              </Link>
            </div>
          </form>

          <div className="pt-2 text-center text-xs text-ink-muted border-t border-border">
            <Link to="/login" className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </div>
      )}
    </AuthSplitLayout>
  );
}
