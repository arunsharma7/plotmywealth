import type { LifeAbroad, PlanData, PlanSettings } from "../types";

/** What is left of one Social Security amount for two people: a worker's benefit without the half that a spouse adds. */
const SURVIVOR_SHARE = 2 / 3;

export const isAbroad = (settings: PlanSettings, age: number): boolean => settings.abroad !== undefined && age >= settings.abroad.fromAge;
export const isAlone = (settings: PlanSettings, age: number): boolean => settings.alone !== undefined && age >= settings.alone.age;

/** What a dollar of spending turns into abroad, with the drift of the dollar since the first year of the plan. */
export function abroadCost(abroad: LifeAbroad, yearsFromNow: number): number {
  return abroad.livingCost / Math.pow(1 + (abroad.dollarChange ?? 0), yearsFromNow);
}

/** Life after one of two people has died: single brackets, one Social Security payment and lower spending. */
function livingAlone(plan: PlanData, year: number, spendingShare: number): PlanData {
  const { settings } = plan;
  // A survivor keeps the larger of the two payments: https://www.ssa.gov/pubs/EN-05-10084.pdf (read 2026-12-26)
  const benefits = plan.income.filter((item) => item.incomeType === "socialSecurity" && item.startYear <= year);
  const kept = benefits.toSorted((a, b) => b.amount - a.amount)[0];
  return {
    ...plan,
    settings: {
      ...settings,
      filingStatus: "single",
      partnerAge: undefined,
      ...(settings.socialSecurityAmount && settings.filingStatus === "marriedFilingJointly"
        ? { socialSecurityAmount: settings.socialSecurityAmount * SURVIVOR_SHARE } : {}),
      ...(settings.health?.household ? { health: { ...settings.health, household: Math.max(1, settings.health.household - 1) } } : {}),
    },
    income: plan.income.filter((item) => (item.incomeType === "socialSecurity" ? item === kept : item.owner !== "partner")),
    expenses: plan.expenses.map((item) => ({ ...item, amount: item.amount * spendingShare })),
  };
}

function livingAbroad(plan: PlanData, abroad: LifeAbroad, yearsFromNow: number): PlanData {
  const { settings } = plan;
  const cost = abroadCost(abroad, yearsFromNow);
  return {
    ...plan,
    settings: {
      ...settings,
      ...(abroad.keepsStateTax ? {} : { stateTaxRate: undefined }),
      // Cover still costs something. Without a price for it there, the full US price stands in.
      health: { ...settings.health, premium: abroad.healthCost ?? settings.health?.premium },
    },
    expenses: plan.expenses.map((item) => ({ ...item, amount: item.amount * cost })),
  };
}

/** The plan as it applies at one age, after a move abroad or the death of a partner. */
export function planAt(plan: PlanData, age: number): PlanData {
  const { settings } = plan;
  let next = plan;
  if (settings.alone && isAlone(settings, age)) next = livingAlone(next, settings.currentYear + age - settings.currentAge, settings.alone.spendingShare);
  if (settings.abroad && isAbroad(settings, age)) next = livingAbroad(next, settings.abroad, age - settings.currentAge);
  return next;
}
