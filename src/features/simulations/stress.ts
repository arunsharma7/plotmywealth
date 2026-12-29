import { realReturnOver, successOf, type Factor, type OpeningId, type RunOutcome, type SimulationResult } from "../../engine";
import { outOf100 } from "../home/phrases";

export interface Hundred {
  lasting: number;
  late: number;
  early: number;
  /** Money that runs out before this age counts as early. */
  splitAge: number;
}

/** A thousand scenarios as a hundred squares. The lasting ones match the headline exactly. */
export function hundredOf(result: SimulationResult, maxAge: number, fromAge: number): Hundred {
  const splitAge = Math.max(fromAge + 1, maxAge - 15);
  const lasting = outOf100(successOf(result) ?? 0);
  const failed = 100 - lasting;
  const earlyRuns = result.runs.filter((run) => run.failedAge !== null && run.failedAge < splitAge).length;
  const early = Math.min(failed, Math.round((earlyRuns / Math.max(1, result.runs.length)) * 100));
  return { lasting, late: failed - early, early, splitAge };
}

/**
 * Which run each of the hundred squares stands for, in the order they are drawn. The runs of one color are
 * lined up from the best to the worst and spread evenly over its squares, so the squares show the whole range.
 */
export function squareRuns(result: SimulationResult, opening: OpeningId | null, split: Hundred): number[] {
  const own = result.runs.flatMap((run, index) => (opening === null || run.opening === opening ? [{ ...run, index }] : []));
  const lasting = own.filter((run) => run.failedAge === null).sort((a, b) => b.endSavings - a.endSavings);
  const failed = own.filter((run) => run.failedAge !== null).sort((a, b) => (b.failedAge ?? 0) - (a.failedAge ?? 0));
  const late = failed.filter((run) => (run.failedAge ?? 0) >= split.splitAge);
  const early = failed.filter((run) => (run.failedAge ?? 0) < split.splitAge);
  const spread = (runs: typeof own, count: number): number[] =>
    Array.from({ length: runs.length > 0 ? count : 0 }, (_, square) => runs[Math.floor(((square + 0.5) / count) * runs.length)].index);
  // Rounding can leave a square for a color that has no run of its own.
  return [
    ...spread(lasting.length > 0 ? lasting : failed, split.lasting),
    ...spread(late.length > 0 ? late : failed, split.late),
    ...spread(early.length > 0 ? early : failed, split.early),
  ];
}

export interface OpeningRow {
  id: OpeningId;
  /** Out of 100 scenarios. The shares add up to 100. */
  share: number;
  /** Scenarios that last, out of 100 that begin this way. */
  lasts: number;
}

export function openingRows(result: SimulationResult): OpeningRow[] {
  const openings = result.openings ?? [];
  const total = openings.reduce((sum, item) => sum + item.count, 0);
  const exact = openings.map((item) => (item.count / Math.max(1, total)) * 100);
  const shares = exact.map(Math.floor);
  // What rounding down leaves over goes to the largest remainders.
  const order = exact.map((_, index) => index).sort((a, b) => (exact[b] - shares[b]) - (exact[a] - shares[a]));
  const left = 100 - shares.reduce((sum, value) => sum + value, 0);
  order.slice(0, left).forEach((index) => { shares[index] += 1; });
  return openings.map((item, index) => ({ id: item.id, share: shares[index], lasts: outOf100(item.years.at(-1)?.successRate ?? 0) }));
}

/** The scenarios that begin one way, as a result of their own. */
export function onlyOpening(result: SimulationResult, id: OpeningId | null): SimulationResult {
  const own = result.openings?.find((item) => item.id === id);
  return own ? { years: own.years, runs: result.runs.filter((run) => run.opening === id) } : result;
}

/** The start that hurts this plan most, when it stands out from the answer for all scenarios. */
export function weakestOpening(rows: readonly OpeningRow[], score: number): OpeningId | null {
  const [weakest] = [...rows].sort((a, b) => a.lasts - b.lasts);
  return weakest && score - weakest.lasts > 5 ? weakest.id : null;
}

export interface HardStart {
  year: number;
  failedAge: number | null;
  /** Stocks a year after inflation, in the ten years that followed retirement. */
  afterRetiring: number | null;
}

/** The starts that ran out, the earliest failures first, and the closest call that made it. */
export function hardestStarts(runs: readonly RunOutcome[], yearsToRetirement: number, limit = 5): HardStart[] {
  const describe = (run: RunOutcome): HardStart => ({
    year: run.startYear ?? 0,
    failedAge: run.failedAge,
    afterRetiring: realReturnOver((run.startYear ?? 0) + Math.max(0, yearsToRetirement), 10, 1),
  });
  const failed = runs.filter((run) => run.failedAge !== null).sort((a, b) => (a.failedAge ?? 0) - (b.failedAge ?? 0));
  const closest = runs.filter((run) => run.failedAge === null).sort((a, b) => a.endSavings - b.endSavings)[0];
  return [...failed.slice(0, limit), ...(closest ? [closest] : [])].map(describe);
}

export interface RankedFactor extends Factor {
  low: number;
  high: number;
  worseScore: number;
  betterScore: number | null;
}

/** Sets results next to their inputs, the widest swing first. `results` holds worse, then better, for each factor in turn. */
export function rankFactors(factors: readonly Factor[], results: readonly SimulationResult[], base: number): RankedFactor[] {
  let next = 0;
  const score = () => outOf100(successOf(results[next++]) ?? 0);
  return factors
    .map((factor) => {
      const worseScore = score();
      const betterScore = factor.better ? score() : null;
      const all = [base, worseScore, ...(betterScore === null ? [] : [betterScore])];
      return { ...factor, worseScore, betterScore, low: Math.min(...all), high: Math.max(...all) };
    })
    .sort((a, b) => (b.high - b.low) - (a.high - a.low));
}

/** A gap this small can come from the set of scenarios alone. */
export const TIE = 3;
