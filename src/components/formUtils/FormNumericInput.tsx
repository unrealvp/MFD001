import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";

export type FormNumericInputUsage = "integer" | "decimal";
export type FormNumericInputClampMode = "none" | "hard";
export type FormNumericInputStyleType = "minimal" | "subtle";

interface FormNumericInputProps {
  value: number | undefined;
  onValueChange: (nextValue: number | undefined) => void;
  onCommitValue?: (nextValue: number | null) => void;
  onCommitBlur?: (nextValue: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  ariaLabel?: string;
  usage?: FormNumericInputUsage;
  clampMode?: FormNumericInputClampMode;
  styleType?: FormNumericInputStyleType;
  className?: string;
}

const STYLE_BY_TYPE: Record<FormNumericInputStyleType, string> = {
  minimal:
    "h-[39.6px] w-full rounded-md border border-slate-300 bg-white px-[8.8px] text-[15.4px] text-slate-900 outline-none [appearance:textfield] [-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/40",
  subtle:
    "h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-sm text-slate-800 outline-none [appearance:textfield] [-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/40",
};

function clampValue(value: number, min?: number, max?: number) {
  let nextValue = value;

  if (typeof min === "number") {
    nextValue = Math.max(min, nextValue);
  }

  if (typeof max === "number") {
    nextValue = Math.min(max, nextValue);
  }

  return nextValue;
}

function normalizeByUsage(value: number, usage: FormNumericInputUsage) {
  if (usage === "integer") {
    return Math.trunc(value);
  }

  return value;
}

function parseRawNumber(
  rawValue: string,
  usage: FormNumericInputUsage,
): number | null {
  const parsedValue = Number(rawValue);

  if (Number.isNaN(parsedValue)) {
    return null;
  }

  return normalizeByUsage(parsedValue, usage);
}

export function FormNumericInput({
  value,
  onValueChange,
  onCommitValue,
  onCommitBlur,
  min,
  max,
  step,
  placeholder,
  ariaLabel,
  usage = "integer",
  clampMode = "none",
  styleType = "minimal",
  className,
}: FormNumericInputProps) {
  // Commit-time parse: an empty or unparseable value resolves to `null`,
  // signaling the caller to reject the commit and revert to the last valid
  // value, instead of silently clamping to min/max.
  const resolveCommitValue = (rawValue: string): number | null => {
    if (rawValue.trim() === "") {
      if (clampMode === "hard" && typeof min === "number") {
        return normalizeByUsage(min, usage);
      }

      return null;
    }

    const parsedValue = parseRawNumber(rawValue, usage);

    if (parsedValue === null) {
      return null;
    }

    return clampMode === "hard" ? clampValue(parsedValue, min, max) : parsedValue;
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const rawValue = event.target.value;

    if (rawValue.trim() === "") {
      if (clampMode === "hard" && typeof min === "number") {
        onValueChange(normalizeByUsage(min, usage));
      } else {
        // Let the field go blank instead of forcing a value back in.
        onValueChange(undefined);
      }

      return;
    }

    const parsedValue = parseRawNumber(rawValue, usage);

    if (parsedValue === null) {
      // Unparseable partial input (e.g. "-", "."): keep the previous value.
      return;
    }

    onValueChange(clampMode === "hard" ? clampValue(parsedValue, min, max) : parsedValue);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || !onCommitValue) {
      return;
    }

    event.preventDefault();
    onCommitValue(resolveCommitValue(event.currentTarget.value));
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    if (!onCommitBlur) {
      return;
    }

    onCommitBlur(resolveCommitValue(event.currentTarget.value));
  };

  const resolvedPlaceholder =
    placeholder ?? (typeof min === "number" ? String(min) : undefined);

  return (
    <input
      type="number"
      value={value ?? ""}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      min={min}
      max={max}
      step={step}
      placeholder={resolvedPlaceholder}
      aria-label={ariaLabel}
      inputMode={usage === "decimal" ? "decimal" : "numeric"}
      className={`${STYLE_BY_TYPE[styleType]} ${className ?? ""}`.trim()}
    />
  );
}
