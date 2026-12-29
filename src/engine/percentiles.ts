import type { PlanSettings, YearlySnapshot } from "../types";
import { todayFactor } from "./display";
import type { OpeningId } from "./openings";

export interface SimulationYear {
  age: number;
  year: number;
  /** Savings (accounts and cash, without a house) that this share of runs stays below. */
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  /** Share of runs, in percent, that have paid every bill from the start of the plan through this year. */
  successRate: number;
}

/** What became of one run. */
export interface RunOutcome {
  /** First age with a bill that nothing could pay, or null when the money lasted. */
  failedAge: number | null;
  /** Savings in the last year of the plan. */
  endSavings: number;
  /** Spending in the leanest year of retirement, without health premiums the plan adds, in today's dollars. */
  leanestYear?: number;
  /** First market year of a run through real history. */
  startYear?: number;
  /** How its first ten years of retirement went, in futures made of real years. */
  opening?: OpeningId;
}

/** The futures that share one kind of start into retirement. */
export interface OpeningResult {
  id: OpeningId;
  count: number;
  years: SimulationYear[];
}

export interface SimulationResult {
  years: SimulationYear[];
  runs: RunOutcome[];
  /** Only for futures made of real years. The counts add up to all runs. */
  openings?: OpeningResult[];
}

export const EMPTY_RESULT: SimulationResult = { years: [], runs: [] };

/** The answer that the app leads with: runs out of 100 in which the money lasts to the end. */
export function successOf(result: SimulationResult): number | null {
  return result.years.at(-1)?.successRate ?? null;
}

function leanestOf(run: readonly YearlySnapshot[], settings: PlanSettings): number {
  const from = settings.retirementAge ?? 65;
  let least = Infinity;
  for (const year of run) {
    if (year.age < from) continue;
    const { premium, credit, medicare } = year.health;
    least = Math.min(least, (year.expenses - premium - medicare + credit - year.shortfall) * todayFactor(settings, year.year));
  }
  return Number.isFinite(least) ? Math.max(0, least) : 0;
}

/** Turns many runs of the same plan into yearly percentile bands and a success rate. */
export function summarizeRuns(runs: YearlySnapshot[][], startYears?: readonly number[], settings?: PlanSettings): SimulationResult {
  const firstRun = runs[0];
  if (!firstRun || firstRun.length === 0) return EMPTY_RESULT;

  const failedAt = runs.map((run) => run.findIndex((year) => year.shortfall > 0));
  const years = firstRun.map(({ age, year }, index) => {
    const savings = Float64Array.from(runs, (run) => run[index].savings).sort();
    const percentile = (share: number): number => Math.round(savings[Math.floor(runs.length * share)]);
    const lasting = failedAt.reduce((count, at) => count + (at < 0 || at > index ? 1 : 0), 0);
    return {
      age, year,
      p10: percentile(0.10), p25: percentile(0.25), p50: percentile(0.50), p75: percentile(0.75), p90: percentile(0.90),
      successRate: (lasting / runs.length) * 100,
    };
  });

  return {
    years,
    runs: runs.map((run, index) => ({
      failedAge: failedAt[index] < 0 ? null : run[failedAt[index]].age,
      endSavings: run[run.length - 1].savings,
      ...(settings ? { leanestYear: leanestOf(run, settings) } : {}),
      ...(startYears ? { startYear: startYears[index] } : {}),
    })),
  };
}
