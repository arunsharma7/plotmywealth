import { useMemo } from "react";
import { futureOf, type RunOutcome, type SimulationYear } from "../../engine";
import type { PlanData } from "../../types";
import { formatCompactCurrency, formatPercent, TimeChart } from "../../ui/charts";
import { Button, Lines } from "../../ui/components";
import { OPENING_WORDS } from "../markets";

const span = (from: number, to: number): string => (from === to ? `${from}` : `${from} to ${to}`);

/** One scenario from the inside: the real years it runs through, and what they do to the savings. */
export function FutureCard({ plan, run, outcome, middle, onStep, onClose }: {
  plan: PlanData;
  /** Its place in the simulation, from 0. */
  run: number;
  outcome: RunOutcome;
  /** The bands it is compared with. */
  middle: readonly SimulationYear[];
  onStep: (step: 1 | -1) => void;
  onClose: () => void;
}) {
  const { stretches, years } = useMemo(() => futureOf(plan, run), [plan, run]);
  const { maxAge, badStart } = plan.settings;
  return (
    <section className="pmw-future" aria-label="Inside one scenario">
      <div className="pmw-future-head" role="status">
        <h2 className="pmw-h2">
          {outcome.failedAge === null
            ? `Here the money lasts, with ${formatCompactCurrency(outcome.endSavings)} left at ${maxAge}`
            : `Here the money runs out at ${outcome.failedAge}`}
        </h2>
        {outcome.opening && !badStart && <p className="pmw-small">Retirement begins with {OPENING_WORDS[outcome.opening].within}.</p>}
      </div>
      <TimeChart
        label={`Savings in this scenario by age to ${maxAge}`}
        points={years}
        lines={[
          { id: "this", label: "This scenario", color: "var(--series-forest)", values: years.map((year) => year.savings) },
          ...(middle.length === years.length
            ? [{ id: "middle", label: "Middle scenario", color: "var(--ink)", values: middle.map((year) => year.p50), dash: "5 5" }]
            : []),
        ]}
        height={220}
      />
      <Lines items={stretches.map((stretch) => ({
        id: `${stretch.fromAge}`,
        title: `Like ${span(stretch.fromYear, stretch.toYear)}`,
        meta: `When you are ${span(stretch.fromAge, stretch.toAge)}`,
        value: `${stretch.growth < 0 ? "−" : "+"}${formatPercent(Math.abs(stretch.growth))} a year`,
      }))} />
      <p className="pmw-small">
        Growth of your mix after inflation. The ups and downs are those of the real years, moved to your plan's averages, so the figures differ from what markets returned then.
      </p>
      <div className="pmw-actions">
        <Button onClick={() => onStep(-1)}>Better one</Button>
        <Button onClick={() => onStep(1)}>Worse one</Button>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
    </section>
  );
}
