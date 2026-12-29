import { isTaxDeferred, rulesFor } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatFullCurrency, roundCurrency } from "../../ui/charts";
import type { EditableItemType } from "../types";

export interface Insight {
  id: string;
  title: string;
  body: string;
  go: { label: string; page: "plan" | "you" | "saving" | "spending" | "assumptions" | "health"; item?: { type: EditableItemType; id: string | null } };
}

/** Things in the plan that deserve a look, the most important first. `snapshots` are in today's dollars. */
export function planInsights(plan: PlanData, snapshots: readonly YearlySnapshot[], thisYear: number): Insight[] {
  const { settings } = plan;
  const found: Insight[] = [];

  if (settings.currentYear < thisYear) {
    found.push({
      id: "old-year",
      title: `This plan starts in ${settings.currentYear}`,
      body: `Update your age, the first year and your balances, so that it starts from where you are in ${thisYear}.`,
      go: { label: "Update the plan", page: "you" },
    });
  }

  const { limits } = rulesFor(settings.currentYear);
  const age = settings.currentAge;
  const plan401kLimit = limits.plan401k + (age >= 60 && age <= 63 ? limits.catchUp60 : age >= 50 ? limits.catchUp50 : 0);
  const pay = plan.income.filter((item) => item.incomeType !== "socialSecurity" && item.startYear <= settings.currentYear)
    .reduce((sum, item) => sum + item.amount, 0);
  for (const rule of plan.cashFlowPriorities) {
    const account = plan.accounts.find((item) => item.id === rule.targetAccountId);
    if (rule.action !== "saveToAccount" || account?.accountType !== "401k") continue;
    const amount = rule.contributionType.startsWith("percent") ? (pay * rule.contributionAmount) / 100 : rule.contributionAmount;
    if (amount <= plan401kLimit + 1) continue;
    found.push({
      id: `limit-${rule.id}`,
      title: "Your 401(k) saving is over the yearly limit",
      body: `“${rule.name}” saves about ${roundCurrency(amount)} a year. One person can put in up to ${formatFullCurrency(plan401kLimit)} in ${rulesFor(settings.currentYear).year}. The plan doesn't stop you, so its savings are a little too high.`,
      go: { label: "Change the amount", page: "saving", item: { type: "flow", id: rule.id } },
    });
  }

  const idle = snapshots.find((item) => item.age === (settings.retirementAge ?? 65));
  if (idle && idle.unallocatedCash > 25_000 && idle.unallocatedCash > idle.savings * 0.05) {
    found.push({
      id: "idle-cash",
      title: `${roundCurrency(idle.unallocatedCash)} would sit in cash by ${idle.age}`,
      body: "Money left over at the end of a year earns nothing in this plan. You can have it invested instead.",
      go: { label: "Invest what is left", page: "assumptions" },
    });
  }

  const retirementAge = settings.retirementAge ?? 65;
  if (retirementAge < 65 && age < 65 && !settings.health?.premium && !plan.expenses.some((item) => item.category === "healthcare")) {
    found.push({
      id: "health",
      title: "Who pays for health coverage until 65?",
      body: `You stop work ${65 - retirementAge} ${65 - retirementAge === 1 ? "year" : "years"} before Medicare starts, and the plan has no health spending. Put in what it would cost, and see whether a tax credit pays part of it.`,
      go: { label: "Add health coverage", page: "health" },
    });
  }

  if (!settings.stateTaxRate) {
    found.push({
      id: "state-tax",
      title: "State tax isn't counted yet",
      body: "Add your state's rate if it has an income tax. States without one need no change.",
      go: { label: "Add a rate", page: "assumptions" },
    });
  }

  if (settings.socialSecurityAmount && plan.accounts.some(isTaxDeferred)) {
    found.push({
      id: "social-security",
      title: "Check your Social Security figure",
      body: `The plan uses ${roundCurrency(settings.socialSecurityAmount)} a year from ${settings.socialSecurityStartAge ?? 67}. Your statement at ssa.gov has your own number.`,
      go: { label: "Change it", page: "assumptions" },
    });
  }
  return found.slice(0, 4);
}
