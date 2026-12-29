import type { HistoricalReturn } from "./marketHistory";

/**
 * How the first ten years of retirement went. Every future gets exactly one, so the four add up to the answer
 * for the whole plan. The cut-offs are judgment calls, and this file is the only place that holds them.
 */
export type OpeningId = "bull" | "ordinary" | "slump" | "inflation";

/** The order in which the app shows them, the kindest first. */
export const OPENINGS: readonly OpeningId[] = ["bull", "ordinary", "slump", "inflation"];

export const OPENING_YEARS = 10;

export const OPENING_RULES = {
  /** Average inflation a year over the ten years. */
  highInflation: 0.05,
  /** How far stocks fall after inflation, within the first `crashYears`. */
  crash: 0.25,
  crashYears: 3,
  /** Growth a year after inflation, of 60% stocks and 40% bonds. */
  slump: 0.02,
  bull: 0.08,
} as const;

const afterInflation = (value: number, year: HistoricalReturn): number => (1 + value) / (1 + year.inflation);

/** The deepest fall from any earlier high, 0.3 for 30%. */
function deepestFall(growth: readonly number[]): number {
  let level = 1;
  let high = 1;
  let fall = 0;
  for (const step of growth) {
    level *= step;
    high = Math.max(high, level);
    fall = Math.max(fall, 1 - level / high);
  }
  return fall;
}

/**
 * Sorts by what really happened in these years, before returns are moved to the plan's average. The mix is
 * fixed, so the kind of start doesn't depend on what the plan holds. The first rule that fits wins.
 */
export function openingOf(years: readonly HistoricalReturn[]): OpeningId {
  const first = years.slice(0, OPENING_YEARS);
  if (first.length === 0) return "ordinary";
  const inflation = first.reduce((sum, year) => sum + year.inflation, 0) / first.length;
  if (inflation >= OPENING_RULES.highInflation) return "inflation";

  const mix = first.reduce((level, year) => level * afterInflation(0.6 * year.stocks + 0.4 * year.bonds, year), 1);
  const growth = Math.pow(mix, 1 / first.length) - 1;
  const fall = deepestFall(first.slice(0, OPENING_RULES.crashYears).map((year) => afterInflation(year.stocks, year)));
  if (fall >= OPENING_RULES.crash || growth <= OPENING_RULES.slump) return "slump";
  return growth >= OPENING_RULES.bull ? "bull" : "ordinary";
}
