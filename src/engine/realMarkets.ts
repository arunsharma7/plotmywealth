import type { PlanData, PlanSettings } from "../types";
import { inPlanTerms, MARKET_YEARS, type HistoricalReturn } from "./marketHistory";
import { openingOf, OPENINGS } from "./openings";
import { collectRuns, type SimulationResult } from "./percentiles";
import { BOND_RETURN, expectedSavings, simulatePlan, type MarketYear } from "./projection";
import { seededRandom } from "./random";

export const DEFAULT_RUNS = 1000;
const SEED = 2027;

/** How many real years in a row a future follows on average, before it jumps to another time. */
export const STRETCH_YEARS = 10;

/** Growth a year that ends in the same place as these returns, one after the other. */
function compounded(returns: readonly number[]): number {
  return Math.exp(returns.reduce((sum, value) => sum + Math.log(1 + value), 0) / returns.length) - 1;
}

/**
 * Real years with their own inflation taken out and the plan's put in, moved so that stocks and bonds compound
 * at what the plan expects. History gives the ups and downs, and how the years follow each other. The plan
 * gives the average, so no average of the past is built in.
 */
export function marketsForPlan(settings: PlanSettings, history: readonly HistoricalReturn[] = MARKET_YEARS): MarketYear[] {
  const years = history.map((item) => inPlanTerms(item, settings.inflationRate));
  const toStocks = (1 + (settings.expectedReturn ?? 0.07)) / (1 + compounded(years.map((year) => year.stocks)));
  const toBonds = (1 + BOND_RETURN) / (1 + compounded(years.map((year) => year.bonds)));
  return years.map(({ stocks, bonds }) => ({ stocks: (1 + stocks) * toStocks - 1, bonds: (1 + bonds) * toBonds - 1 }));
}

/** Usual distance from the average in a year, for stocks and for bonds. */
export function swingOf(markets: readonly MarketYear[]): MarketYear {
  const swing = (values: readonly number[]): number => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  };
  return { stocks: swing(markets.map((year) => year.stocks)), bonds: swing(markets.map((year) => year.bonds)) };
}

/**
 * Places in the list of years that one future runs through: a random start, then year after year as they came,
 * with a jump to another random year every ten years on average. After the last year comes the first.
 * This is the stationary bootstrap of Politis and Romano (1994).
 */
export function drawStretches(length: number, available: number, random: () => number): number[] {
  const picks: number[] = [];
  let at = 0;
  for (let index = 0; index < length; index++) {
    // Both numbers are drawn every time, so each year of each future uses the same part of the random source.
    const jump = random() < 1 / STRETCH_YEARS;
    const target = Math.floor(random() * available);
    at = index === 0 || jump ? target : (at + 1) % available;
    picks.push(at);
  }
  return picks;
}

/** Futures for the plan itself. Other versions of it meet the first `DEFAULT_RUNS` of them. */
export const FULL_RUNS = 5000;

/** A fixed number of years for each future, so a longer plan doesn't shift the next future's draws. */
const drawYearsFor = (settings: PlanSettings): number => Math.max(80, settings.maxAge - settings.currentAge + 1);

/** Places in `MARKET_YEARS` that one of the futures runs through, a place for each year of the plan. */
export function picksOf(settings: PlanSettings, future: number): number[] {
  const random = seededRandom(SEED);
  const length = drawYearsFor(settings);
  for (let index = 0; index < future * length * 2; index++) random();
  return drawStretches(length, MARKET_YEARS.length, random).slice(0, Math.max(0, settings.maxAge - settings.currentAge + 1));
}

/**
 * Many futures made of real years, some at a time, so that a first answer can be shown early. Stocks, bonds and
 * inflation of a year stay together, and so do crashes and what followed them. The random source is seeded, so
 * every version of a plan meets the same futures.
 */
export function startRealMarkets(plan: PlanData, random: () => number = seededRandom(SEED)) {
  const { settings } = plan;
  const markets = marketsForPlan(settings);
  const savings = expectedSavings(plan);
  const toRetirement = Math.max(0, (settings.retirementAge ?? 65) - settings.currentAge);
  const drawYears = drawYearsFor(settings);
  const collected = collectRuns(settings);

  return {
    add(runs: number): void {
      for (let run = 0; run < runs; run++) {
        const picks = drawStretches(drawYears, markets.length, random);
        collected.add(
          simulatePlan(plan, (yearIndex) => markets[picks[yearIndex]], savings),
          { opening: openingOf(picks.slice(toRetirement).map((pick) => MARKET_YEARS[pick])) },
        );
      }
    },
    result(): SimulationResult {
      const all = collected.result();
      if (all.years.length === 0) return all;
      return {
        ...all,
        openings: OPENINGS.flatMap((id) => {
          const count = all.runs.filter((run) => run.opening === id).length;
          return count === 0 ? [] : [{ id, count, years: collected.bandsWhere((run) => run.opening === id) }];
        }),
        ...(all.runs.length > DEFAULT_RUNS ? { firstSuccess: collected.successOfFirst(DEFAULT_RUNS) } : {}),
      };
    },
  };
}

export function runRealMarketSimulation(
  plan: PlanData,
  numRuns: number = DEFAULT_RUNS,
  random: () => number = seededRandom(SEED),
): SimulationResult {
  const futures = startRealMarkets(plan, random);
  futures.add(Math.max(0, Math.floor(numRuns)));
  return futures.result();
}
