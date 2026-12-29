import { describe, expect, it } from "vitest";
import type { PlanData } from "../../types";
import { getDefaultPlan } from "../defaults";
import { simulationToday } from "../display";
import { withLessSpending } from "../levers";
import { MARKET_YEARS, type HistoricalReturn } from "../marketHistory";
import { OPENINGS, openingOf } from "../openings";
import { futureOf } from "../future";
import { inStepWith, successOf } from "../percentiles";
import { drawStretches, marketsForPlan, runRealMarketSimulation, startRealMarkets, swingOf } from "../realMarkets";
import { seededRandom } from "../random";

const from = (year: number): HistoricalReturn[] => MARKET_YEARS.filter((item) => item.year >= year).slice(0, 10);
const steady = (stocks: number, bonds: number, inflation: number): HistoricalReturn[] =>
  Array.from({ length: 10 }, (_, index) => ({ year: index, stocks, bonds, inflation }));

/** Retires at 65 on one Roth account, so tax stays out of it. */
function retiree(stocks = 0.6, retirementAge = 65): PlanData {
  const plan = getDefaultPlan();
  Object.assign(plan.settings, {
    currentYear: 2026, currentAge: 65, retirementAge, maxAge: 95, stockAllocation: stocks, bondAllocation: 1 - stocks, socialSecurityAmount: 0,
  });
  const roth = plan.accounts.find((account) => account.isRoth)!;
  return {
    ...plan, income: [], cashFlowPriorities: [],
    accounts: [{ ...roth, startingBalance: 1_000_000, costBasis: 1_000_000 }],
    expenses: [{ ...plan.expenses[0], amount: 36_000, startYear: 2026 }],
  };
}

describe("markets for a plan", () => {
  it("compound at the plan's own averages and keep history's ups and downs", () => {
    const { settings } = getDefaultPlan();
    for (const expectedReturn of [0.05, 0.07]) {
      const markets = marketsForPlan({ ...settings, expectedReturn });
      const growth = (kind: "stocks" | "bonds") => Math.pow(markets.reduce((level, year) => level * (1 + year[kind]), 1), 1 / markets.length) - 1;
      expect(growth("stocks")).toBeCloseTo(expectedReturn, 10);
      expect(growth("bonds")).toBeCloseTo(0.04, 10);
    }
    const swing = swingOf(marketsForPlan(settings));
    expect(swing.stocks).toBeGreaterThan(0.17);
    expect(swing.stocks).toBeLessThan(0.22);
    expect(swing.bonds).toBeGreaterThan(0.06);
  });
});

describe("stretches of real years", () => {
  it("follow history, and jump about once in ten years", () => {
    const picks = drawStretches(50_000, 126, seededRandom(3));
    const jumps = picks.slice(1).filter((pick, index) => pick !== (picks[index] + 1) % 126).length;
    expect(jumps / picks.length).toBeGreaterThan(0.09);
    expect(jumps / picks.length).toBeLessThan(0.11);
    expect(Math.min(...picks)).toBe(0);
    expect(Math.max(...picks)).toBe(125);
  });

  it("are the same for a shorter and a longer future", () => {
    expect(drawStretches(80, 126, seededRandom(1)).slice(0, 30)).toEqual(drawStretches(30, 126, seededRandom(1)));
  });
});

describe("the four ways retirement can begin", () => {
  it("are read from real years", () => {
    expect(openingOf(from(1973))).toBe("inflation");
    expect(openingOf(from(1929))).toBe("slump");
    expect(openingOf(from(2000))).toBe("slump");
    expect(openingOf(from(1965))).toBe("slump");
    expect(openingOf(from(1982))).toBe("bull");
    expect(openingOf([])).toBe("ordinary");
  });

  it("use the first rule that fits, from the harshest down", () => {
    expect(openingOf(steady(0.3, 0.3, 0.0501))).toBe("inflation");
    expect(openingOf(steady(0.0199, 0.0199, 0))).toBe("slump");
    expect(openingOf(steady(0.05, 0.05, 0))).toBe("ordinary");
    expect(openingOf(steady(0.0801, 0.0801, 0))).toBe("bull");
    const crash = steady(0.2, 0.05, 0);
    crash[2] = { ...crash[2], stocks: -0.26 };
    expect(openingOf(crash)).toBe("slump");
    // The same fall in the fourth year is no longer an early one.
    expect(openingOf([...crash.slice(3), ...crash.slice(0, 3)])).not.toBe("slump");
  });
});

describe("runRealMarketSimulation", () => {
  const plan = retiree();
  const result = runRealMarketSimulation(plan, 1000);

  it("sorts every future into one start, and they add up to the answer", () => {
    const openings = result.openings!;
    expect(openings.map((item) => item.id)).toEqual(OPENINGS);
    expect(openings.reduce((sum, item) => sum + item.count, 0)).toBe(1000);
    const lasting = openings.reduce((sum, item) => sum + item.count * item.years.at(-1)!.successRate, 0) / 1000;
    expect(lasting).toBeCloseTo(result.years.at(-1)!.successRate, 8);
    for (const item of openings) expect(result.runs.filter((run) => run.opening === item.id)).toHaveLength(item.count);
  });

  it("finds a long bull kinder than an ordinary start, and the other two harsher", () => {
    const [bull, ordinary, slump, inflation] = result.openings!.map((item) => item.years.at(-1)!.successRate);
    expect(bull).toBeGreaterThan(ordinary);
    expect(ordinary).toBeGreaterThan(slump);
    expect(ordinary).toBeGreaterThan(inflation);
  });

  it("gives the same shares whatever the plan holds", () => {
    const shares = (item: PlanData) => runRealMarketSimulation(item, 300).openings!.map((opening) => opening.count);
    expect(shares(retiree(0.2))).toEqual(shares(retiree(0.9)));
  });

  it("gives every version of a plan the same futures, and never changes the plan", () => {
    const before = JSON.stringify(plan);
    const base = runRealMarketSimulation(plan, 200).runs;
    const less = runRealMarketSimulation(withLessSpending(plan, 5000), 200).runs;
    base.forEach((run, index) => {
      expect(less[index].opening).toBe(run.opening);
      if (run.failedAge === null) expect(less[index].failedAge).toBeNull();
    });
    expect(JSON.stringify(plan)).toBe(before);
  });

  it("turns the parts into today's dollars like the whole", () => {
    const today = simulationToday(result, plan.settings);
    const factor = Math.pow(1.03, -30);
    expect(today.openings![0].years.at(-1)!.p50).toBeCloseTo(result.openings![0].years.at(-1)!.p50 * factor, 4);
    expect(today.openings![0].years.at(-1)!.successRate).toBe(result.openings![0].years.at(-1)!.successRate);
  });

  it("handles no runs and plans without years", () => {
    expect(runRealMarketSimulation(plan, 0).years).toEqual([]);
    expect(runRealMarketSimulation({ ...plan, settings: { ...plan.settings, maxAge: 60 } }, 10).years).toEqual([]);
  });
});

describe("more futures for the plan than for its versions", () => {
  const plan = retiree();
  const first = runRealMarketSimulation(plan, 1000);
  const futures = startRealMarkets(plan);
  futures.add(1000);
  const early = futures.result();
  futures.add(500);
  const whole = futures.result();

  it("begin with the same ones", () => {
    expect(early).toEqual(first);
    expect(whole.runs).toHaveLength(1500);
    expect(whole.runs.slice(0, 1000)).toEqual(first.runs);
    expect("firstSuccess" in early).toBe(false);
    expect(whole.firstSuccess).toBe(successOf(first));
  });

  it("keep a version without changes at the plan's own answer", () => {
    expect(successOf(inStepWith(first, whole))).toBeCloseTo(successOf(whole)!, 8);
    expect(inStepWith(first, first)).toBe(first);
    expect(inStepWith(first, undefined)).toBe(first);
  });

  it("can be opened one by one, and come out the same", () => {
    for (const index of [0, 7, 1234]) {
      const { years, stretches } = futureOf(plan, index);
      const outcome = whole.runs[index];
      expect(years.find((year) => year.shortfall > 0)?.age ?? null).toBe(outcome.failedAge);
      expect(years.at(-1)!.savings).toBeCloseTo(outcome.endSavings * Math.pow(1.03, -30), 2);
      expect(stretches[0].fromAge).toBe(65);
      expect(stretches.at(-1)!.toAge).toBe(95);
      stretches.forEach((item, at) => {
        expect(item.toYear - item.fromYear).toBe(item.toAge - item.fromAge);
        if (at > 0) expect(item.fromAge).toBe(stretches[at - 1].toAge + 1);
      });
    }
  });

  it("show the years of a bad start when the plan is set to retire into one", () => {
    const [start] = futureOf({ ...plan, settings: { ...plan.settings, badStart: true } }, 3).stretches;
    expect(start).toMatchObject({ fromYear: 1965, fromAge: 65 });
    expect(start.toYear).toBeGreaterThanOrEqual(1974);
  });
});
