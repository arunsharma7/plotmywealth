import type { PlanData, YearlySnapshot } from "../types";
import { snapshotsToday } from "./display";
import { BAD_START, HISTORICAL_RETURNS, inPlanTerms, MARKET_YEARS } from "./marketHistory";
import { expectedSavings, simulatePlan } from "./projection";
import { marketsForPlan, picksOf } from "./realMarkets";

/** Real years in a row that a future runs through. */
export interface Stretch {
  fromYear: number;
  toYear: number;
  fromAge: number;
  toAge: number;
  /** Growth a year of the plan's own mix, after inflation, as the plan met it. */
  growth: number;
}

/** What one of the futures is made of, and how the plan goes through it. In today's dollars. */
export interface Future {
  stretches: Stretch[];
  years: YearlySnapshot[];
}

export function futureOf(plan: PlanData, future: number): Future {
  const { settings } = plan;
  const markets = marketsForPlan(settings);
  const picks = picksOf(settings, future);
  const badFrom = Math.max(settings.currentAge, settings.retirementAge ?? 65) - settings.currentAge;
  const met = picks.map((pick, index) => {
    const badYear = settings.badStart ? index - badFrom : -1;
    if (badYear < 0 || badYear >= BAD_START.years) return { year: MARKET_YEARS[pick].year, market: markets[pick] };
    // The plan is set to retire into these years, whatever the future holds.
    const item = HISTORICAL_RETURNS.find((entry) => entry.year === BAD_START.from + badYear)!;
    return { year: item.year, market: inPlanTerms(item, settings.inflationRate) };
  });

  const groups: { year: number; index: number; growth: number }[][] = [];
  met.forEach(({ year, market }, index) => {
    const growth = (1 + market.stocks * settings.stockAllocation + market.bonds * settings.bondAllocation) / (1 + settings.inflationRate);
    const last = groups.at(-1);
    if (last && last[last.length - 1].year === year - 1) last.push({ year, index, growth });
    else groups.push([{ year, index, growth }]);
  });
  return {
    stretches: groups.map((group) => ({
      fromYear: group[0].year,
      toYear: group[group.length - 1].year,
      fromAge: settings.currentAge + group[0].index,
      toAge: settings.currentAge + group[group.length - 1].index,
      growth: Math.pow(group.reduce((level, item) => level * item.growth, 1), 1 / group.length) - 1,
    })),
    years: snapshotsToday(simulatePlan(plan, (index) => met[index].market, expectedSavings(plan)), settings),
  };
}
