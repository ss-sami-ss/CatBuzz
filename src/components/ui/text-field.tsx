"use client";

import { Field } from "@base-ui/react/field";
import { useState, type InputHTMLAttributes } from "react";
import styles from "./field.module.css";

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "children"> & {
  label: string;
  name: string;
  description?: string;
  /** Message shown when a required field is left empty on submit. */
  requiredMessage?: string;
  /** Error from the server or a custom check; marks the field invalid. */
  error?: string;
  /** Rows for a multi-line field; omit for a single-line input. */
  rows?: number;
  className?: string;
  passwordToggle?: boolean;
};

/**
 * Labeled input with description and errors linked through Base UI Field (aria-describedby).
 * Pass dir="ltr" for email, phone and codes so digits and Latin text read correctly.
 */
export function TextField({
  label,
  description,
  requiredMessage = "این فیلد را پر کنید.",
  error,
  rows,
  className,
  name,
  disabled,
  required,
  passwordToggle,
  ...inputProps
}: TextFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const control = <Field.Control
    className={styles.control}
    required={required}
    render={rows ? <textarea rows={rows} /> : undefined}
    {...inputProps}
    type={passwordToggle ? (revealed ? "text" : "password") : inputProps.type}
  />;
  return (
    <Field.Root
      name={name}
      disabled={disabled}
      invalid={error ? true : undefined}
      className={[styles.field, className].filter(Boolean).join(" ")}
    >
      <Field.Label className={styles.label}>
        {label}
        {required ? <RequiredMark /> : null}
      </Field.Label>
      {passwordToggle ? <div className={styles.passwordControl}>
        {control}
        <button type="button" className={styles.passwordToggle} disabled={disabled}
          aria-label={`${revealed ? "پنهان کردن رمز" : "نمایش رمز"}${name === "passwordConfirmation" ? " در فیلد تکرار" : ""}`}
          onClick={() => setRevealed(!revealed)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.5" />
            {revealed && <path d="m3 3 18 18" />}
          </svg>
        </button>
      </div> : control}
      {description ? <Field.Description className={styles.description}>{description}</Field.Description> : null}
      <Field.Error className={styles.error} match="valueMissing">
        {requiredMessage}
      </Field.Error>
      {error ? (
        <Field.Error className={styles.error} match>
          {error}
        </Field.Error>
      ) : null}
    </Field.Root>
  );
}

/** Visual-only star; the control itself carries required / aria-required for screen readers. */
export function RequiredMark() {
  return (
    <span className={styles.required} aria-hidden="true">
      {" *"}
    </span>
  );
}
