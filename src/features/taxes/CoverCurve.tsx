import { computeNiceTicks, formatCompactCurrency, useWidth } from "../../ui/charts";
import type { CoverYear } from "./taxes";

const PAD = { left: 48, right: 12, top: 22, bottom: 40 };

/** What cover costs at every income. The jump is where the credit ends. */
export function CoverCurve({ costAt, floor, limit, years }: {
  costAt: (income: number) => number;
  /** Below this income there is mostly no credit. */
  floor: number;
  limit: number;
  years: readonly CoverYear[];
}) {
  const [stageRef, width] = useWidth();
  const height = width < 560 ? 280 : 320;
  const right = Math.min(limit * 1.6, Math.max(limit * 1.35, ...years.map((year) => year.income * 1.05)));
  const full = costAt(limit + 1);
  const ticks = computeNiceTicks(0, Math.max(1, full), 4);
  const top = ticks[ticks.length - 1];
  const base = height - PAD.bottom;
  const xAt = (income: number): number => PAD.left + (Math.min(right, income) / right) * (width - PAD.left - PAD.right);
  const yAt = (cost: number): number => PAD.top + (1 - cost / top) * (base - PAD.top);
  const steps = 60;
  const line = Array.from({ length: steps + 1 }, (_, index) => floor + ((limit - floor) * index) / steps)
    .map((income, index) => `${index === 0 ? "M" : "L"}${xAt(income).toFixed(1)} ${yAt(costAt(income)).toFixed(1)}`).join("");
  const fullLine = `M${xAt(limit + 1)} ${yAt(full)}L${xAt(right)} ${yAt(full)}`;
  const incomes = computeNiceTicks(0, right, width < 560 ? 3 : 5).filter((income) => income <= right);

  // Ages at nearly the same spot share one label.
  const dots = years.map((year) => ({ x: xAt(year.income), y: yAt(year.pays), age: year.age }));
  const groups: { x: number; y: number; ages: number[] }[] = [];
  for (const dot of dots) {
    const near = groups.find((group) => Math.abs(group.x - dot.x) < 26 && Math.abs(group.y - dot.y) < 20);
    if (near) near.ages.push(dot.age);
    else groups.push({ x: dot.x, y: dot.y, ages: [dot.age] });
  }
  const label = (ages: number[]): string => (ages.length === 1 ? String(ages[0]) : `${Math.min(...ages)} to ${Math.max(...ages)}`);

  return (
    <div ref={stageRef} className="pmw-chart-stage" style={{ height }}>
      <svg
        viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="pmw-chart-svg" role="img"
        aria-label={`Yearly cost of health coverage by income. It jumps to ${formatCompactCurrency(full)} above ${formatCompactCurrency(limit)}.`}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={width - PAD.right} y1={yAt(tick)} y2={yAt(tick)} className="pmw-chart-grid" />
            <text x={PAD.left - 8} y={yAt(tick) + 4} textAnchor="end" className="pmw-chart-tick">{formatCompactCurrency(tick)}</text>
          </g>
        ))}
        {incomes.map((income) => (
          <text key={income} x={xAt(income)} y={base + 18} textAnchor={income === 0 ? "start" : "middle"} className="pmw-chart-tick">{formatCompactCurrency(income)}</text>
        ))}
        <text x={width - PAD.right} y={base + 35} textAnchor="end" className="pmw-chart-tick">Income that counts</text>
        <line x1={xAt(limit)} x2={xAt(limit)} y1={yAt(costAt(limit))} y2={yAt(full)} stroke="var(--danger)" strokeWidth={2} strokeDasharray="4 4" />
        <path d={line} fill="none" stroke="var(--series-forest)" strokeWidth={3} />
        <path d={fullLine} fill="none" stroke="var(--danger)" strokeWidth={3} />
        {groups.map((group) => (
          <g key={`${group.x}-${group.y}`}>
            <circle cx={group.x} cy={group.y} r={6} fill="var(--ink)" className="pmw-chart-dot" />
            <text x={Math.min(width - PAD.right - 24, group.x < PAD.left + 30 ? PAD.left + 12 : group.x)} y={group.x < PAD.left + 30 ? group.y + 5 : group.y - 12} textAnchor={group.x < PAD.left + 30 ? "start" : "middle"} className="pmw-life-text">{label(group.ages)}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
