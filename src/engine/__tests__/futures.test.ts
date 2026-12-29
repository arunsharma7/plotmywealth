import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../defaults";
import { withLessSpending, withRetirementAge } from "../levers";
import { runRealMarketSimulation } from "../realMarkets";
import { seededRandom } from "../random";

describe("runRealMarketSimulation", () => {
  it("produces ordered percentile bands for every projected year", () => {
    const plan = getDefaultPlan();
    plan.settings.currentYear = 2026;
    plan.settings.currentAge = 30;
    plan.settings.maxAge = 40;
    const before = JSON.stringify(plan);

    const results = runRealMarketSimulation(plan, 150).years;

    expect(results).toHaveLength(11);
    expect(JSON.stringify(plan)).toBe(before);

    results.forEach((snapshot, index) => {
      expect(snapshot.age).toBe(30 + index);
      expect(snapshot.year).toBe(2026 + index);
      expect(snapshot.p10).toBeLessThanOrEqual(snapshot.p25);
      expect(snapshot.p25).toBeLessThanOrEqual(snapshot.p50);
      expect(snapshot.p50).toBeLessThanOrEqual(snapshot.p75);
      expect(snapshot.p75).toBeLessThanOrEqual(snapshot.p90);
      expect(snapshot.successRate).toBeGreaterThanOrEqual(0);
      expect(snapshot.successRate).toBeLessThanOrEqual(100);
      for (const value of [snapshot.p10, snapshot.p25, snapshot.p50, snapshot.p75, snapshot.p90, snapshot.successRate]) {
        expect(Number.isFinite(value)).toBe(true);
      }
    });
  });

  it("fails when spending can't be met and never recovers a failed run", () => {
    const plan = getDefaultPlan();
    plan.expenses.forEach((expense) => { expense.amount *= 20; });
    expect(runRealMarketSimulation(plan, 50).years.at(-1)?.successRate).toBe(0);

    const tight = getDefaultPlan();
    tight.expenses.forEach((expense) => { expense.amount *= 1.2; });
    const rates = runRealMarketSimulation(tight, 200, seededRandom(1)).years.map((year) => year.successRate);
    rates.slice(1).forEach((rate, index) => expect(rate).toBeLessThanOrEqual(rates[index]));
    expect(rates[0]).toBe(100);
    expect(rates.at(-1)).toBeGreaterThan(50);
    expect(rates.at(-1)).toBeLessThan(97);
  });

  it("does not mutate liability payoff state across trials", () => {
    const plan = getDefaultPlan();
    plan.settings.currentYear = 2026;
    plan.settings.currentAge = 30;
    plan.settings.maxAge = 35;
    plan.liabilities = [{
      id: "loan",
      name: "Loan",
      liabilityType: "studentLoan",
      currentBalance: 15000,
      interestRate: 0.06,
      monthlyPayment: 300,
      payoffYear: 2028,
      isPaidOff: false,
      interestIsTaxDeductible: true,
    }];
    const before = JSON.stringify(plan);

    runRealMarketSimulation(plan, 25);

    expect(plan.liabilities[0].isPaidOff).toBe(false);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it("gives every version of a plan the same markets, so the answer only moves with the plan", () => {
    const tight = getDefaultPlan();
    tight.expenses.forEach((expense) => { expense.amount *= 1.4; });
    const rate = (plan: typeof tight) => runRealMarketSimulation(plan, 200).years.at(-1)?.successRate ?? 0;
    expect(rate(tight)).toBe(rate(structuredClone(tight)));

    const base = runRealMarketSimulation(tight, 200).runs;
    const less = runRealMarketSimulation(withLessSpending(tight, 6000), 200).runs;
    base.forEach((run, i) => { if (run.failedAge === null) expect(less[i].failedAge).toBeNull(); });
    expect(rate(withRetirementAge(tight, 63))).toBeGreaterThan(rate(tight));
  }, 30_000);

  it("handles empty year ranges and non-positive run counts", () => {
    const plan = getDefaultPlan();
    plan.settings.currentAge = 40;
    plan.settings.maxAge = 39;
    expect(runRealMarketSimulation(plan, 10).years).toEqual([]);

    const validPlan = getDefaultPlan();
    expect(runRealMarketSimulation(validPlan, 0).years).toEqual([]);
    expect(runRealMarketSimulation(validPlan, -5).years).toEqual([]);
  });
});
