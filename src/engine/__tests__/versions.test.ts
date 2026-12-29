import { describe, expect, it } from "vitest";
import type { PlanData } from "../../types";
import { getDefaultPlan } from "../defaults";
import { HISTORICAL_RETURNS, realReturnOver } from "../historical";
import { claimingAge, saferLevers, withClaimingAge, withLessSpending } from "../levers";
import { runRealMarketSimulation } from "../realMarkets";
import { leavesCashIdle, runProjection } from "../projection";
import { factorsOf } from "../sensitivity";
import { payableShare } from "../trustFund";
import { adoptVersion, applyChanges, describeChanges, isUnchanged } from "../versions";

const spending = (plan: PlanData) => plan.expenses.reduce((sum, item) => sum + item.amount, 0);

describe("versions", () => {
  it("change nothing when empty", () => {
    const plan = getDefaultPlan();
    expect(applyChanges(plan, {})).toBe(plan);
    expect(isUnchanged({})).toBe(true);
    expect(isUnchanged({ spending: 0 })).toBe(true);
    expect(isUnchanged({ badStart: false })).toBe(false);
  });

  it("follow the plan in everything they don't change", () => {
    const plan = getDefaultPlan();
    const changes = { retirementAge: 62, spending: -4000 };
    const richer = { ...plan, accounts: plan.accounts.map((item) => ({ ...item, startingBalance: item.startingBalance * 2 })) };
    const version = applyChanges(richer, changes);
    expect(version.accounts).toEqual(richer.accounts);
    expect(version.settings.retirementAge).toBe(62);
    expect(spending(plan) - spending(version)).toBeCloseTo(4000, 6);
  });

  it("don't touch the results of the plan they belong to", () => {
    const plan = getDefaultPlan();
    const versions = [{ id: "a", name: "Later", changes: { retirementAge: 70 } }];
    expect(runProjection({ ...plan, versions })).toEqual(runProjection(plan));
  });

  it("become the plan when chosen, and leave the others", () => {
    const plan = getDefaultPlan();
    plan.versions = [{ id: "a", name: "Later", changes: { retirementAge: 63 } }, { id: "b", name: "Less", changes: { spending: -5000 } }];
    const next = adoptVersion(plan, "a");
    expect(next.settings.retirementAge).toBe(63);
    expect(next.versions?.map((item) => item.id)).toEqual(["b"]);
    expect(adoptVersion(plan, "gone")).toBe(plan);
  });

  it("never give two things the same id", () => {
    const changes = { partTime: { amount: 20_000, years: 2 }, oneCost: { amount: 5000, age: 70 } };
    const twice = applyChanges(applyChanges(getDefaultPlan(), changes), changes);
    for (const items of [twice.income, twice.expenses]) expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
  });

  it("add one cost and part-time work in the right years", () => {
    const plan = getDefaultPlan();
    plan.settings.inflationRate = 0;
    const plain = runProjection(plan);
    const years = runProjection(applyChanges(plan, { oneCost: { amount: 40_000, age: 50 }, partTime: { amount: 25_000, years: 3 } }));
    const at = (age: number) => age - plan.settings.currentAge;
    expect(years[at(50)].expenses - plain[at(50)].expenses).toBeCloseTo(40_000, 6);
    expect(years[at(51)].expenses).toBeCloseTo(plain[at(51)].expenses, 6);
    const retire = plan.settings.retirementAge ?? 65;
    for (const [age, extra] of [[retire - 1, 0], [retire, 25_000], [retire + 2, 25_000], [retire + 3, 0]]) {
      expect(years[at(age)].income - plain[at(age)].income).toBeCloseTo(extra, 6);
    }
  });

  it("say what they change", () => {
    expect(describeChanges({ retirementAge: 60, spending: -6000, partTime: { amount: 20_000, years: 1 }, oneCost: { amount: 30_000, age: 70 } }))
      .toEqual(["Retire at 60", "Spend $6,000 less a year", "$30,000 once, at 70", "Earn $20,000 a year for 1 year after retiring"]);
  });
});

describe("a bad start", () => {
  it("replaces the first ten years of retirement, whatever the markets were", () => {
    const plan = getDefaultPlan();
    Object.assign(plan.settings, { inflationRate: 0.02, stockAllocation: 1, bondAllocation: 0, badStart: true });
    plan.expenses = [];
    plan.income = [];
    plan.cashFlowPriorities = [];
    plan.settings.socialSecurityAmount = 0;
    plan.accounts = plan.accounts.slice(0, 1).map((item) => ({ ...item, rmdType: "none" }));
    const years = runProjection(plan);
    const at = (age: number) => years[age - plan.settings.currentAge].savings;
    const retire = plan.settings.retirementAge ?? 65;
    const real = Math.pow(at(retire + 9) / at(retire - 1), 0.1) / 1.02 - 1;
    expect(real).toBeCloseTo(realReturnOver(1965, 10, 1)!, 6);
    expect(at(retire + 10) / at(retire + 9)).toBeCloseTo(1 + (plan.settings.expectedReturn ?? 0), 6);
  });

  it("is among the worst stretches in the history we use", () => {
    const all = HISTORICAL_RETURNS.map((item) => realReturnOver(item.year, 10, 0.6)).filter((value) => value !== null).sort((a, b) => a - b);
    expect(all.indexOf(realReturnOver(1965, 10, 0.6)!)).toBeLessThan(5);
  });

  it("makes extras shrink instead of moving what they are measured against", () => {
    const plan = applyChanges(getDefaultPlan(), { badStart: true, trimExtras: true });
    const { runs } = runRealMarketSimulation(plan, 50);
    const { runs: untrimmed } = runRealMarketSimulation(applyChanges(plan, { trimExtras: false }), 50);
    const total = (list: typeof runs) => list.reduce((sum, run) => sum + run.endSavings, 0);
    expect(total(runs)).toBeGreaterThan(total(untrimmed));
  });
});

describe("lower Social Security", () => {
  it("follows the trustees' figures", () => {
    expect(payableShare(2034)).toBe(1);
    expect(payableShare(2035)).toBeCloseTo(0.8273, 4);
    expect(payableShare(2100)).toBeCloseTo(0.65, 6);
    expect(payableShare(2110)).toBeCloseTo(0.65, 6);
  });

  it("only cuts the benefit", () => {
    const plan = getDefaultPlan();
    const [full, cut] = [plan, applyChanges(plan, { lowerSocialSecurity: true })].map((item) => runProjection(item).at(-1)!);
    expect(cut.socialSecurity / full.socialSecurity).toBeCloseTo(payableShare(full.year), 6);
    expect(cut.expenses).toBe(full.expenses);
  });
});

describe("levers in plans with dates and a partner", () => {
  it("leave a cost of a single year alone", () => {
    const plan = getDefaultPlan();
    plan.expenses.push({ ...plan.expenses[0], id: "roof", amount: 50_000, startYear: 2040, endYear: 2040, isEssential: false });
    const less = withLessSpending(plan, 3000);
    expect(less.expenses.at(-1)?.amount).toBe(50_000);
    expect(spending(plan) - spending(less)).toBeCloseTo(3000, 6);
  });

  it("move each person's benefit from their own age", () => {
    const plan = getDefaultPlan();
    const { currentYear } = plan.settings;
    Object.assign(plan.settings, { currentAge: 55, partnerAge: 50 });
    const benefit = { ...plan.income[0], incomeType: "socialSecurity" as const, endYear: undefined };
    plan.income = [
      { ...benefit, id: "me", owner: "me", amount: 30_000, startYear: currentYear + 12 },
      { ...benefit, id: "partner", owner: "partner", amount: 20_000, startYear: currentYear + 12 },
    ];
    expect(claimingAge(plan)).toBe(67);
    const later = withClaimingAge(plan, 70).income;
    expect(later.map((item) => item.startYear - currentYear)).toEqual([15, 20]);
    expect(later[0].amount).toBeCloseTo(37_200, 6);
    expect(later[1].amount).toBeCloseTo((20_000 / 0.7) * 1.24, 6);
  });
});

describe("what matters most", () => {
  it("nudges one input at a time, and only ones that are still open", () => {
    const plan = getDefaultPlan();
    const factors = factorsOf(plan);
    expect(factors.map((item) => item.id)).toEqual(["retire", "spend", "returns", "claim", "benefit", "start", "length"]);
    const retired = getDefaultPlan();
    Object.assign(retired.settings, { currentAge: 72, badStart: true, lowerSocialSecurity: true });
    expect(factorsOf(retired).map((item) => item.id)).toEqual(["spend", "returns", "length"]);
  });

  it("puts the worse side below and the better side above", () => {
    const plan = applyChanges(getDefaultPlan(), { spending: 26_000 });
    const rate = (item: PlanData) => runRealMarketSimulation(item, 60).years.at(-1)!.successRate;
    const base = rate(plan);
    for (const factor of factorsOf(plan).filter((item) => item.id !== "claim")) {
      expect(rate(factor.worse.plan), factor.id).toBeLessThanOrEqual(base);
      if (factor.better) expect(rate(factor.better.plan), factor.id).toBeGreaterThanOrEqual(base);
    }
  }, 30_000); // Thousands of futures, which a busy machine takes a while over.
});

describe("leftover money that stays in cash", () => {
  const cash = (plan: PlanData): PlanData => ({ ...plan, settings: { ...plan.settings, surplus: undefined } });

  it("is noticed, and is no matter once it is invested", () => {
    const rich = applyChanges(getDefaultPlan(), { spending: -40_000 });
    expect(leavesCashIdle(cash(rich))).toBe(true);
    expect(leavesCashIdle(rich)).toBe(false);
  });

  it("doesn't change what What if and Home say about how often the plan lasts", () => {
    const plan = applyChanges(getDefaultPlan(), { spending: 10_000 });
    const rate = (item: PlanData) => runRealMarketSimulation(item, 200).years.at(-1)!.successRate;
    const invested = rate(plan);
    const idle = rate(cash(plan));
    for (const { id, plan: changed } of saferLevers(plan)) {
      expect(Math.abs((rate(changed) - invested) - (rate(cash(changed)) - idle)), id).toBeLessThanOrEqual(3);
    }
  }, 30_000);
});
