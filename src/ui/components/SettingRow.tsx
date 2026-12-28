import type { ReactNode } from "react";

/** One setting: what it is and what it does on the left, the control on the right. */
export function SettingRow({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <label className="pmw-setting-row">
      <span className="pmw-setting-text">
        <span className="pmw-switch-label">{title}</span>
        {note && <span className="pmw-switch-desc">{note}</span>}
      </span>
      <span className="pmw-setting-control">{children}</span>
    </label>
  );
}
