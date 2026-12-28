import type { ReactNode } from "react";

export interface FieldProps {
  label: string;
  hint?: string;
  error?: string | null;
  /** Needed when the field holds more than one control. Otherwise the label wraps the control. */
  htmlFor?: string;
  children: ReactNode;
}

export function Field({ label, hint, error, htmlFor, children }: FieldProps) {
  const body = (
    <>
      {htmlFor
        ? <label className="pmw-field-label" htmlFor={htmlFor}>{label}</label>
        : <span className="pmw-field-label">{label}</span>}
      {children}
      {error
        ? <span className="pmw-field-error" role="alert">{error}</span>
        : hint && <span className="pmw-field-hint">{hint}</span>}
    </>
  );
  return htmlFor ? <div className="pmw-field">{body}</div> : <label className="pmw-field">{body}</label>;
}
