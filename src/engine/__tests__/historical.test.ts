import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../defaults";
import { HISTORICAL_RETURNS, MARKET_YEARS, historicalStarts, runHistoricalSimulation } from "../historical";

// The example plan starts in the current year, and these cases were written for 2026.
beforeAll(() => { vi.setSystemTime(new Date(2026, 5, 15)); });
afterAll(() => { vi.useRealTimers(); });

function planFrom(currentAge: number, maxAge: number) {
  const plan = getDefaultPlan();
  Object.assign(plan.settings, { currentYear: 2026, currentAge, maxAge });
  return plan;
}

describe("market history", () => {
  it("covers every year from 1928 to 2025", () => {
    expect(HISTORICAL_RETURNS.map((item) => item.year)).toEqual(Array.from({ length: 98 }, (_, i) => 1928 + i));
  });

  it("goes back to 1900 with the same figures from 1928 on", () => {
    expect(MARKET_YEARS.map((item) => item.year)).toEqual(Array.from({ length: 126 }, (_, i) => 1900 + i));
    expect(MARKET_YEARS.slice(28)).toEqual(HISTORICAL_RETURNS);
    const year = (value: number) => MARKET_YEARS.find((item) => item.year === value);
    expect(year(1907)?.stocks).toBeCloseTo(-0.2951, 6);
    expect(year(1921)?.bonds).toBeCloseTo(0.1073, 6);
    expect(year(1917)?.inflation).toBeCloseTo(0.1784, 6);
  });

  it("holds bond returns and not bond yields", () => {
    const year = (value: number) => HISTORICAL_RETURNS.find((item) => item.year === value);
    expect(year(2022)?.bonds).toBeCloseTo(-0.1783, 6);
    expect(year(1982)?.bonds).toBeCloseTo(0.3281, 6);
    expect(year(2008)?.stocks).toBeCloseTo(-0.3655, 6);
    expect(year(1974)?.inflation).toBeCloseTo(0.11, 2);
  });
});

describe("runHistoricalSimulation", () => {
  it("only starts in years with enough history for the whole plan", () => {
    const starts = historicalStarts(planFrom(46, 95));
    expect(starts).toHaveLength(49);
    expect(starts[0]).toBe(1928);
    expect(starts.at(-1)).toBe(1976);
    expect(historicalStarts(planFrom(1, 110))).toEqual([]);
    expect(historicalStarts(planFrom(65, 60))).toEqual([]);
  });

  it("returns ordered percentiles and one outcome for each start", () => {
    const plan = planFrom(30, 40);
    const before = JSON.stringify(plan);
    const { years, runs } = runHistoricalSimulation(plan);

    expect(JSON.stringify(plan)).toBe(before);
    expect(years.map((item) => [item.age, item.year])).toEqual(Array.from({ length: 11 }, (_, i) => [30 + i, 2026 + i]));
    expect(runs).toHaveLength(88);
    expect(runs[0]).toMatchObject({ startYear: 1928, failedAge: null });
    for (const item of years) {
      const bands = [item.p10, item.p25, item.p50, item.p75, item.p90];
      expect(bands).toEqual([...bands].sort((a, b) => a - b));
    }
  });

  it("replays returns after real inflation on top of the plan's own inflation", () => {
    const plan = planFrom(40, 40);
    Object.assign(plan, { income: [], expenses: [], cashFlowPriorities: [], accounts: [{ ...plan.accounts[1], startingBalance: 100000 }] });
    Object.assign(plan.settings, { stockAllocation: 0, bondAllocation: 1, inflationRate: 0.02, socialSecurityAmount: 0 });
    const run = runHistoricalSimulation(plan).runs.find((item) => item.startYear === 2022);
    // 2022: bonds lost 17.83% while prices rose from 271.0 to 292.7.
    expect(run?.endSavings).toBeCloseTo(100000 * ((1 - 0.1783) / (292.7 / 271)) * 1.02, 4);
  });

  it("handles an empty plan and plans with no years", () => {
    const plan = planFrom(30, 32);
    Object.assign(plan, { accounts: [], income: [], expenses: [], cashFlowPriorities: [] });
    const { years } = runHistoricalSimulation(plan);
    expect(years).toHaveLength(3);
    expect(years.every((item) => item.p90 === 0 && item.successRate === 100)).toBe(true);
    expect(runHistoricalSimulation(planFrom(65, 60)).years).toEqual([]);
    expect(runHistoricalSimulation(planFrom(40, 40)).years).toHaveLength(1);
  });

  it("records the age at which a run fails", () => {
    const plan = planFrom(35, 95);
    plan.expenses.forEach((expense) => { expense.amount *= 20; });
    const result = runHistoricalSimulation(plan);
    expect(result.years.at(-1)?.successRate).toBe(0);
    expect(result.runs.every((run) => run.failedAge === 35)).toBe(true);
  });
});
