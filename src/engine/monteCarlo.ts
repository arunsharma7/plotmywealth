import type { PlanData } from "../types";
import { BOND_RETURN, expectedSavings, simulatePlan } from "./projection";
import { summarizeRuns, type SimulationResult } from "./percentiles";
import { randomNormal, seededRandom } from "./random";

export const STOCK_SWING = 0.15;
export const BOND_SWING = 0.05;
export const DEFAULT_RUNS = 1000;
export const SEED = 2027;

/**
 * Many futures with random yearly returns. The default random source is seeded, so every version
 * of a plan meets the same markets and a change in the result comes from the plan alone.
 */
export function runMonteCarloSimulation(
  plan: PlanData,
  numRuns: number = DEFAULT_RUNS,
  random: () => number = seededRandom(SEED),
): SimulationResult {
  const runs = Math.max(0, Math.floor(numRuns));
  const expected = plan.settings.expectedReturn ?? 0.07;
  // Markets are drawn for a fixed number of years, so a longer plan doesn't shift the next run's draws.
  const savings = expectedSavings(plan);
  const drawYears = Math.max(80, plan.settings.maxAge - plan.settings.currentAge + 1);
  return summarizeRuns(
    Array.from({ length: runs }, () => {
      const market = Array.from({ length: drawYears }, () => ({
        stocks: Math.max(-0.95, randomNormal(expected, STOCK_SWING, random)),
        bonds: Math.max(-0.95, randomNormal(BOND_RETURN, BOND_SWING, random)),
      }));
      return simulatePlan(plan, (yearIndex) => market[yearIndex], savings);
    }),
    undefined,
    plan.settings,
  );
}
