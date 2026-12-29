import { datedYears, eventYear } from "../../engine";
import type { AccountType, Expense, IncomeSource, PlanData, PlanSettings } from "../../types";
import { formatCompactCurrency, formatPercent, roundCurrency } from "../../ui/charts";
import type { PLAN_PAGES } from "../pages";

export const ACCOUNT_LABELS: Record<AccountType, string> = {
  "401k": "401(k) or similar", IRA: "Traditional IRA", RothIRA: "Roth", AfterTax: "Brokerage", CashBalance: "Cash", RRSP: "RRSP (Canada)", TFSA: "TFSA (Canada)",
};

export const INCOME_LABELS: Record<IncomeSource["incomeType"], string> = {
  salary: "Pay", socialSecurity: "Social Security", pension: "Pension", rentalIncome: "Rent you receive", annuity: "Annuity", other: "Other",
};

type Dated = Pick<IncomeSource | Expense, "startYear" | "endYear" | "startEvent" | "endEvent" | "startMilestoneId" | "endMilestoneId"> & { owner?: "me" | "partner" };

/** When something runs, in words: "Now until you retire", "2031 to 2034". */
export function whenLabel(item: Dated, settings: PlanSettings): string {
  const { startYear, endYear } = datedYears(item, settings);
  const startMilestone = item.startMilestoneId === undefined ? undefined : settings.milestones?.find((milestone) => milestone.id === item.startMilestoneId);
  const endMilestone = item.endMilestoneId === undefined ? undefined : settings.milestones?.find((milestone) => milestone.id === item.endMilestoneId);
  const start = startMilestone ? `From ${startMilestone.name}`
    : item.startEvent === "retirement" ? "From when you retire"
      : item.startEvent === "partnerRetirement" ? "From when your partner retires"
        : item.startEvent === "medicare" ? "From 65"
          : startYear <= settings.currentYear ? "Now" : `From ${startYear}`;
  if (endMilestone) return `${start} until ${endMilestone.name}`;
  if (item.endEvent === "retirement") return `${start} until you retire`;
  if (item.endEvent === "partnerRetirement") return `${start} until your partner retires`;
  if (item.endEvent === "medicare") return `${start} until 65`;
  if (endYear === undefined) return start === "Now" ? "Now to the end" : `${start}`;
  if (endYear < settings.currentYear) return `Ended in ${endYear}`;
  if (!item.startEvent && !item.endEvent && !startMilestone && !endMilestone && endYear === startYear && endYear >= settings.currentYear) {
    const partner = item.owner === "partner" && settings.partnerAge !== undefined;
    const baseAge = partner ? settings.partnerAge! : settings.currentAge;
    const age = baseAge + startYear - settings.currentYear;
    return partner ? `Once at partner's age ${age} (${startYear})` : `Once at age ${age} (${startYear})`;
  }
  return start === `From ${startYear}` ? `${startYear} to ${endYear}` : `${start} until ${endYear}`;
}

const isActive = (item: Dated, settings: PlanSettings): boolean => {
  const { startYear, endYear } = datedYears(item, settings);
  return startYear <= settings.currentYear && (endYear === undefined || endYear >= settings.currentYear);
};

/** What the items add up to in the plan's first year. */
export function amountNow(items: readonly (IncomeSource | Expense)[], settings: PlanSettings): number {
  return items.filter((item) => isActive(item, settings)).reduce((sum, item) => sum + item.amount, 0);
}

export const loanPaymentsNow = (plan: PlanData): number =>
  plan.liabilities.reduce((sum, loan) => sum + (loan.isPaidOff ? 0 : Math.min(loan.currentBalance, loan.monthlyPayment * 12)), 0);

/** What is owned today. Things planned for a later year are not counted yet. */
export const ownedValue = (plan: PlanData): number =>
  plan.realAssets.reduce((sum, item) => sum + (item.purchaseYear <= plan.settings.currentYear ? item.currentValue : 0), 0);
export const owedNow = (plan: PlanData): number => plan.liabilities.reduce((sum, item) => sum + (item.isPaidOff ? 0 : item.currentBalance), 0);
export const savedNow = (plan: PlanData): number => plan.accounts.reduce((sum, item) => sum + item.startingBalance, 0);

/** Average growth of the whole mix after fees and inflation. */
export function realReturn(settings: PlanSettings, bondReturn: number): number {
  return settings.stockAllocation * (settings.expectedReturn ?? 0.07) + settings.bondAllocation * bondReturn
    - (settings.feeRate ?? 0) - settings.inflationRate;
}

/** One line for each part of the plan, for its menu. */
export function partValue(page: (typeof PLAN_PAGES)[number], plan: PlanData, bondReturn: number): string {
  const { settings } = plan;
  switch (page) {
    case "plan": return `${formatCompactCurrency(savedNow(plan) + ownedValue(plan) - owedNow(plan))} today`;
    case "you": return `${settings.currentAge}${settings.partnerAge === undefined ? "" : ` and ${settings.partnerAge}`}, to ${settings.maxAge}`;
    case "income": return `${roundCurrency(amountNow(plan.income, settings))} a year`;
    case "spending": return `${roundCurrency(amountNow(plan.expenses, settings) + loanPaymentsNow(plan))} a year`;
    case "accounts": return formatCompactCurrency(savedNow(plan));
    case "property": return plan.realAssets.length + plan.liabilities.length === 0 ? "Nothing yet" : `${formatCompactCurrency(ownedValue(plan) - owedNow(plan))} net`;
    case "saving": return plan.cashFlowPriorities.length === 0 ? "No rules yet" : `${plan.cashFlowPriorities.length} ${plan.cashFlowPriorities.length === 1 ? "rule" : "rules"}`;
    case "assumptions": return `${formatPercent(realReturn(settings, bondReturn))} after inflation`;
    case "abroad": return settings.abroad ? `${settings.abroad.country || "Abroad"} from ${settings.abroad.fromAge}` : "Not in the plan";
    case "milestones": return `Retire in ${eventYear("retirement", settings)}`;
  }
}
