import type { PlanData } from "../../types";
import { recentErrors } from "../../ui/errorLog";

function countBy<T>(items: readonly T[], key: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return counts;
}

/** What helps to find a fault, without names, emails, ages or amounts. */
export function problemReport(plan: PlanData, page: string, signedIn: boolean): string {
  const { settings } = plan;
  return JSON.stringify({
    app: "Plot My Wealth",
    build: import.meta.env.VITE_BUILD ?? "unknown",
    made: new Date().toISOString(),
    page,
    signedIn,
    browser: navigator.userAgent,
    language: navigator.language,
    window: `${window.innerWidth} x ${window.innerHeight}`,
    fromHomeScreen: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
    plan: {
      years: settings.maxAge - settings.currentAge,
      retired: settings.currentAge >= (settings.retirementAge ?? 65),
      filingStatus: settings.filingStatus,
      withdrawalStrategy: settings.withdrawalStrategy,
      // Only which settings are in use, never what they are set to.
      settingsInUse: Object.entries(settings).filter(([, value]) => value !== undefined && value !== false).map(([key]) => key).sort(),
      accounts: countBy(plan.accounts, (item) => item.accountType),
      income: countBy(plan.income, (item) => item.incomeType),
      spending: countBy(plan.expenses, (item) => item.category),
      things: countBy(plan.realAssets, (item) => item.assetType),
      debts: countBy(plan.liabilities, (item) => item.liabilityType),
      rules: countBy(plan.cashFlowPriorities, (item) => item.action),
      versions: plan.versions?.length ?? 0,
    },
    errors: recentErrors(),
  }, null, 2);
}
