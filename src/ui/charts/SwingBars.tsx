import type { ReactNode } from "react";

export interface SwingBar {
  id: string;
  label: string;
  value: number;
  text: ReactNode;
}

/** Bars to both sides of zero, for what each choice gains or loses. A click picks one. */
export function SwingBars({ label, bars, selected, onSelect }: {
  label: string;
  bars: readonly SwingBar[];
  selected?: string | null;
  onSelect?: (id: string) => void;
}) {
  const low = Math.min(0, ...bars.map((bar) => bar.value));
  const high = Math.max(0, ...bars.map((bar) => bar.value));
  const range = Math.max(1, high - low);
  const zero = (-low / range) * 100;
  return (
    <div className="pmw-swings" role="group" aria-label={label}>
      {bars.map((bar) => {
        const width = (Math.abs(bar.value) / range) * 100;
        return (
          <button key={bar.id} type="button" className="pmw-swing" aria-pressed={bar.id === selected} onClick={() => onSelect?.(bar.id)}>
            <span className="pmw-swing-label">{bar.label}</span>
            <span className="pmw-swing-track" aria-hidden="true">
              <span className={bar.value < 0 ? "drop" : "gain"} style={{ left: `${bar.value < 0 ? zero - width : zero}%`, width: `${width}%` }} />
              <i style={{ left: `${zero}%` }} />
            </span>
            <span className="pmw-swing-text">{bar.text}</span>
          </button>
        );
      })}
    </div>
  );
}
