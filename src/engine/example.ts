import type { PlanData } from "../types";
import { getDefaultPlan, isUntouchedExample } from "./defaults";
import savedYears from "./exampleYears.json";
import savedRealYears from "./exampleYearsReal.json";
import type { SimulationResult } from "./percentiles";

/** By the example's first year, then one row for each age: p10, p25, p50, p75, p90 and the success rate. */
const SAVED: Record<string, number[][] | undefined> = savedYears;
/** The same for futures made of real markets. */
const SAVED_REAL: Record<string, number[][] | undefined> = savedRealYears;

/**
 * The 1,000 futures of the example, worked out ahead of time, so that a visitor doesn't wait for a chart.
 * In today's dollars, and only the yearly figures: `runs` is empty. Null for any other plan, and for first
 * years that aren't in the file. A test holds the file to what the engine says, and
 * `npx vitest run src/engine/__tests__/example.test.ts -u` writes it again.
 */
export function savedExampleResult(plan: PlanData = getDefaultPlan(), realMarkets = false): SimulationResult | null {
  const { currentYear, currentAge } = plan.settings;
  const rows = (realMarkets ? SAVED_REAL : SAVED)[currentYear];
  if (!rows || !isUntouchedExample(plan)) return null;
  return {
    years: rows.map(([p10, p25, p50, p75, p90, successRate], index) => (
      { age: currentAge + index, year: currentYear + index, p10, p25, p50, p75, p90, successRate }
    )),
    runs: [],
  };
}
