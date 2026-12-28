import { useState } from "react";
import { computeNiceTicks, formatCompactCurrency } from "./format";
import { useWidth } from "./useWidth";

export interface StartsChartProps {
  label: string;
  /** One bar for each starting year. `failedAge` is set where the money ran out. */
  starts: readonly { year: number; value: number; failedAge: number | null }[];
  endAge: number;
  height?: number;
}

const PAD = { left: 52, right: 10, top: 14, bottom: 26 };

/** What was left for every starting year in history. A cross marks a start that ran out. */
export function StartsChart({ label, starts, endAge, height = 320 }: StartsChartProps) {
  const [stageRef, width] = useWidth();
  const [picked, setPicked] = useState<number | null>(null);

  const count = starts.length;
  if (count === 0) return null;
  const inner = Math.max(40, width - PAD.left - PAD.right);
  const slot = inner / count;
  const bar = Math.max(1, slot - (slot > 8 ? 3 : 1.2));
  const base = height - PAD.bottom;
  const ticks = computeNiceTicks(0, Math.max(1, ...starts.map((item) => item.value)), 4);
  const yMax = ticks[ticks.length - 1];
  const yAt = (value: number): number => PAD.top + (1 - value / yMax) * (base - PAD.top);
  const xAt = (index: number): number => PAD.left + (index + 0.5) * slot;

  const firstFailed = starts.findIndex((item) => item.failedAge !== null);
  const index = Math.min(count - 1, picked ?? Math.max(0, firstFailed));
  const read = starts[index];
  const text = read.failedAge === null ? `${formatCompactCurrency(read.value)} left at ${endAge}` : `Ran out at ${read.failedAge}`;
  const every = inner / count < 14 ? 10 : 5;

  const moveBy = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : step === undefined ? null : index + step;
    if (next === null) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(count - 1, next)));
  };
  const pick = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
    setPicked(Math.max(0, Math.min(count - 1, Math.floor(share * count))));
  };

  return (
    <figure className="pmw-chart">
      <p className="pmw-starts-read"><strong>Started in {read.year}:</strong> {text}</p>
      <div
        ref={stageRef}
        className="pmw-chart-stage"
        style={{ height }}
        role="slider"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to read each start.`}
        aria-valuemin={starts[0].year}
        aria-valuemax={starts[count - 1].year}
        aria-valuenow={read.year}
        aria-valuetext={`Started in ${read.year}. ${text}`}
        onKeyDown={moveBy}
      >
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="pmw-chart-svg" aria-hidden="true">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={width - PAD.right} y1={yAt(tick)} y2={yAt(tick)} className="pmw-chart-grid" />
              <text x={PAD.left - 8} y={yAt(tick) + 4} textAnchor="end" className="pmw-chart-tick">{formatCompactCurrency(tick)}</text>
            </g>
          ))}
          {picked !== null && <rect x={xAt(index) - slot / 2} y={PAD.top - 6} width={slot} height={base - PAD.top + 6} className="pmw-chart-pick" />}
          {starts.map((item, i) => (
            <g key={item.year}>
              {item.failedAge === null
                ? <rect x={xAt(i) - bar / 2} y={yAt(item.value)} width={bar} height={Math.max(2, base - yAt(item.value))} rx={1} fill="var(--series-forest)" />
                : <path d={`M${xAt(i) - 4} ${base - 12}l8 8m0 -8l-8 8`} stroke="var(--danger)" strokeWidth={2.5} strokeLinecap="round" />}
              {(item.year % every === 0 || count <= 3) && <text x={xAt(i)} y={base + 18} textAnchor="middle" className="pmw-chart-tick">{item.year}</text>}
            </g>
          ))}
          <rect x={PAD.left} y={0} width={inner} height={height} fill="transparent" className="pmw-chart-hit" onPointerDown={pick} onPointerMove={pick} />
        </svg>
      </div>
      <figcaption className="pmw-legend">
        <span><i data-kind="box" style={{ background: "var(--series-forest)" }} />Lasted</span>
        {firstFailed >= 0 && <span><b className="pmw-cross" aria-hidden="true">✕</b>Ran out</span>}
      </figcaption>
    </figure>
  );
}
