import { useId } from "react";

export interface RangeInputProps {
  label: string;
  /** The value as people say it: "$6,000 less a year". */
  text: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

/** A slider for trying things out. Exact figures belong in a NumberInput. */
export function RangeInput({ label, text, value, min, max, step = 1, onChange }: RangeInputProps) {
  const id = useId();
  return (
    <div className="pmw-range">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  );
}
