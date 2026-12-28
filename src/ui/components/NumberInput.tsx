import { useEffect, useRef, useState } from "react";

export interface NumberInputProps {
  id?: string;
  value: number | undefined;
  /** Gets undefined when the field is empty and `optional` is set. */
  onChange: (value: number | undefined) => void;
  /** Shown value for one unit of the real one: 100 shows 0.05 as 5. */
  scale?: number;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  /** Writes 1,000 and not 1000. Amounts of money always do, years never. */
  grouped?: boolean;
  optional?: boolean;
  placeholder?: string;
  label?: string;
  className?: string;
}

/** Waits for a pause in typing, so that a half-typed number doesn't change the plan. */
const COMMIT_DELAY_MS = 350;

const show = (value: number | undefined, scale: number, grouped: boolean): string =>
  value === undefined ? "" : Number((value * scale).toFixed(4)).toLocaleString("en-US", { maximumFractionDigits: 4, useGrouping: grouped });

/** Reads what people type: "$9,900", "9 900" and "1.5" all work. Anything else gives null. */
function readNumber(text: string): number | null {
  const clean = text.replace(/[\s,$%]/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  return Number(clean);
}

export function NumberInput({
  id, value, onChange, scale = 1, min, max, prefix, suffix, grouped = prefix === "$", optional = false, placeholder, label, className = "pmw-input",
}: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = () => {
    clearTimeout(timer.current);
    const text = pending.current;
    pending.current = null;
    if (text === null) return;
    if (text.trim() === "") {
      if (optional) onChange(undefined);
      return;
    }
    const number = readNumber(text);
    if (number === null) return;
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, number)) / scale;
    if (next !== value) onChange(next);
  };
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });
  useEffect(() => () => commitRef.current(), []);

  const input = (
    <input
      id={id}
      className={className}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={draft ?? show(value, scale, grouped)}
      onChange={(event) => {
        setDraft(event.target.value);
        pending.current = event.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => commitRef.current(), COMMIT_DELAY_MS);
      }}
      onBlur={() => { commit(); setDraft(null); }}
      onKeyDown={(event) => { if (event.key === "Enter") commit(); }}
    />
  );
  if (!prefix && !suffix) return input;
  return (
    <span className="pmw-affix">
      {prefix && <span aria-hidden="true">{prefix}</span>}
      {input}
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </span>
  );
}
