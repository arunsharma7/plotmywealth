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
  /** Success rate of the first futures, the ones that other versions of the plan meet. Only when there are more than those. */
  firstSuccess?: number;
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

/**
 * Takes in one run after the other and keeps only what the bands and the outcomes need, so that thousands of
 * runs fit in the memory of a phone.
 */
export function collectRuns(settings?: PlanSettings) {
  const savings: Float64Array[] = [];
  const failedAt: number[] = [];
  const outcomes: RunOutcome[] = [];
  let frame: { age: number; year: number }[] = [];

  const bands = (which: readonly number[]): SimulationYear[] => (which.length === 0 ? [] : frame.map(({ age, year }, index) => {
    const values = Float64Array.from(which, (run) => savings[run][index]).sort();
    const percentile = (share: number): number => Math.round(values[Math.floor(which.length * share)]);
    const lasting = which.reduce((count, run) => count + (failedAt[run] < 0 || failedAt[run] > index ? 1 : 0), 0);
    return {
      age, year,
      p10: percentile(0.10), p25: percentile(0.25), p50: percentile(0.50), p75: percentile(0.75), p90: percentile(0.90),
      successRate: (lasting / which.length) * 100,
    };
  }));

  return {
    add(run: readonly YearlySnapshot[], extra: Partial<RunOutcome> = {}): void {
      if (run.length === 0) return;
      if (frame.length === 0) frame = run.map(({ age, year }) => ({ age, year }));
      const failed = run.findIndex((year) => year.shortfall > 0);
      savings.push(Float64Array.from(run, (year) => year.savings));
      failedAt.push(failed);
      outcomes.push({
        failedAge: failed < 0 ? null : run[failed].age,
        endSavings: run[run.length - 1].savings,
        ...(settings ? { leanestYear: leanestOf(run, settings) } : {}),
        ...extra,
      });
    },
    /** The share of the first `count` runs that last, in percent. */
    successOfFirst: (count: number): number => (failedAt.slice(0, count).filter((at) => at < 0).length / Math.min(count, failedAt.length)) * 100,
    result(): SimulationResult {
      if (outcomes.length === 0) return EMPTY_RESULT;
      return { years: bands(outcomes.map((_, index) => index)), runs: [...outcomes] };
    },
    /** The bands of only the runs that pass. */
    bandsWhere: (passes: (outcome: RunOutcome) => boolean): SimulationYear[] =>
      bands(outcomes.flatMap((outcome, index) => (passes(outcome) ? [index] : []))),
  };
}

/** Turns many runs of the same plan into yearly percentile bands and a success rate. */
export function summarizeRuns(runs: YearlySnapshot[][], startYears?: readonly number[], settings?: PlanSettings): SimulationResult {
  const collected = collectRuns(settings);
  runs.forEach((run, index) => collected.add(run, startYears ? { startYear: startYears[index] } : {}));
  return collected.result();
}

/**
 * Other versions of a plan meet only the first futures, to save time. This moves their success rate by what the
 * later futures changed for the plan itself. So a version without changes shows the plan's own answer, and the
 * gap between two versions stays the one between the same futures.
 */
export function inStepWith(result: SimulationResult, plan: SimulationResult | undefined): SimulationResult {
  const whole = plan && successOf(plan);
  if (whole === null || whole === undefined || plan?.firstSuccess === undefined) return result;
  const shift = whole - plan.firstSuccess;
  if (shift === 0) return result;
  const moved = (rate: number): number => Math.min(rate >= 100 ? 100 : 99.9, Math.max(rate <= 0 ? 0 : 0.1, rate + shift));
  return { ...result, years: result.years.map((year) => ({ ...year, successRate: moved(year.successRate) })) };
}
