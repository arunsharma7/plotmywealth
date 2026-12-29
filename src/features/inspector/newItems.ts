import { v4 as uuidv4 } from "uuid";
import { eventYear } from "../../engine";
import type { CashFlowPriority, DefinedContributionAccount, Expense, IncomeSource, Liability, PlanData, RealAsset } from "../../types";
import type { EditableItemType, ItemPreset } from "../types";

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
export function newItem<K extends EditableItemType>(type: K, plan: PlanData, preset?: ItemPreset): ItemOf[K] {
  const { currentYear, currentAge, maxAge } = plan.settings;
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
  const item = make[type]();
  if (type === "income" && (preset === "partTime" || preset === "windfall" || preset === "socialSecurity")) {
    const income = item as ItemOf["income"];
    if (preset === "partTime") {
      const retirementYear = eventYear("retirement", plan.settings);
      const lastYear = currentYear + Math.max(0, maxAge - currentAge);
      // Already retired: retirement is in the past, so the work starts now instead of in a year that has gone.
      if (retirementYear <= currentYear) {
        return {
          ...income, incomeType: "salary", name: "Part-time work", startEvent: undefined, startYear: currentYear,
          endEvent: undefined, endYear: Math.min(lastYear, currentYear + 4), amount: 0,
        } as ItemOf[K];
      }
      return {
        ...income, incomeType: "salary", name: "Part-time work", startEvent: "retirement", endEvent: undefined, endYear: Math.min(lastYear, retirementYear + 4), amount: 0,
      } as ItemOf[K];
    }
    if (preset === "windfall") {
      const year = Math.min(currentYear + Math.max(0, maxAge - currentAge), Math.max(currentYear + 5, eventYear("retirement", plan.settings)));
      return {
        ...income, incomeType: "other", name: "One-time windfall", startEvent: undefined, endEvent: undefined, startYear: year, endYear: year, isTaxable: false, amount: 0,
      } as ItemOf[K];
    }
    return {
      ...income, incomeType: "socialSecurity", name: "Social Security",
      startYear: Math.min(currentYear + Math.max(0, maxAge - currentAge), currentYear + Math.max(0, 67 - currentAge)),
      endEvent: undefined, endYear: undefined, includeCOLA: true, amount: 0,
    } as ItemOf[K];
  }
  if (type === "asset" && (preset === "overseasAsset" || preset === "futurePurchase")) {
    const asset = item as ItemOf["asset"];
    if (preset === "overseasAsset") {
      return {
        ...asset, assetType: "overseas", name: "Overseas property", purchaseYear: currentYear, purchasePrice: 0, currentValue: 0,
        growthRate: plan.settings.inflationRate, saleCostPercent: 0,
      } as ItemOf[K];
    }
    const lastPlanYear = currentYear + Math.max(0, maxAge - currentAge);
    const purchaseYear = currentAge >= maxAge
      ? currentYear
      : Math.min(lastPlanYear, Math.max(currentYear + 1, eventYear("retirement", plan.settings)));
    return {
      ...asset, assetType: "house", name: "Future home", purchaseYear, purchasePrice: 0, currentValue: 0,
      growthRate: plan.settings.inflationRate, saleCostPercent: 6,
    } as ItemOf[K];
  }
  if (type === "expense" && (preset === "medicalPhase" || preset === "oneTimeCost")) {
    const expense = item as ItemOf["expense"];
    if (preset === "medicalPhase") {
      return {
        ...expense, name: "Long-term care or medical phase", category: "healthcare",
        startYear: currentYear + Math.max(0, Math.min(maxAge, 85) - currentAge),
        endYear: currentYear + Math.max(0, Math.min(maxAge, 90) - currentAge),
        changeMode: "fixedGrowth", changeRate: 0.02, isEssential: true, amount: 0,
      } as ItemOf[K];
    }
    const year = currentYear + Math.max(0, Math.min(maxAge - currentAge, 5));
    return {
      ...expense, name: "One-time big cost", category: "other", startYear: year, endYear: year, isEssential: false, amount: 0,
    } as ItemOf[K];
  }
  return item;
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
