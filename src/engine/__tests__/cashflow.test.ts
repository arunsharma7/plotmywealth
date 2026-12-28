import { describe, expect, it } from "vitest";
import type { AccountType, DefinedContributionAccount, IncomeSource, Liability, PlanData } from "../../types";
import { getDefaultPlan } from "../defaults";
import { runProjection } from "../projection";

// Hand-worked cases. Inflation and returns are zero and the filer is single unless a case says otherwise.
// They start in 2030, after the extra deduction of 2025 to 2028 has ended.

function makePlan(settings: Partial<PlanData["settings"]>, parts: Partial<PlanData> = {}): PlanData {
  return {
    settings: {
      name: "Case", currentYear: 2030, currentAge: 65, retirementAge: 65, maxAge: 69, inflationRate: 0,
      investmentReturnMode: "fixed", expectedReturn: 0, stockAllocation: 1, bondAllocation: 0,
      withdrawalStrategy: "fixedPercent", monteCarloRuns: 10, filingStatus: "single", ...settings,
    },
    accounts: [], income: [], expenses: [], liabilities: [], realAssets: [], cashFlowPriorities: [], ...parts,
  };
}

function account(id: string, accountType: AccountType, startingBalance: number): DefinedContributionAccount {
  const roth = accountType === "RothIRA" || accountType === "TFSA";
  const deferred = accountType === "401k" || accountType === "IRA" || accountType === "RRSP";
  return {
    ...getDefaultPlan().accounts[0],
    id, accountType, startingBalance, accountName: id, isRoth: roth,
    rmdType: deferred ? "own" : "none", earlyWithdrawalPenaltyEnabled: deferred,
  };
}

function spending(amount: number): PlanData["expenses"] {
  return [{
    id: "living", name: "Living", category: "other", amount, currencyMode: "todaysCurrency",
    startYear: 2026, changeMode: "none", isEssential: true,
  }];
}

function salary(amount: number, extra: Partial<IncomeSource> = {}): IncomeSource[] {
  return [{
    id: "salary", incomeType: "salary", name: "Salary", owner: "me", startYear: 2026, amount,
    currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true, ...extra,
  }];
}

function save(targetAccountId: string, percent: number, priority = 1): PlanData["cashFlowPriorities"][number] {
  return {
    id: `save-${targetAccountId}`, name: "Save", priority, action: "saveToAccount", targetAccountId,
    contributionType: "percentOfEarnings", contributionAmount: percent, startYear: 2026,
    contributionsAreFixed: true, reduceEmployerContributionIfShort: false,
  };
}

function loan(parts: Partial<Liability>): Liability[] {
  return [{
    id: "loan", name: "Loan", liabilityType: "other", currentBalance: 12000, interestRate: 0,
    monthlyPayment: 500, isPaidOff: false, interestIsTaxDeductible: false, ...parts,
  }];
}

function rounded(values: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(values).map(([id, value]) => [id, Math.round(value)]));
}

describe("spending down in retirement", () => {
  it("reports a shortfall when the money runs out", () => {
    // 100,000 at 40,000 a year: 60,000, 20,000, then 20,000 short, then 40,000 short.
    const years = runProjection(makePlan({}, { accounts: [account("cash", "CashBalance", 100000)], expenses: spending(40000) }));
    expect(years.map((y) => Math.round(y.accounts.cash))).toEqual([60000, 20000, 0, 0, 0]);
    expect(years.map((y) => Math.round(y.shortfall))).toEqual([0, 0, 20000, 40000, 40000]);
    expect(years.map((y) => Math.round(y.withdrawals))).toEqual([40000, 40000, 20000, 0, 0]);
  });

  it("does not report a shortfall for a plan that lasts exactly to the end", () => {
    const years = runProjection(makePlan({}, { accounts: [account("cash", "CashBalance", 100000)], expenses: spending(20000) }));
    expect(years.every((y) => y.shortfall === 0)).toBe(true);
    expect(years[4].netWorth).toBeCloseTo(0, 6);
  });

  it("withdraws enough from a tax-deferred account to pay its own tax", () => {
    // Deduction at 65: 16,600 + 2,100 = 18,700. The first 12,800 above it is taxed at 10%, the rest at 12%.
    // W - (1,280 + 12% x (W - 31,500)) = 40,000, so W = 37,500 / 0.88 = 42,613.64.
    const [year] = runProjection(makePlan({ maxAge: 65 }, { accounts: [account("ira", "IRA", 500000)], expenses: spending(40000) }));
    expect(year.withdrawals).toBeCloseTo(42613.64, 2);
    expect(year.taxes).toBeCloseTo(2613.64, 2);
    expect(year.accounts.ira).toBeCloseTo(457386.36, 2);
  });

  it("adds the 10% early withdrawal penalty before age 59 and a half", () => {
    // The standard deduction covers the income tax. W - 10% penalty = 9,000, so W = 10,000.
    const [year] = runProjection(makePlan({ currentAge: 50, retirementAge: 50, maxAge: 50 }, { accounts: [account("ira", "IRA", 500000)], expenses: spending(9000) }));
    expect(year.withdrawals).toBeCloseTo(10000, 4);
    expect(year.taxes).toBeCloseTo(1000, 4);
  });

  it("uses cash, then taxable, then tax-deferred, then Roth money by default", () => {
    const accounts = [account("roth", "RothIRA", 10000), account("ira", "IRA", 10000), account("taxable", "AfterTax", 10000), account("cash", "CashBalance", 10000)];
    const [year] = runProjection(makePlan({ maxAge: 65 }, { accounts, expenses: spending(15000) }));
    expect(rounded(year.accounts)).toEqual({ cash: 0, taxable: 5000, ira: 10000, roth: 10000 });
  });

  it("follows the plan's own withdrawal rules first", () => {
    const accounts = [account("roth", "RothIRA", 10000), account("cash", "CashBalance", 10000)];
    const cashFlowPriorities = [{ ...save("", 0), action: "withdraw" as const, drawdownAccountId: "roth", drawdownPriority: 1 }];
    const [year] = runProjection(makePlan({ maxAge: 65 }, { accounts, cashFlowPriorities, expenses: spending(12000) }));
    expect(rounded(year.accounts)).toEqual({ roth: 0, cash: 8000 });
  });

  it("draws from every account in proportion when asked to", () => {
    const accounts = [account("roth", "RothIRA", 30000), account("cash", "CashBalance", 10000)];
    const [year] = runProjection(makePlan({ maxAge: 65, withdrawalStrategy: "proportional" }, { accounts, expenses: spending(4000) }));
    expect(year.accounts.roth).toBeCloseTo(27000, 6);
    expect(year.accounts.cash).toBeCloseTo(9000, 6);
  });
});

describe("Social Security", () => {
  it("starts at the chosen age and rises with inflation", () => {
    const flat = runProjection(makePlan({ socialSecurityAmount: 24000, socialSecurityStartAge: 67 }));
    expect(flat.map((y) => y.income)).toEqual([0, 0, 24000, 24000, 24000]);
    expect(flat[2].taxes).toBe(0); // Half of 24,000 is under the 25,000 base amount.

    const rising = runProjection(makePlan({ inflationRate: 0.03, socialSecurityAmount: 24000, socialSecurityStartAge: 67 }));
    expect(rising[2].socialSecurity).toBeCloseTo(24000 * 1.03 ** 2, 6);
  });

  it("is not counted twice when the plan has its own Social Security income", () => {
    const income = salary(20000, { incomeType: "socialSecurity" });
    const years = runProjection(makePlan({ socialSecurityAmount: 24000, socialSecurityStartAge: 65 }, { income }));
    expect(years[0].income).toBe(20000);
  });
});

describe("required distributions", () => {
  it("are taxed, and what is left over stays in the plan", () => {
    // Born 1953. 530,000 / 26.5 = 20,000 out. 18,700 is deducted and 10% tax on 1,300 is 130.
    const accounts = [account("ira", "IRA", 530000), account("roth", "RothIRA", 50000)];
    const [year] = runProjection(makePlan({ currentAge: 73, maxAge: 73 }, { accounts }));
    expect(year.rmds).toBeCloseTo(20000, 6);
    expect(year.taxes).toBeCloseTo(130, 6);
    expect(year.unallocatedCash).toBeCloseTo(19870, 6);
    expect(year.accounts.ira).toBeCloseTo(510000, 6);
    expect(year.accounts.roth).toBe(50000);
    expect(year.netWorth).toBeCloseTo(579870, 6);
  });

  it("pay for spending before anything else is withdrawn", () => {
    const [year] = runProjection(makePlan({ currentAge: 73, maxAge: 73 }, { accounts: [account("ira", "IRA", 265000)], expenses: spending(10000) }));
    expect(year.withdrawals).toBeCloseTo(10000, 6);
    expect(year.unallocatedCash).toBeCloseTo(0, 6);
    expect(year.shortfall).toBe(0);
  });
});

describe("loans", () => {
  it("are paid from cash flow until the balance is zero", () => {
    const years = runProjection(makePlan({}, { accounts: [account("cash", "CashBalance", 100000)], liabilities: loan({}) }));
    expect(years.map((y) => y.totalLiabilities)).toEqual([6000, 0, 0, 0, 0]);
    expect(years.map((y) => y.loanPayments)).toEqual([6000, 6000, 0, 0, 0]);
    expect(years[1].accounts.cash).toBe(88000);
  });

  it("charge monthly interest", () => {
    // 10,000 at 12% a year is repaid by 12 payments of 888.49; interest comes to 661.85.
    const [year] = runProjection(makePlan({ maxAge: 65 }, {
      accounts: [account("cash", "CashBalance", 100000)],
      liabilities: loan({ currentBalance: 10000, interestRate: 0.12, monthlyPayment: 888.49 }),
    }));
    expect(year.totalLiabilities).toBeCloseTo(0, 6);
    expect(year.loanInterest).toBeCloseTo(661.85, 1);
    expect(year.loanPayments).toBeCloseTo(10661.85, 1);
  });

  it("pay off what is still owed in the payoff year", () => {
    const years = runProjection(makePlan({}, {
      accounts: [account("cash", "CashBalance", 100000)],
      liabilities: loan({ currentBalance: 30000, payoffYear: 2031 }),
    }));
    expect(years.map((y) => y.loanPayments)).toEqual([6000, 24000, 0, 0, 0]);
    expect(years[1].accounts.cash).toBe(70000);
  });
});

describe("saving while working", () => {
  const working = { currentAge: 40, maxAge: 40 };
  const match = { employerMatchPercent: 50, employerMatchLimit: 6 };

  it("adds the employer match up to its limits", () => {
    const accounts = [account("401k", "401k", 0)];
    const run = (percent: number, extra: Partial<IncomeSource> = {}) =>
      runProjection(makePlan(working, { accounts, income: salary(100000, { ...match, ...extra }), cashFlowPriorities: [save("401k", percent)] }))[0];

    expect(run(4).employerMatch).toBeCloseTo(2000, 6); // Half of 4,000.
    expect(run(10).employerMatch).toBeCloseTo(3000, 6); // Half of 6% of salary.
    expect(run(10, { employerMatchCap: 2500 }).employerMatch).toBeCloseTo(2500, 6);
    expect(run(10).accounts["401k"]).toBeCloseTo(13000, 6);
    expect(run(10).contributions).toBeCloseTo(10000, 6);
  });

  it("keeps leftover income as cash that is spent later", () => {
    const plan = makePlan({ currentAge: 40, maxAge: 40 }, { income: salary(50000), expenses: spending(30000) });
    const [year] = runProjection(plan);
    expect(year.taxes).toBeCloseTo(7577, 6); // Income tax 1,280 + 12% of 20,600 = 3,752. Payroll tax 7.65% = 3,825.
    expect(year.unallocatedCash).toBeCloseTo(12423, 6);
  });

  it("cuts savings, lowest priority first, when income doesn't cover them", () => {
    // 50,000 - 7,577 tax - 38,000 spending leaves 4,423: 2,500 for the first rule and 1,923 for the second.
    const accounts = [account("a", "RothIRA", 0), account("b", "AfterTax", 0)];
    const plan = makePlan(working, {
      accounts, income: salary(50000), expenses: spending(38000),
      cashFlowPriorities: [save("b", 10, 2), save("a", 5, 1)],
    });
    const [year] = runProjection(plan);
    expect(year.accounts.a).toBeCloseTo(2500, 4);
    expect(year.accounts.b).toBeCloseTo(1923, 4);
    expect(year.shortfall).toBe(0);
  });
});

describe("brokerage accounts", () => {
  const retired = (balance: number, costBasis: number, amount: number, settings: Partial<PlanData["settings"]> = {}) =>
    runProjection(makePlan({ maxAge: 66, ...settings }, {
      accounts: [{ ...account("b", "AfterTax", balance), costBasis }], expenses: spending(amount),
    }));

  it("taxes only the gain, and not at all inside the 0% band", () => {
    const [year] = retired(100000, 50000, 40000);
    expect(year.realizedGains).toBeCloseTo(20000, 4);
    expect(year.taxes).toBe(0);
    expect(year.withdrawals).toBeCloseTo(40000, 4);
  });

  it("taxes gains above the 0% band at 15%, and sells enough to pay for it", () => {
    // All gain. W - 15% x (W - 18,700 - 51,050) = 100,000, so W = 89,537.50 / 0.85 = 105,338.24.
    const [year] = retired(400000, 0, 100000);
    expect(year.withdrawals).toBeCloseTo(105338.24, 2);
    expect(year.taxParts.gains).toBeCloseTo(5338.24, 2);
  });

  it("keeps the same share of gain after a partial sale and counts new money as paid for", () => {
    const [first, second] = retired(100000, 50000, 20000);
    expect(first.realizedGains).toBeCloseTo(10000, 4);
    expect(second.realizedGains).toBeCloseTo(10000, 4);
  });

  it("taxes dividends that stay invested, once", () => {
    const accounts = [{ ...account("b", "AfterTax", 4000000), costBasis: 4000000, dividendYield: 0.025 }];
    const [year] = runProjection(makePlan({ maxAge: 65 }, { accounts }));
    // 100,000 of dividends: 15% x (100,000 - 18,700 - 51,050) = 4,537.50, paid by selling at no gain.
    expect(year.taxes).toBeCloseTo(4537.5, 2);
  });
});

describe("state tax", () => {
  it("adds one flat rate on taxable income and leaves Social Security out", () => {
    const run = (stateTaxRate?: number) => runProjection(makePlan(
      { currentAge: 40, maxAge: 40, stateTaxRate }, { income: salary(50000), expenses: spending(30000) }))[0];
    expect(run().taxParts.state).toBe(0);
    expect(run(0.05).taxParts.state).toBeCloseTo(33400 * 0.05, 6);
    const retired = runProjection(makePlan({ maxAge: 65, stateTaxRate: 0.05 }, { income: salary(60000, { incomeType: "socialSecurity" }) }))[0];
    expect(retired.taxParts.state).toBe(0);
  });
});

describe("conservation of money", () => {
  const busy = getDefaultPlan();
  busy.settings.currentYear = 2026;
  busy.settings.expectedReturn = 0;
  busy.settings.stockAllocation = 1;
  busy.settings.bondAllocation = 0;
  busy.liabilities = loan({ currentBalance: 250000, interestRate: 0.06, monthlyPayment: 1800, payoffYear: 2045 });

  it.each([0.5, 1, 2, 5])("accounts for every dollar in every year at %sx spending", (factor) => {
    const plan: PlanData = { ...busy, expenses: busy.expenses.map((item) => ({ ...item, amount: item.amount * factor })) };
    let assets = plan.accounts.reduce((sum, item) => sum + item.startingBalance, 0);
    let debt = 250000;

    for (const y of runProjection(plan)) {
      const paidIn = y.income + y.saleProceeds + y.withdrawals + y.shortfall;
      const paidOut = y.expenses + y.loanPayments + y.taxes + y.contributions + y.leftover;
      expect(Math.abs(paidIn - paidOut)).toBeLessThan(0.51);

      const expectedAssets = assets + y.income + y.employerMatch + y.shortfall - y.expenses - y.loanPayments - y.taxes;
      expect(Math.abs(y.totalAssets - expectedAssets)).toBeLessThan(0.51);
      expect(y.totalLiabilities).toBeCloseTo(debt + y.loanInterest - y.loanPayments, 4);
      expect(Math.min(...Object.values(y.accounts), y.unallocatedCash)).toBeGreaterThanOrEqual(0);

      assets = y.totalAssets;
      debt = y.totalLiabilities;
    }
  });
});
