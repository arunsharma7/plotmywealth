import type { PlanData } from "../types";

/** Whether a plan still holds the example's own figures, whatever version of the app wrote it. */
export function isExamplePlan(plan: PlanData): boolean {
  const example = getDefaultPlan();
  const amounts = (items: readonly { amount: number }[]) => items.map((item) => item.amount).join();
  return plan.settings.currentAge === example.settings.currentAge
    && plan.settings.retirementAge === example.settings.retirementAge
    && amounts(plan.income) === amounts(example.income)
    && amounts(plan.expenses) === amounts(example.expenses)
    && ["401k", "rothira", "ira"].every((id) => plan.accounts.find((item) => item.id === id)?.startingBalance
      === example.accounts.find((item) => item.id === id)?.startingBalance);
}

/** The same content, whatever the order of the fields. */
function sameContent(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameContent(left[key], right[key]));
}

/** Whether a plan is today's example, with nothing in it changed. */
export function isUntouchedExample(plan: PlanData): boolean {
  return sameContent(plan, getDefaultPlan());
}

/**
 * Whether a plan is the example of the first versions of the app, which nobody has changed. Those versions
 * stored it in the browser by themselves. Its pay and savings grew so fast that it ended up half as rich again.
 */
export function isFirstExample(plan: PlanData): boolean {
  const now = getDefaultPlan();
  const [work, roth] = now.cashFlowPriorities;
  const firstYear = plan.settings.currentYear;
  const rule = (item: typeof work) => ({ ...item, startYear: firstYear });
  return [59, 60].some((lastYear) => sameContent(plan, {
    ...now,
    settings: { ...now.settings, surplus: undefined, currentYear: firstYear, name: plan.settings.name },
    accounts: now.accounts.filter((item) => item.id !== "brokerage"),
    income: now.income.map((item) => ({ ...item, startYear: firstYear, endYear: firstYear - 35 + lastYear, changeMode: "fixedGrowth", changeRate: 0.03 })),
    expenses: now.expenses.map((item) => ({ ...item, startYear: firstYear })),
    cashFlowPriorities: [
      { ...rule(work), name: "Max 401k", contributionType: "percentOfEarningsUpToLimit", contributionAmount: 23 }, rule(roth),
    ],
  }));
}

/** The example that people see before they enter anything. It should be a sound plan. */
export function getDefaultPlan(): PlanData {
  const currentYear = new Date().getFullYear();
  const birthYear = currentYear - 35;

  return {
    settings: {
      name: "Example plan",
      currentYear,
      currentAge: 35,
      retirementAge: 60,
      maxAge: 95,
      inflationRate: 0.03,
      investmentReturnMode: "fixed",
      expectedReturn: 0.07,
      stockAllocation: 0.80,
      bondAllocation: 0.20,
      withdrawalStrategy: "fixedPercent",
      withdrawalRate: 0.04,
      retirementSpending: 60000,
      monteCarloRuns: 1000,
      filingStatus: "marriedFilingJointly",
      socialSecurityStartAge: 67,
      socialSecurityAmount: 30000,
      surplus: "brokerage",
    },
    accounts: [
      {
        id: "401k",
        accountType: "401k",
        accountName: "401(k)",
        owner: "me",
        startingBalance: 150000,
        costBasis: 100000,
        growthRateMode: "planDefault",
        bondAllocationMode: "planDefault",
        allowWithdrawals: "afterQualifiedAge",
        qualifiedWithdrawalAge: 59.5,
        displayAsLiquid: "whenWithdrawalsAllowed",
        earlyWithdrawalPenaltyEnabled: true,
        earlyWithdrawalPenaltyRate: 10,
        isRoth: false,
        allowRothConversion: true,
        seppEnabled: false,
        rmdType: "own",
      },
      {
        id: "rothira",
        accountType: "RothIRA",
        accountName: "Roth IRA",
        owner: "me",
        startingBalance: 40000,
        costBasis: 40000,
        growthRateMode: "planDefault",
        bondAllocationMode: "planDefault",
        allowWithdrawals: "always",
        displayAsLiquid: "always",
        earlyWithdrawalPenaltyEnabled: false,
        isRoth: true,
        allowRothConversion: true,
        seppEnabled: false,
        rmdType: "none",
      },
      {
        id: "ira",
        accountType: "IRA",
        accountName: "Traditional IRA",
        owner: "me",
        startingBalance: 30000,
        costBasis: 25000,
        growthRateMode: "planDefault",
        bondAllocationMode: "planDefault",
        allowWithdrawals: "afterQualifiedAge",
        qualifiedWithdrawalAge: 59.5,
        displayAsLiquid: "whenWithdrawalsAllowed",
        earlyWithdrawalPenaltyEnabled: true,
        earlyWithdrawalPenaltyRate: 10,
        isRoth: false,
        allowRothConversion: true,
        seppEnabled: false,
        rmdType: "own",
      },
      {
        id: "brokerage",
        accountType: "AfterTax",
        accountName: "Brokerage",
        owner: "me",
        startingBalance: 25000,
        costBasis: 20000,
        growthRateMode: "planDefault",
        bondAllocationMode: "planDefault",
        allowWithdrawals: "always",
        displayAsLiquid: "always",
        earlyWithdrawalPenaltyEnabled: false,
        isRoth: false,
        allowRothConversion: false,
        seppEnabled: false,
        rmdType: "none",
      },
    ],
    income: [
      {
        id: "salary",
        incomeType: "salary",
        name: "Salary",
        owner: "me",
        startYear: currentYear,
        endYear: birthYear + 59, // The last year of work. Retirement starts the year after.
        amount: 120000,
        currencyMode: "todaysCurrency",
        changeMode: "none", // Pay keeps up with inflation, and no more.
        isTaxable: true,
        employerMatchPercent: 50,
        employerMatchLimit: 6,
        employerMatchCap: 7500,
      },
    ],
    expenses: [
      { id: "housing", name: "Housing", category: "housing", amount: 24000, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: true },
      { id: "food", name: "Food", category: "food", amount: 9600, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: true },
      { id: "healthcare", name: "Healthcare", category: "healthcare", amount: 6000, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: true },
      { id: "transportation", name: "Transportation", category: "transportation", amount: 7200, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: true },
      { id: "discretionary", name: "Discretionary", category: "discretionary", amount: 12000, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: false },
    ],
    liabilities: [],
    realAssets: [],
    cashFlowPriorities: [
      {
        id: "cfp-401k",
        name: "401(k) at work",
        priority: 1,
        action: "saveToAccount",
        targetAccountId: "401k",
        contributionType: "percentOfEarnings",
        contributionAmount: 10,
        startYear: currentYear,
        contributionsAreFixed: true,
        reduceEmployerContributionIfShort: false,
      },
      {
        id: "cfp-roth",
        name: "Roth IRA",
        priority: 2,
        action: "saveToAccount",
        targetAccountId: "rothira",
        contributionType: "amountInTodaysCurrency",
        contributionAmount: 7000,
        startYear: currentYear,
        contributionsAreFixed: true,
        reduceEmployerContributionIfShort: false,
      },
      {
        id: "cfp-brokerage",
        name: "What is left",
        priority: 3,
        action: "saveToAccount",
        targetAccountId: "brokerage",
        contributionType: "percentOfEarnings",
        contributionAmount: 20,
        startYear: currentYear,
        contributionsAreFixed: true,
        reduceEmployerContributionIfShort: false,
      },
    ],
  };
}
