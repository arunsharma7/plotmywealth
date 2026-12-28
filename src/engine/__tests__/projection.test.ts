import { describe, expect, it } from "vitest";
import type { PlanData } from "../../types";
import { getDefaultPlan } from "../defaults";
import { runProjection } from "../projection";
import { computeFederalTax } from "../tax";

function makePlan(overrides: Partial<PlanData["settings"]> = {}): PlanData {
  return {
    settings: {
      name: "Test Plan",
      currentYear: 2026,
      currentAge: 30,
      retirementAge: 65,
      maxAge: 32,
      inflationRate: 0,
      investmentReturnMode: "fixed",
      expectedReturn: 0.07,
      stockAllocation: 1,
      bondAllocation: 0,
      withdrawalStrategy: "fixedPercent",
      withdrawalRate: 0.04,
      retirementSpending: 0,
      monteCarloRuns: 10,
      filingStatus: "single",
      ...overrides,
    },
    accounts: [],
    income: [],
    expenses: [],
    liabilities: [],
    realAssets: [],
    cashFlowPriorities: [],
  };
}

describe("runProjection", () => {
  it("projects deterministic yearly growth and keeps snapshots isolated", () => {
    const baseAccount = getDefaultPlan().accounts[0];
    const plan = makePlan();
    plan.accounts = [{
      ...baseAccount,
      id: "brokerage",
      startingBalance: 100000,
      rmdType: "none",
    }];

    const snapshots = runProjection(plan);

    expect(snapshots).toHaveLength(3);
    expect(snapshots.map((s) => [s.age, s.year])).toEqual([
      [30, 2026],
      [31, 2027],
      [32, 2028],
    ]);
    expect(snapshots[0].accounts.brokerage).toBeCloseTo(107000, 6);
    expect(snapshots[1].accounts.brokerage).toBeCloseTo(114490, 6);
    expect(snapshots[2].accounts.brokerage).toBeCloseTo(122504.3, 6);
    expect(snapshots[0].netWorth).toBeCloseTo(107000, 6);
    expect(snapshots[0].totalAssets).toBeCloseTo(107000, 6);
    expect(snapshots[0].accounts.brokerage).toBeCloseTo(107000, 6);
  });

  it("applies income, expenses, taxes, contributions, and inflation in order", () => {
    const baseAccount = getDefaultPlan().accounts[0];
    const plan = makePlan({
      currentAge: 30,
      maxAge: 31,
      inflationRate: 0.03,
    });
    plan.accounts = [{
      ...baseAccount,
      id: "brokerage",
      startingBalance: 10000,
      rmdType: "none",
    }];
    plan.income = [{
      id: "salary",
      incomeType: "salary",
      name: "Salary",
      owner: "me",
      startYear: 2026,
      amount: 100000,
      currencyMode: "todaysCurrency",
      changeMode: "none",
      isTaxable: true,
    }];
    plan.expenses = [{
      id: "living",
      name: "Living",
      category: "housing",
      amount: 20000,
      currencyMode: "todaysCurrency",
      startYear: 2026,
      changeMode: "none",
      isEssential: true,
    }];
    plan.cashFlowPriorities = [{
      id: "cfp",
      name: "Contribute",
      priority: 1,
      action: "saveToAccount",
      targetAccountId: "brokerage",
      contributionType: "amountInActualCurrency",
      contributionAmount: 5000,
      startYear: 2026,
      contributionsAreFixed: true,
      reduceEmployerContributionIfShort: false,
    }];

    const snapshots = runProjection(plan);

    expect(snapshots[0].income).toBeCloseTo(100000, 6);
    expect(snapshots[0].expenses).toBeCloseTo(20000, 6);
    // The 401(k) contribution is taken out before tax.
    // 95,000 less the 16,600 deduction, plus 7.65% payroll tax on the whole salary.
    expect(snapshots[0].taxes).toBeCloseTo(computeFederalTax(78400, "single") + 7650, 4);
    expect(snapshots[0].contributions).toBeCloseTo(5000, 6);
    expect(snapshots[0].accounts.brokerage).toBeCloseTo((10000 + 5000) * 1.07, 6);

    expect(snapshots[1].income).toBeCloseTo(103000, 6);
    expect(snapshots[1].expenses).toBeCloseTo(20600, 6);
    expect(snapshots[1].taxes).toBeCloseTo(computeFederalTax(81400, "single") + 7879.5, 4);
    expect(snapshots[1].accounts.brokerage).toBeCloseTo(((10000 + 5000) * 1.07 + 5000) * 1.07, 6);
  });

  it("does not mutate plan liabilities and is byte-identical across repeat runs", () => {
    const plan = makePlan({ currentAge: 30, maxAge: 34, expectedReturn: 0, stockAllocation: 0.8, bondAllocation: 0 });
    const baseAccount = getDefaultPlan().accounts[0];
    plan.accounts = [{
      ...baseAccount,
      id: "cash",
      accountType: "CashBalance",
      startingBalance: 50000,
      rmdType: "none",
    }];
    plan.liabilities = [{
      id: "mortgage",
      name: "Mortgage",
      liabilityType: "mortgage",
      currentBalance: 25000,
      interestRate: 0.05,
      monthlyPayment: 500,
      payoffYear: 2028,
      isPaidOff: false,
      interestIsTaxDeductible: true,
    }];

    const serializedPlan = JSON.stringify(plan);
    const firstRun = runProjection(plan);
    const secondRun = runProjection(plan);

    expect(JSON.stringify(firstRun)).toBe(JSON.stringify(secondRun));
    expect(JSON.stringify(plan)).toBe(serializedPlan);
    expect(plan.liabilities[0].isPaidOff).toBe(false);

    expect(firstRun[1].totalLiabilities).toBeGreaterThan(0);
    expect(firstRun[2].totalLiabilities).toBe(0);
  });

  it("treats an already paid-off liability as zero balance without mutating it", () => {
    const plan = makePlan({ currentAge: 30, maxAge: 31 });
    plan.liabilities = [{
      id: "card",
      name: "Credit Card",
      liabilityType: "creditCard",
      currentBalance: 4000,
      interestRate: 0.2,
      monthlyPayment: 100,
      isPaidOff: true,
      interestIsTaxDeductible: false,
    }];
    const serialized = JSON.stringify(plan);

    const snapshots = runProjection(plan);

    expect(snapshots.map((s) => s.totalLiabilities)).toEqual([0, 0]);
    expect(JSON.stringify(plan)).toBe(serialized);
    expect(plan.liabilities[0].isPaidOff).toBe(true);
  });

  it("handles percentOfEarningsUpToLimit contributions including the default 401(k) rule", () => {
    const plan = makePlan({ currentAge: 35, maxAge: 35, expectedReturn: 0 });
    const baseAccount = getDefaultPlan().accounts[0];
    plan.accounts = [{
      ...baseAccount,
      id: "401k",
      startingBalance: 100000,
      rmdType: "none",
    }];
    plan.income = [{
      id: "salary",
      incomeType: "salary",
      name: "Salary",
      owner: "me",
      startYear: 2026,
      amount: 100000,
      currencyMode: "actualCurrency",
      changeMode: "none",
      isTaxable: true,
    }];
    plan.cashFlowPriorities = [{
      id: "cfp-401k",
      name: "Max 401k",
      priority: 1,
      action: "saveToAccount",
      targetAccountId: "401k",
      contributionType: "percentOfEarningsUpToLimit",
      contributionAmount: 23,
      startYear: 2026,
      contributionsAreFixed: true,
      reduceEmployerContributionIfShort: false,
    }];

    const customSnap = runProjection(plan)[0];
    expect(customSnap.contributions).toBeCloseTo(23000, 6);

    const defaultPlan = getDefaultPlan();
    const defaultSnap = runProjection(defaultPlan)[0];
    // The example: 10% of $120,000, $7,000 for the Roth IRA, and 20% of pay for the brokerage account.
    expect(defaultSnap.contributions).toBeCloseTo(43000, 6);
  });
});
