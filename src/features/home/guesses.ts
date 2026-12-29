import { preparePlan } from "../../engine";
import type { PlanData, PlanGuess } from "../../types";
import { formatPercent, roundCurrency } from "../../ui/charts";
import type { PageId } from "../pages";

export interface GuessLine {
  id: PlanGuess;
  title: string;
  meta: string;
  value: string;
  page: PageId;
}

/** What the app filled in for a first plan, the most important first. */
export function guessLines(plan: PlanData): GuessLine[] {
  const { settings } = plan;
  const benefits = preparePlan(plan).income.filter((item) => item.incomeType === "socialSecurity").reduce((sum, item) => sum + item.amount, 0);
  const real = settings.stockAllocation * (settings.expectedReturn ?? 0.07) + settings.bondAllocation * 0.04 - (settings.feeRate ?? 0) - settings.inflationRate;
  const lines: Record<PlanGuess, Omit<GuessLine, "id">> = {
    socialSecurity: {
      title: "Social Security from 67", meta: "Worked out from your pay. Your own figure is on ssa.gov",
      value: `${roundCurrency(benefits)} a year`, page: "income",
    },
    returns: {
      title: "Growth after inflation", meta: `${Math.round(settings.stockAllocation * 100)}% stocks and ${Math.round(settings.bondAllocation * 100)}% bonds, on average`,
      value: formatPercent(real), page: "assumptions",
    },
    spending: {
      title: "Spending after you stop", meta: "The same as now. Add what will end, such as a home loan, and what will start, such as health coverage",
      value: `${roundCurrency(plan.expenses.reduce((sum, item) => sum + item.amount, 0))} a year`, page: "spending",
    },
    accounts: {
      title: "All savings in one account", meta: "Money left over each year goes to a brokerage account. Split it up to get the tax right",
      value: `${plan.accounts.length}`, page: "accounts",
    },
  };
  return (settings.guesses ?? []).map((id) => ({ id, ...lines[id] }));
}
