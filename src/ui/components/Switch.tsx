export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: SwitchProps) {
  return (
    <div className="pmw-switch-row">
      <div className="pmw-switch-copy">
        <span className="pmw-switch-label">{label}</span>
        {description && <span className="pmw-switch-desc">{description}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`pmw-switch ${checked ? "checked" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="pmw-switch-thumb" />
      </button>
    </div>
  );
}
