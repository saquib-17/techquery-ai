import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Mail } from "lucide-react";
import { AuthSplitLayout } from "@/features/auth/components/AuthSplitLayout";
import { useAuth } from "@/features/auth/auth.context";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { OtpInput } from "../components/OtpInput";

const step1Schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Please enter a valid email address"),
});

const step2Schema = z
  .object({
    otp: z.string().trim().regex(/^\d{6}$/, "Must be a 6-digit code"),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters long")
      .max(128, "Password cannot exceed 128 characters")
      .regex(/[a-z]/, "Must contain at least one lowercase letter")
      .regex(/[A-Z]/, "Must contain at least one uppercase letter")
      .regex(/[0-9]/, "Must contain at least one number")
      .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;

export function ForgotPasswordPage() {
  const { forgotPassword, resetPassword } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = React.useState<1 | 2>(1);
  const [resetEmail, setResetEmail] = React.useState("");
  const [otpValue, setOtpValue] = React.useState("");
  const [apiError, setApiError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const [resendCooldown, setResendCooldown] = React.useState(0);
  const [isResending, setIsResending] = React.useState(false);

  // Step 1 Form
  const {
    register: registerStep1,
    handleSubmit: handleSubmitStep1,
    formState: { errors: errorsStep1, isSubmitting: isSubmittingStep1 },
  } = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    defaultValues: { email: "" },
  });

  // Step 2 Form
  const {
    register: registerStep2,
    handleSubmit: handleSubmitStep2,
    setValue: setValueStep2,
    formState: { errors: errorsStep2, isSubmitting: isSubmittingStep2 },
  } = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    defaultValues: { otp: "", newPassword: "", confirmPassword: "" },
  });

  // Cooldown countdown tick
  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleOtpChange = (val: string) => {
    setOtpValue(val);
    setValueStep2("otp", val, { shouldValidate: true });
  };

  const onStep1Submit = async (values: Step1Values) => {
    setApiError(null);
    try {
      const email = values.email.trim().toLowerCase();
      setResetEmail(email);
      await forgotPassword(email);
      setResendCooldown(60);
      setStep(2);
      toast({
        title: "Reset code sent",
        description: "If an account exists, a 6-digit code has been dispatched to your email.",
        variant: "info",
      });
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setApiError(err.message);
      } else {
        setApiError("Unable to process request. Please try again later.");
      }
    }
  };

  const onStep2Submit = async (values: Step2Values) => {
    setApiError(null);
    try {
      await resetPassword(resetEmail, values.otp, values.newPassword);
      toast({
        title: "Password reset complete",
        description: "Your password has been updated. Please sign in with your new credentials.",
        variant: "success",
      });
      navigate("/login", { replace: true });
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setApiError(err.message);
      } else {
        setApiError("Failed to reset password. The code may be invalid or expired.");
      }
    }
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0 || !resetEmail) return;
    setIsResending(true);
    setApiError(null);
    try {
      await forgotPassword(resetEmail);
      setResendCooldown(60);
      toast({
        title: "New code sent",
        description: "A fresh 6-digit reset code has been sent to your email.",
        variant: "info",
      });
    } catch (err: any) {
      toast({
        title: "Unable to resend",
        description: err instanceof ApiClientError ? err.message : "Please wait before trying again.",
        variant: "error",
      });
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthSplitLayout
      title={step === 1 ? "Forgot your password?" : "Reset your password"}
      subtitle={
        step === 1
          ? "Enter your account email address and we'll send a 6-digit security code to reset your password."
          : `Enter the 6-digit code sent to ${resetEmail} and choose your new password.`
      }
    >
      {apiError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{apiError}</span>
        </div>
      )}

      {step === 1 ? (
        <form onSubmit={handleSubmitStep1(onStep1Submit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Account Email Address</Label>
            <div className="relative">
              <Input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="candidate@example.com"
                error={errorsStep1.email?.message}
                {...registerStep1("email")}
              />
              <Mail className="absolute right-3 top-3 h-4 w-4 text-ink-subtle pointer-events-none" />
            </div>
          </div>

          <Button type="submit" isLoading={isSubmittingStep1} className="w-full">
            Send 6-Digit Reset Code
          </Button>

          <div className="pt-2 text-center text-xs text-ink-muted">
            <Link to="/login" className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSubmitStep2(onStep2Submit)} noValidate className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>6-Digit Verification Code</Label>
              <button
                type="button"
                disabled={resendCooldown > 0 || isResending}
                onClick={handleResendCode}
                className="text-xs text-[#10B981] hover:underline disabled:text-ink-subtle disabled:no-underline cursor-pointer"
              >
                {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
              </button>
            </div>
            <OtpInput
              value={otpValue}
              onChange={handleOtpChange}
              error={errorsStep2.otp?.message}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-password">New Password</Label>
            <div className="relative">
              <Input
                id="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Min. 8 characters"
                error={errorsStep2.newPassword?.message}
                className="pr-10"
                {...registerStep2("newPassword")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 text-ink-subtle hover:text-ink cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password">Confirm New Password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter password"
              error={errorsStep2.confirmPassword?.message}
              {...registerStep2("confirmPassword")}
            />
          </div>

          <Button type="submit" isLoading={isSubmittingStep2} className="w-full">
            Reset Password &amp; Sign In
          </Button>

          <div className="pt-2 flex items-center justify-between text-xs text-ink-muted">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setApiError(null);
              }}
              className="inline-flex items-center gap-1 text-ink-subtle hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3 w-3" />
              Use different email
            </button>
            <Link to="/login" className="text-primary hover:underline font-medium">
              Back to Sign In
            </Link>
          </div>
        </form>
      )}
    </AuthSplitLayout>
  );
}
