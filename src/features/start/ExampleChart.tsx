import { useMemo } from "react";
import { REAL_MARKETS } from "../../edition";
import { getDefaultPlan, savedExampleResult, type SimulationYear } from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import { formatCompactCurrency } from "../../ui/charts";
import { FUTURES } from "../markets";

/** Turns yearly values into a path in a box of 100 by 100, which the page stretches to fit. */
function trace(years: readonly SimulationYear[], value: (year: SimulationYear) => number, top: number): [x: number, y: number][] {
  return years.map((year, index) => [(index / (years.length - 1)) * 100, 100 - (value(year) / top) * 100]);
}

const path = (points: readonly [number, number][]) => points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L");

/** What an answer looks like, in a glance: Home's chart for the example plan, without its scales and controls. */
export function ExampleChart() {
  const plan = useMemo(() => getDefaultPlan(), []);
  const saved = useMemo(() => savedExampleResult(plan, REAL_MARKETS), [plan]);
  const { results } = useSimulations(useMemo(() => (saved ? [] : [plan]), [saved, plan]));
  const years = (saved ?? results[0])?.years ?? [];
  const { currentAge, maxAge } = plan.settings;
  const retirementAge = plan.settings.retirementAge ?? 65;
  const stop = years.find((year) => year.age === retirementAge);
  const top = Math.max(1, ...years.map((year) => year.p90)) * 1.04;
  const stopX = ((retirementAge - currentAge) / (maxAge - currentAge)) * 100;
  const middle = trace(years, (year) => year.p50, top);

  return (
    <figure className="pmw-example">
      <div className="pmw-example-plot">
        {stop && (
          <>
            <svg
              viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
              aria-label={`Example: savings grow to about ${formatCompactCurrency(stop.p50)} at ${retirementAge}, and are still there at ${maxAge} in the middle future`}
            >
              <path
                d={`M${path(trace(years, (year) => year.p90, top))}L${path(trace(years, (year) => year.p10, top).reverse())}Z`}
                fill="var(--band-outer)"
              />
              <path d={`M${path(middle)}`} fill="none" stroke="var(--series-forest)" strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="pmw-example-stop" style={{ left: `${stopX}%` }} />
            <span className="pmw-example-dot" style={{ left: `${stopX}%`, top: `${100 - (stop.p50 / top) * 100}%` }}>
              <b>{formatCompactCurrency(stop.p50)}</b>
            </span>
          </>
        )}
      </div>
      <div className="pmw-example-ages">
        <span><b>Today</b>{currentAge}</span>
        <span style={{ left: `${stopX}%` }}><b>Stops work</b>{retirementAge}</span>
        <span><b>Later life</b>{maxAge}</span>
      </div>
      <figcaption>An example. The line is savings in the middle of {FUTURES} futures, and the shading holds 8 in 10 of them.</figcaption>
    </figure>
  );
}
