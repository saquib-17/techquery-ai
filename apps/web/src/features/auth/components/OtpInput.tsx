import * as React from "react";
import { cn } from "@/lib/cn";

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  autoFocus?: boolean;
}

export function OtpInput({
  value,
  onChange,
  disabled = false,
  error,
  autoFocus = true,
}: OtpInputProps) {
  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  React.useEffect(() => {
    if (autoFocus && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [autoFocus]);

  const handleChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const char = e.target.value.slice(-1); // Take last character entered
    if (char && !/^\d$/.test(char)) return; // Allow only digits

    const chars = value.split("");
    while (chars.length < 6) chars.push("");
    chars[index] = char;
    const newValue = chars.join("").slice(0, 6);
    onChange(newValue);

    // If character entered, auto-focus next input
    if (char && index < 5 && inputRefs.current[index + 1]) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!digits[index] && index > 0 && inputRefs.current[index - 1]) {
        // Empty box backspace: focus previous
        inputRefs.current[index - 1]?.focus();
      } else {
        const chars = value.split("");
        while (chars.length < 6) chars.push("");
        chars[index] = "";
        onChange(chars.join("").trimEnd());
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData("text").trim();
    const cleaned = pasteData.replace(/\D/g, "").slice(0, 6);
    if (cleaned) {
      onChange(cleaned);
      const nextIndex = Math.min(cleaned.length, 5);
      inputRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 sm:gap-2.5">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={1}
            value={digit}
            disabled={disabled}
            onChange={(e) => handleChange(idx, e)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            aria-label={`Digit ${idx + 1}`}
            className={cn(
              "h-12 w-11 sm:w-12 rounded-lg border bg-[#0B0B0D] text-center font-mono text-xl font-bold text-white transition-all outline-none",
              error
                ? "border-red-500/80 focus:border-red-500 focus:ring-1 focus:ring-red-500"
                : digit
                  ? "border-[#10B981] bg-[#10B981]/5 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                  : "border-[#242429] hover:border-[#383842] focus:border-[#10B981] focus:ring-1 focus:ring-[#10B981]"
            )}
          />
        ))}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
