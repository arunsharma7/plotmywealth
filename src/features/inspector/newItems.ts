import { v4 as uuidv4 } from "uuid";
import type { CashFlowPriority, DefinedContributionAccount, Expense, IncomeSource, Liability, PlanData, RealAsset } from "../../types";
import type { EditableItemType } from "../types";

export interface ItemOf {
  account: DefinedContributionAccount;
  income: IncomeSource;
  expense: Expense;
  asset: RealAsset;
  liability: Liability;
  flow: CashFlowPriority;
}

/** Where each kind lives in the plan. */
export const LIST = {
  account: "accounts", income: "income", expense: "expenses", asset: "realAssets", liability: "liabilities", flow: "cashFlowPriorities",
} as const satisfies Record<EditableItemType, keyof PlanData>;

/** New things start at zero, so that nothing made-up slips into the answer. */
export function newItem<K extends EditableItemType>(type: K, plan: PlanData): ItemOf[K] {
  const { currentYear } = plan.settings;
  const make: { [P in EditableItemType]: () => ItemOf[P] } = {
    account: () => ({
      id: uuidv4(), accountName: "", accountType: "401k", owner: "me", startingBalance: 0, costBasis: 0,
      growthRateMode: "planDefault", bondAllocationMode: "planDefault", allowWithdrawals: "afterQualifiedAge", qualifiedWithdrawalAge: 59.5,
      displayAsLiquid: "whenWithdrawalsAllowed", earlyWithdrawalPenaltyEnabled: true, earlyWithdrawalPenaltyRate: 10,
      isRoth: false, allowRothConversion: true, seppEnabled: false, rmdType: "own",
    }),
    income: () => ({
      id: uuidv4(), name: "", incomeType: "salary", owner: "me", startYear: currentYear, endEvent: "retirement", amount: 0,
      currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true,
    }),
    expense: () => ({
      id: uuidv4(), name: "", category: "other", amount: 0, currencyMode: "todaysCurrency", startYear: currentYear, changeMode: "none", isEssential: true,
    }),
    asset: () => ({
      id: uuidv4(), name: "Home", assetType: "house", purchaseYear: currentYear, purchasePrice: 0, currentValue: 0,
      growthRate: plan.settings.inflationRate, saleCostPercent: 6,
    }),
    liability: () => ({
      id: uuidv4(), name: "Home loan", liabilityType: "mortgage", currentBalance: 0, interestRate: 0.06, monthlyPayment: 0, isPaidOff: false,
      interestIsTaxDeductible: true,
    }),
    flow: () => ({
      id: uuidv4(), name: "", priority: plan.cashFlowPriorities.filter((rule) => rule.action !== "withdraw").length + 1, action: "saveToAccount",
      targetAccountId: plan.accounts[0]?.id ?? "", contributionType: "percentOfEarnings", contributionAmount: 0, startYear: currentYear,
      contributionsAreFixed: true, reduceEmployerContributionIfShort: false,
    }),
  };
  return make[type]();
}

/**
 * Older plans keep one Social Security benefit in their settings, which counts only while no income
 * of that kind exists. A partner's benefit joins it, so the first one becomes an income of its own.
 */
export function withNewItem(plan: PlanData, type: EditableItemType, item: ItemOf[EditableItemType]): PlanData {
  const list = LIST[type];
  const next = { ...plan, [list]: [...(plan[list] as unknown[]), item] } as PlanData;
  const { settings } = plan;
  const isPartnerBenefit = type === "income" && (item as IncomeSource).incomeType === "socialSecurity" && (item as IncomeSource).owner === "partner";
  if (!isPartnerBenefit || !settings.socialSecurityAmount || plan.income.some((entry) => entry.incomeType === "socialSecurity")) return next;
  const own: IncomeSource = {
    id: uuidv4(), name: "Your Social Security", incomeType: "socialSecurity", owner: "me", amount: settings.socialSecurityAmount,
    startYear: settings.currentYear + (settings.socialSecurityStartAge ?? 67) - settings.currentAge,
    currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true,
  };
  return { ...next, income: [...plan.income, own, item as IncomeSource] };
}
