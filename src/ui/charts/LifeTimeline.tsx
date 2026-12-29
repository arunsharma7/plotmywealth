import { useMemo, type KeyboardEvent } from "react";
import { datedYears, estimateLoanPayoff, linkedSellYear, type LoanPayoffEstimate } from "../../engine";
import type { PlanData } from "../../types";
import type { EditableItemType } from "../../features/types";
import type { PageId } from "../../features/pages";
import { ageTicks } from "./axis";
import { useWidth } from "./useWidth";

export type TimelineTone = "accent" | "ink" | "cobalt" | "amber" | "terracotta";
export type TimelineSpanTone = "work" | "terracotta" | "amber";

export interface TimelineTarget {
  page: PageId;
  itemType?: EditableItemType;
  itemId?: string;
}

export interface TimelineMark {
  id: string;
  age: number;
  label: string;
  tone: TimelineTone;
  target?: TimelineTarget;
}

export interface TimelineSpan {
  id: string;
  label: string;
  fromAge: number;
  toAge: number;
  tone: TimelineSpanTone;
}

export interface LifeTimelineData {
  minAge: number;
  maxAge: number;
  spans: TimelineSpan[];
  marks: TimelineMark[];
}

export interface PlacedTimelineMark extends TimelineMark {
  /** Pixel position along the axis. */
  x: number;
  labelX: number;
  /** Left and right edges of the label, for collision checks. */
  from: number;
  to: number;
  /** 0 and 1 sit above the axis; 2 and 3 sit below it. Rows 0 and 2 are closer to the axis. */
  row: 0 | 1 | 2 | 3;
  side: "top" | "bottom";
  anchor: "start" | "end";
  showLabel: boolean;
}

/** A little room at each end so the first and last pins are never clipped. */
export const TIMELINE_PAD = 16;
const LABEL_OFFSET = 7;
const LABEL_CHAR_WIDTH = 6.4;
const LABEL_GAP = 8;

const xAt = (age: number, minAge: number, maxAge: number, width: number): number => {
  if (maxAge <= minAge) return width / 2;
  // On a width narrower than two pads the pad shrinks, so every pin stays inside the viewBox.
  const pad = Math.min(TIMELINE_PAD, Math.max(0, (width - 1) / 2));
  const inner = Math.max(1, width - pad * 2);
  return pad + ((age - minAge) / (maxAge - minAge)) * inner;
};

const clampAge = (age: number, minAge: number, maxAge: number): number =>
  Math.min(maxAge, Math.max(minAge, age));

/**
 * Places each label on one of four tiers (two above the axis, two below) so that
 * nearby moments alternate sides and their names never overlap. A moment with no
 * room for its label keeps its pin and tooltip, and drops the visible text.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function placeTimelineMarks(
  marks: readonly TimelineMark[],
  minAge: number,
  maxAge: number,
  width: number,
): PlacedTimelineMark[] {
  const taken: [number, number][][] = [[], [], [], []];
  // Try the near tier above, then the near tier below, then the far tiers.
  const rowOrder: (0 | 1 | 2 | 3)[] = [0, 2, 1, 3];

  return [...marks]
    .sort((a, b) => a.age - b.age)
    .map((mark) => {
      const x = xAt(mark.age, minAge, maxAge, width);
      const textWidth = Math.max(0, mark.label.length * LABEL_CHAR_WIDTH + 4);
      const anchor: "start" | "end" = x + LABEL_OFFSET + textWidth > width - 2 ? "end" : "start";
      const labelX = anchor === "start" ? x + LABEL_OFFSET : x - LABEL_OFFSET;
      const from = anchor === "start" ? labelX : labelX - textWidth;
      const to = from + textWidth;
      const span: [number, number] = [from, to];

      const row = rowOrder.find((index) =>
        from >= 2 - 0.01
        && to <= width - 2 + 0.01
        && taken[index].every(([a, b]) => span[0] > b + LABEL_GAP || span[1] < a - LABEL_GAP));

      if (row === undefined) {
        return { ...mark, x, labelX, from, to, row: 0 as const, side: "top" as const, anchor, showLabel: false };
      }
      taken[row].push(span);
      return {
        ...mark,
        x,
        labelX,
        from,
        to,
        row,
        side: row < 2 ? "top" as const : "bottom" as const,
        anchor,
        showLabel: true,
      };
    });
}

/**
 * Every turning point in a plan on one age ruler. Working years, debt and care
 * phases become thin spans; each moment a person can open becomes a pin.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildLifeTimeline(plan: PlanData): LifeTimelineData {
  const { settings } = plan;
  const minAge = settings.currentAge;
  const maxAge = settings.maxAge;
  const ageIn = (year: number): number => settings.currentAge + year - settings.currentYear;
  const currentYear = settings.currentYear;

  const spans: TimelineSpan[] = [];
  const marks: TimelineMark[] = [];
  const seen = new Set<string>();

  const addMark = (mark: TimelineMark) => {
    if (!Number.isFinite(mark.age) || mark.age < minAge || mark.age > maxAge) return;
    if (seen.has(mark.id)) return;
    seen.add(mark.id);
    marks.push({ ...mark, age: clampAge(mark.age, minAge, maxAge) });
  };

  const span = (item: TimelineSpan) => {
    const fromAge = clampAge(Math.min(item.fromAge, item.toAge), minAge, maxAge);
    const toAge = clampAge(Math.max(item.fromAge, item.toAge), minAge, maxAge);
    if (toAge <= minAge || fromAge >= maxAge) return;
    if (toAge <= fromAge && fromAge <= minAge) return;
    spans.push({ ...item, fromAge, toAge });
  };

  // ─── Spans ───

  // Working pay: from the earliest active salary to the latest salary end.
  const salaries = plan.income
    .filter((item) => item.incomeType === "salary" && item.amount > 0)
    .map((item) => datedYears(item, settings))
    .map(({ startYear, endYear }) => ({
      startAge: ageIn(startYear),
      endAge: endYear === undefined ? maxAge : ageIn(endYear),
    }))
    .filter(({ startAge, endAge }) => endAge >= minAge && startAge <= maxAge);
  if (salaries.length > 0) {
    const fromAge = Math.min(...salaries.map((item) => item.startAge));
    const toAge = Math.max(...salaries.map((item) => item.endAge));
    if (toAge > minAge && fromAge < maxAge) {
      span({ id: "work", label: "Working years", fromAge, toAge, tone: "work" });
    }
  }

  // Active loans, from today to the latest payoff or linked sale.
  const activeLoans = plan.liabilities.filter((loan) => !loan.isPaidOff && loan.currentBalance > 0);
  const estimates = new Map<string, LoanPayoffEstimate>();
  for (const loan of activeLoans) {
    estimates.set(loan.id, estimateLoanPayoff(loan, currentYear, { sellYear: linkedSellYear(loan, plan) }));
  }
  // A loan that never pays off (status "grows") has no payoff year; its debt runs to the last age.
  const neverEnds = activeLoans.some((loan) => estimates.get(loan.id)?.year === undefined);
  const payoffAges = [...estimates.values()].flatMap((estimate) => estimate.year === undefined ? [] : [ageIn(estimate.year)]);
  const latestPayoff = neverEnds ? maxAge : payoffAges.length > 0 ? Math.max(...payoffAges) : undefined;
  if (latestPayoff !== undefined && latestPayoff > minAge) {
    const label = activeLoans.length === 1 ? (activeLoans[0].name || "Loan") : "Loans";
    span({ id: "loans", label, fromAge: minAge, toAge: latestPayoff, tone: "terracotta" });
  }

  // Healthcare phases that do not run the whole plan.
  for (const expense of plan.expenses) {
    if (expense.category !== "healthcare" || expense.amount <= 0) continue;
    const { startYear, endYear } = datedYears(expense, settings);
    const recurring = endYear === undefined || endYear > startYear;
    if (!recurring) continue;
    const fromAge = clampAge(ageIn(startYear), minAge, maxAge);
    const toAge = endYear === undefined ? maxAge : clampAge(ageIn(endYear), minAge, maxAge);
    if (toAge <= minAge || fromAge >= maxAge || toAge <= fromAge) continue;
    if (fromAge > minAge || toAge < maxAge) {
      span({ id: `care-${expense.id}`, label: expense.name || "Healthcare", fromAge, toAge, tone: "amber" });
    }
  }

  // ─── Marks ───

  // Your retirement.
  const retirementAge = settings.retirementAge ?? 65;
  addMark({ id: "retire", age: retirementAge, label: "Retire", tone: "accent", target: { page: "you" } });

  // Partner retires, when it falls in a different year from yours.
  if (settings.partnerAge !== undefined && settings.partnerRetirementAge !== undefined) {
    const partnerRetiresAtYourAge = settings.currentAge + (settings.partnerRetirementAge - settings.partnerAge);
    if (partnerRetiresAtYourAge !== retirementAge) {
      addMark({ id: "partner-retire", age: partnerRetiresAtYourAge, label: "Partner retires", tone: "cobalt", target: { page: "you" } });
    }
  }

  // Named milestones.
  for (const milestone of settings.milestones ?? []) {
    addMark({
      id: `milestone-${milestone.id}`,
      age: milestone.age,
      label: milestone.name || "Milestone",
      tone: "ink",
      target: { page: "milestones" },
    });
  }

  // Loan payoffs, at the payoff age or when a linked asset is sold.
  for (const loan of activeLoans) {
    const estimate = estimates.get(loan.id);
    if (estimate?.year === undefined) continue;
    const age = ageIn(estimate.year);
    const name = loan.name || "Debt";
    addMark({
      id: `loan-${loan.id}`,
      age,
      label: estimate.status === "sold" ? `${name} paid off on sale` : `${name} paid off`,
      tone: "ink",
      target: { page: "property", itemType: "liability", itemId: loan.id },
    });
  }

  // One-time windfalls and one-time big costs. A zero amount moves nothing, so it earns no pin.
  for (const income of plan.income) {
    if (income.incomeType === "socialSecurity" || income.amount <= 0) continue;
    const { startYear, endYear } = datedYears(income, settings);
    if (endYear === undefined || endYear !== startYear) continue;
    addMark({
      id: `income-${income.id}`,
      age: ageIn(startYear),
      label: income.name || "Windfall",
      tone: "amber",
      target: { page: "income", itemType: "income", itemId: income.id },
    });
  }
  for (const expense of plan.expenses) {
    if (expense.amount <= 0) continue;
    const { startYear, endYear } = datedYears(expense, settings);
    if (endYear === undefined || endYear !== startYear) continue;
    addMark({
      id: `expense-${expense.id}`,
      age: ageIn(startYear),
      label: expense.name || "One-time cost",
      tone: "amber",
      target: { page: "spending", itemType: "expense", itemId: expense.id },
    });
  }

  // Future purchases and planned sales of things owned.
  for (const asset of plan.realAssets) {
    const named = asset.name.trim() !== "";
    if (asset.purchaseYear > currentYear) {
      addMark({
        id: `buy-${asset.id}`,
        age: ageIn(asset.purchaseYear),
        label: named ? `Buy ${asset.name}` : "Buy",
        tone: "amber",
        target: { page: "property", itemType: "asset", itemId: asset.id },
      });
    }
    if (
      asset.sellYear !== undefined
      && asset.sellYear >= currentYear
      && asset.sellYear >= asset.purchaseYear
    ) {
      addMark({
        id: `sell-${asset.id}`,
        age: ageIn(asset.sellYear),
        label: named ? `Sell ${asset.name}` : "Sell",
        tone: "amber",
        target: { page: "property", itemType: "asset", itemId: asset.id },
      });
    }
  }

  // Social Security start.
  const benefits = plan.income.filter((source) => source.incomeType === "socialSecurity");
  const benefitStart = benefits.length > 0
    ? ageIn(Math.min(...benefits.map((source) => datedYears(source, settings).startYear)))
    : settings.socialSecurityAmount ? settings.socialSecurityStartAge ?? 67 : null;
  if (benefitStart !== null) {
    addMark({ id: "social-security", age: benefitStart, label: "Social Security", tone: "cobalt", target: { page: "income" } });
  }

  // Medicare at 65.
  addMark({ id: "medicare", age: 65, label: "Medicare", tone: "ink", target: { page: "health" } });

  // Move abroad.
  if (settings.abroad) {
    addMark({ id: "abroad", age: settings.abroad.fromAge, label: "Move abroad", tone: "amber", target: { page: "abroad" } });
  }

  marks.sort((a, b) => a.age - b.age);
  return { minAge, maxAge, spans, marks };
}

// ─── Drawing ───

const VIEW_HEIGHT = 168;
const AXIS_Y = 66;
const TOP_LABEL_Y = [40, 20] as const;
const BOTTOM_LABEL_Y = [112, 132] as const;
const SPAN_Y = { work: 76, terracotta: 82, amber: 88 } as const;
const TICK_Y = 154;

const rowY = (row: 0 | 1 | 2 | 3): number =>
  row === 0 ? TOP_LABEL_Y[0] : row === 1 ? TOP_LABEL_Y[1] : row === 2 ? BOTTOM_LABEL_Y[0] : BOTTOM_LABEL_Y[1];

export interface LifeTimelinePlotProps {
  data: LifeTimelineData;
  width: number;
  onSelect?: (target: TimelineTarget) => void;
}

/**
 * The measured desktop drawing, split from the wrapper so that tests can walk
 * its buttons and keyboard handlers without a browser layout.
 */
export function LifeTimelinePlot({ data, width, onSelect }: LifeTimelinePlotProps) {
  const { minAge, maxAge, spans, marks } = data;
  const placed = placeTimelineMarks(marks, minAge, maxAge, width);
  const ticks = ageTicks(minAge, maxAge, width);

  const select = (target: TimelineTarget | undefined) => {
    if (target) onSelect?.(target);
  };
  const onKeyDown = (event: KeyboardEvent<SVGGElement>, target: TimelineTarget | undefined) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    select(target);
  };

  return (
    <>
      <div className="pmw-timeline-desktop">
        <svg
          width={width}
          height={VIEW_HEIGHT}
          viewBox={`0 0 ${width} ${VIEW_HEIGHT}`}
          className="pmw-timeline-svg"
          role="group"
          aria-label="Life events by age"
        >
          <line x1={0} x2={width} y1={AXIS_Y} y2={AXIS_Y} className="pmw-timeline-axis" />
          {ticks.map((age) => {
            const x = xAt(age, minAge, maxAge, width);
            return (
              <g key={age}>
                <line x1={x} x2={x} y1={AXIS_Y} y2={AXIS_Y + 4} className="pmw-timeline-tick-line" />
                <text x={x} y={TICK_Y} textAnchor="middle" className="pmw-timeline-tick">{age}</text>
              </g>
            );
          })}
          {spans.map((item) => {
            const from = xAt(item.fromAge, minAge, maxAge, width);
            const to = xAt(item.toAge, minAge, maxAge, width);
            return (
              <rect
                key={item.id}
                x={from}
                y={SPAN_Y[item.tone]}
                width={Math.max(2, to - from)}
                height={4}
                rx={2}
                className={`pmw-timeline-span pmw-timeline-span-${item.tone}`}
              >
                <title>{`${item.label}, ages ${item.fromAge} to ${item.toAge}`}</title>
              </rect>
            );
          })}
          {placed.map((mark) => {
            const y = rowY(mark.row);
            const top = mark.side === "top";
            const stemEnd = top ? y + 4 : y - 11;
            return (
              <g
                key={mark.id}
                className={`pmw-timeline-mark pmw-timeline-mark-${mark.tone}`}
                role="button"
                tabIndex={0}
                aria-label={`${mark.label}, age ${mark.age}`}
                onClick={() => select(mark.target)}
                onKeyDown={(event) => onKeyDown(event, mark.target)}
              >
                <title>{`${mark.label} at age ${mark.age}`}</title>
                <circle cx={mark.x} cy={AXIS_Y} r={12} fill="transparent" />
                {mark.showLabel && (
                  <line
                    x1={mark.x}
                    x2={mark.x}
                    y1={AXIS_Y + (top ? -5 : 5)}
                    y2={stemEnd}
                    className="pmw-timeline-stem"
                  />
                )}
                {mark.showLabel && (
                  <text x={mark.labelX} y={y} textAnchor={mark.anchor} className="pmw-timeline-label">
                    {mark.label}
                  </text>
                )}
                <circle cx={mark.x} cy={AXIS_Y} r={5} className="pmw-timeline-pin" />
              </g>
            );
          })}
        </svg>
      </div>
      {marks.length > 0 && (
      <ol className="pmw-timeline-compact" aria-label="Life events by age">
        {marks.map((mark) => (
          <li key={mark.id}>
            <button
              type="button"
              className="pmw-timeline-compact-row"
              aria-label={`${mark.label}, age ${mark.age}`}
              onClick={() => select(mark.target)}
            >
              <span className="pmw-timeline-compact-age">{mark.age}</span>
              <span className={`pmw-timeline-dot pmw-timeline-dot-${mark.tone}`} aria-hidden="true" />
              <span className="pmw-timeline-compact-label">{mark.label}</span>
            </button>
          </li>
        ))}
      </ol>
      )}
    </>
  );
}

export interface LifeTimelineProps {
  plan: PlanData;
  onSelect?: (target: TimelineTarget) => void;
}

/** One interactive age ruler for every turning point in a plan. */
export function LifeTimeline({ plan, onSelect }: LifeTimelineProps) {
  const data = useMemo(() => buildLifeTimeline(plan), [plan]);
  const [stageRef, width] = useWidth(760);

  return (
    <figure className="pmw-timeline" aria-label="Life timeline">
      <div ref={stageRef} className="pmw-timeline-measure">
        {data.marks.length === 0 && data.spans.length === 0
          ? <p className="pmw-small">No turning points yet.</p>
          : <LifeTimelinePlot data={data} width={width} onSelect={onSelect} />}
      </div>
    </figure>
  );
}
