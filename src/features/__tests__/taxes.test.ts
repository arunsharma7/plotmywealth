import { describe, expect, it } from "vitest";
import { describeChanges, getDefaultPlan, isTaxDeferred, runRealMarketSimulation, runProjection, RULES_2027, snapshotsToday } from "../../engine";
import { moneyOf } from "../cashflow/money";
import { costAt, coverYears, moreOrLess, signed, taxSteps } from "../taxes/taxes";

describe("how a year's tax adds up", () => {
  it("ends on the tax that the engine charged, in every year", () => {
    const plan = getDefaultPlan();
    Object.assign(plan.settings, { stateTaxRate: 0.05 });
    const number = (text: string) => Number(text.replace(/[^\d.]/g, ""));
    for (const year of snapshotsToday(runProjection(plan), plan.settings)) {
      const steps = taxSteps(plan.settings, year);
      const parts = steps.filter((step) => !["income", "deduction", "total"].includes(step.id)).reduce((sum, step) => sum + number(step.value), 0);
      expect(Math.abs(parts - number(steps.at(-1)!.value)), `age ${year.age}`).toBeLessThanOrEqual(steps.length);
    }
  });
});

describe("the cost of cover", () => {
  it("follows the credit, then jumps to the full price", () => {
    expect(costAt(40_000, 12_000, 15_960, RULES_2027)).toBeCloseTo(3471.82, 1);
    expect(costAt(63_841, 12_000, 15_960, RULES_2027)).toBe(12_000);
    expect(costAt(10_000, 12_000, 15_960, RULES_2027)).toBe(12_000);
    expect(costAt(60_000, 3000, 15_960, RULES_2027)).toBe(3000);
  });

  it("lists the years between work and Medicare, and why there is no credit", () => {
    const plan = getDefaultPlan();
    plan.settings.health = { premium: 11_000 };
    const years = coverYears(plan, snapshotsToday(runProjection(plan), plan.settings));
    expect(years.map((year) => year.age)).toEqual([60, 61, 62, 63, 64]);
    expect(years.every((year) => year.pays + year.credit === year.full)).toBe(true);
    const roth = { ...plan, accounts: plan.accounts.filter((account) => !isTaxDeferred(account)), income: [] };
    const poor = coverYears(roth, snapshotsToday(runProjection(roth), roth.settings));
    expect(poor.some((year) => year.state === "under")).toBe(true);
  });
});

describe("words for differences", () => {
  it("round, and call a small one none", () => {
    expect(moreOrLess(41_234)).toBe("$41,000 more");
    expect(moreOrLess(-1234)).toBe("$1,200 less");
    expect(moreOrLess(300)).toBe("no difference");
    expect(signed(-41_234)).toBe("−$41k");
  });
});

describe("the leanest year", () => {
  it("is spending, without the premiums that the plan adds", () => {
    const plan = getDefaultPlan();
    plan.settings.health = { premium: 11_000, medicare: true };
    const { runs } = runRealMarketSimulation(plan, 5);
    for (const run of runs) if (run.failedAge === null) expect(run.leanestYear).toBeCloseTo(58_800, 3);
  });
});

describe("health coverage in a year's money", () => {
  it("is its own part, and both sides still add up", () => {
    const plan = getDefaultPlan();
    plan.settings.health = { premium: 11_000, medicare: true };
    for (const year of snapshotsToday(runProjection(plan), plan.settings)) {
      const { from, to } = moneyOf(year);
      const sum = (parts: { value: number }[]) => parts.reduce((total, part) => total + part.value, 0);
      expect(Math.abs(sum(from) - sum(to)), `age ${year.age}`).toBeLessThan(3);
      expect(to.some((part) => part.id === "health"), `age ${year.age}`).toBe(year.age >= 60);
    }
  });
});

describe("the names of versions", () => {
  it("say what changed about the money", () => {
    expect(describeChanges({ money: { conversion: { amount: 40_000, fromAge: 62, toAge: 64 } } })).toEqual(["Convert $40,000 a year to Roth from 62 to 64"]);
    expect(describeChanges({ money: { drawMix: { amount: 20_000, fromAge: 62 } } })).toHaveLength(1);
  });
});
