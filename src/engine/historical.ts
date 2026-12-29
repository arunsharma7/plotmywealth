import type { PlanData } from "../types";
import { HISTORICAL_RETURNS, inPlanTerms, MARKET_YEARS, type HistoricalReturn } from "./marketHistory";
import { summarizeRuns, type SimulationResult } from "./percentiles";
import { expectedSavings, simulatePlan } from "./projection";

export { HISTORICAL_RETURNS, HISTORY_SOURCES, EARLY_SOURCE, MARKET_YEARS, BAD_START, type HistoricalReturn } from "./marketHistory";

/** Starting years whose real history covers the whole plan. */
export function historicalStarts(plan: PlanData, history: readonly HistoricalReturn[] = HISTORICAL_RETURNS): number[] {
  const length = plan.settings.maxAge - plan.settings.currentAge + 1;
  if (length < 1) return [];
  return history.slice(0, Math.max(0, history.length - length + 1)).map((item) => item.year);
}

/**
 * Replays the plan from every past year that has enough history after it. Each year's return is
 * taken after that year's real inflation and put back on top of the plan's own inflation, so the
 * 1970s hurt a plan as much as they did, while all amounts stay comparable.
 */
export function runHistoricalSimulation(plan: PlanData, history: readonly HistoricalReturn[] = HISTORICAL_RETURNS): SimulationResult {
  const starts = historicalStarts(plan, history);
  const markets = history.map((item) => inPlanTerms(item, plan.settings.inflationRate));
  const savings = expectedSavings(plan);
  return summarizeRuns(
    starts.map((_, start) => simulatePlan(plan, (yearIndex) => markets[start + yearIndex], savings)),
    starts,
  );
}

/** What a mix of stocks and bonds grew by a year after inflation, over some years of history. */
export function realReturnOver(from: number, years: number, stockShare: number): number | null {
  const span = MARKET_YEARS.filter((item) => item.year >= from && item.year < from + years);
  if (span.length < years || years < 1) return null;
  const growth = span.reduce((product, item) =>
    product * ((1 + stockShare * item.stocks + (1 - stockShare) * item.bonds) / (1 + item.inflation)), 1);
  return Math.pow(growth, 1 / years) - 1;
}
