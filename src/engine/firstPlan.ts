import type { AccountType, DefinedContributionAccount, PlanData, PlanGuess } from "../types";
import { estimateSocialSecurity } from "./socialSecurity";

export type SavingsKind = "401k" | "roth" | "brokerage" | "cash";
export type HousingKind = "rent" | "mortgage" | "owned";

/** How savings are split by account kind. Missing kinds count as zero. */
export type SavingsBuckets = Partial<Record<SavingsKind, number>>;

/** What the first five sentences ask. Amounts are for the household, in today's dollars. */
export interface FirstAnswers {
  age: number;
  /** Missing for someone who plans on their own. */
  partnerAge?: number;
  yearlyPay: number;
  monthlySpending: number;
  savings: number;
  savingsKind: SavingsKind;
  /** Optional account split. When set, it takes the place of the single savings total. */
  buckets?: SavingsBuckets;
  retirementAge: number;
  /** Missing means renting, matching the original five sentences. */
  housing?: HousingKind;
  /** Home value today, in dollars. */
  homeValue?: number;
  /** Remaining home loan balance, in dollars. */
  mortgageBalance?: number;
  /** Monthly principal and interest payment, in dollars. */
  mortgagePayment?: number;
}

/** The order accounts are built in when the person breaks savings down by kind. */
const BUCKET_ORDER: readonly SavingsKind[] = ["401k", "roth", "brokerage", "cash"];

const SAVINGS: Record<SavingsKind, { type: AccountType; name: string }> = {
  "401k": { type: "401k", name: "401(k) and IRA" },
  roth: { type: "RothIRA", name: "Roth" },
  brokerage: { type: "AfterTax", name: "Brokerage" },
  cash: { type: "CashBalance", name: "Cash" },
};

/** The oldest age a first plan runs to, or five years more for someone already close to it. */
const PLAN_UNTIL = 95;
const BENEFIT_AGE = 67;

function firstAccount(kind: SavingsKind, balance: number, id = "savings"): DefinedContributionAccount {
  const { type, name } = SAVINGS[kind];
  const deferred = type === "401k";
  return {
    id,
    accountType: type,
    accountName: name,
    owner: "me",
    startingBalance: balance,
    costBasis: balance,
    growthRateMode: "planDefault",
    bondAllocationMode: "planDefault",
    allowWithdrawals: deferred ? "afterQualifiedAge" : "always",
    ...(deferred ? { qualifiedWithdrawalAge: 59.5, earlyWithdrawalPenaltyRate: 10 } : {}),
    displayAsLiquid: "always",
    earlyWithdrawalPenaltyEnabled: deferred,
    isRoth: type === "RothIRA",
    allowRothConversion: deferred,
    seppEnabled: false,
    rmdType: deferred ? "own" : "none",
  };
}

/** A whole plan from five answers. Everything it had to fill in is listed in `settings.guesses`. */
export function planFromAnswers(answers: FirstAnswers, year: number, name = "My first plan"): PlanData {
  const { age, partnerAge, yearlyPay, retirementAge } = answers;
  const working = age < retirementAge;
  const people = partnerAge === undefined
    ? [{ owner: "me" as const, age, pay: "Pay", benefit: "Social Security" }]
    : [
      { owner: "me" as const, age, pay: "Your pay", benefit: "Your Social Security" },
      { owner: "partner" as const, age: partnerAge, pay: "Your partner's pay", benefit: "Your partner's Social Security" },
    ];
  const pay = yearlyPay / people.length;
  const common = { currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true } as const;

  const income: PlanData["income"] = [];
  if (working && yearlyPay > 0) {
    for (const person of people) {
      income.push({
        ...common, id: `pay-${person.owner}`, incomeType: "salary", name: person.pay, owner: person.owner,
        startYear: year, endEvent: person.owner === "partner" ? "partnerRetirement" : "retirement", amount: pay,
      });
      const amount = estimateSocialSecurity(pay, person.age + retirementAge - age, year);
      if (amount > 0) {
        income.push({
          ...common, id: `benefit-${person.owner}`, incomeType: "socialSecurity", name: person.benefit, owner: person.owner,
          startYear: year + Math.max(0, BENEFIT_AGE - person.age), amount, includeCOLA: true,
        });
      }
    }
  } else if (yearlyPay > 0) {
    income.push({ ...common, id: "income", incomeType: "pension", name: "Pension and other income", owner: "me", startYear: year, amount: yearlyPay });
  }

  let accounts: DefinedContributionAccount[];
  let fewerGuesses: boolean;
  if (answers.buckets === undefined) {
    accounts = [firstAccount(answers.savingsKind, answers.savings)];
    fewerGuesses = false;
  } else {
    accounts = BUCKET_ORDER
      .map((kind) => ({ kind, amount: Math.max(0, answers.buckets?.[kind] ?? 0) }))
      .filter(({ amount }) => amount > 0)
      .map(({ kind, amount }) => firstAccount(kind, amount, `savings-${kind}`));
    if (accounts.length === 0) accounts = [firstAccount("brokerage", 0, "savings-brokerage")];
    // Two or more kinds told us the split; one kind is still a guess.
    fewerGuesses = accounts.length >= 2;
  }

  const guesses: PlanGuess[] = [
    ...(working && yearlyPay > 0 ? ["socialSecurity" as const] : []),
    "returns",
    "spending",
    ...(fewerGuesses ? [] : ["accounts" as const]),
  ];

  const housing = answers.housing ?? "rent";
  const amount = (value: number | undefined): number => {
    const number = value ?? 0;
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  };
  const homeVal = amount(answers.homeValue);
  const loanBal = amount(answers.mortgageBalance);
  const loanPay = amount(answers.mortgagePayment);
  const hasMortgagePayment = housing === "mortgage" && loanBal > 0 && loanPay > 0;
  const livingMonthly = hasMortgagePayment ? Math.max(0, answers.monthlySpending - loanPay) : answers.monthlySpending;
  const retirementSpending = housing === "mortgage"
    ? Math.max(0, answers.monthlySpending - (loanBal > 0 ? loanPay : 0)) * 12
    : answers.monthlySpending * 12;

  const realAssets: PlanData["realAssets"] = [];
  const liabilities: PlanData["liabilities"] = [];
  if (housing === "mortgage" || housing === "owned") {
    if (homeVal > 0) {
      realAssets.push({
        id: "home",
        assetType: "house",
        name: "Home",
        purchaseYear: year,
        purchasePrice: homeVal,
        currentValue: homeVal,
        growthRate: 0.03,
        saleCostPercent: 6,
      });
    }
  }
  if (housing === "mortgage" && loanBal > 0) {
    liabilities.push({
      id: "mortgage",
      name: "Home loan",
      liabilityType: "mortgage",
      currentBalance: loanBal,
      interestRate: 0.06,
      monthlyPayment: loanPay,
      ...(homeVal > 0 ? { linkedAssetId: "home" } : {}),
      isPaidOff: false,
      interestIsTaxDeductible: true,
    });
  }

  return {
    settings: {
      name,
      currentYear: year,
      currentAge: age,
      ...(partnerAge === undefined ? {} : { partnerAge }),
      retirementAge,
      maxAge: Math.max(PLAN_UNTIL, age + 5),
      inflationRate: 0.03,
      investmentReturnMode: "fixed",
      expectedReturn: 0.07,
      stockAllocation: 0.6,
      bondAllocation: 0.4,
      withdrawalStrategy: "fixedPercent",
      retirementSpending,
      monteCarloRuns: 1000,
      filingStatus: partnerAge === undefined ? "single" : "marriedFilingJointly",
      surplus: "brokerage",
      guesses,
    },
    accounts,
    income,
    expenses: [{
      ...{ currencyMode: "todaysCurrency" as const, changeMode: "none" as const },
      id: "living", name: "Everyday living", category: "other", amount: livingMonthly * 12, startYear: year, isEssential: true,
    }],
    liabilities,
    realAssets,
    cashFlowPriorities: [],
  };
}
