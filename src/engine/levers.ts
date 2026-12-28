import type { IncomeSource, PlanChanges, PlanData } from "../types";
import { datedYears, eventYear } from "./prepare";
import { applyChanges } from "./versions";

/**
 * Benefit at a claiming age as a share of the benefit at 67, for people born in 1960 or later.
 * https://www.ssa.gov/oact/quickcalc/early_late.html (read 2026-12-25)
 */
export function claimingFactor(age: number): number {
  const months = Math.round((Math.min(70, Math.max(62, age)) - 67) * 12);
  if (months >= 0) return 1 + (months / 12) * 0.08;
  const early = -months;
  return 1 - (Math.min(early, 36) * (5 / 9) + Math.max(0, early - 36) * (5 / 12)) / 100;
}

/** Moves retirement. Pay that ends when work ends moves with it. */
export function withRetirementAge(plan: PlanData, age: number): PlanData {
  const { settings } = plan;
  const oldAge = settings.retirementAge ?? 65;
  const years = age - oldAge;
  if (years === 0) return plan;
  const lastYear = settings.currentYear + oldAge - settings.currentAge;
  return {
    ...plan,
    settings: { ...settings, retirementAge: age },
    income: plan.income.map((source) =>
      source.incomeType === "salary" && !source.endEvent && source.endYear !== undefined && Math.abs(source.endYear - lastYear) <= 1
        ? { ...source, endYear: source.endYear + years }
        : source),
  };
}

/**
 * The yearly spending that a change works on: what is running in the first year of retirement, or
 * now for someone who has retired. A cost of a single year is left alone.
 */
function yearlySpending(plan: PlanData): PlanData["expenses"] {
  const { settings } = plan;
  const year = Math.max(settings.currentYear, eventYear("retirement", settings));
  const lasting = plan.expenses.filter((item) => {
    const { startYear, endYear } = datedYears(item, settings);
    return endYear === undefined || endYear > startYear;
  });
  const then = lasting.filter((item) => {
    const { startYear, endYear } = datedYears(item, settings);
    return startYear <= year && (endYear === undefined || endYear >= year);
  });
  return then.length > 0 ? then : lasting;
}

export function yearlySpendingTotal(plan: PlanData): number {
  return yearlySpending(plan).reduce((sum, item) => sum + item.amount, 0);
}

/** Changes flexible spending by an amount a year in today's dollars, then essentials for what is left. */
export function withLessSpending(plan: PlanData, amount: number): PlanData {
  const items = yearlySpending(plan);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (total <= 0) return plan;
  const flexible = items.filter((item) => !item.isEssential).reduce((sum, item) => sum + item.amount, 0);
  // More money is spent on extras. Without any, it goes to everything.
  const fromFlexible = flexible > 0 ? Math.min(amount, flexible) : 0;
  const fromEssential = Math.min(amount - fromFlexible, total - flexible);
  return {
    ...plan,
    expenses: plan.expenses.map((item) => {
      if (!items.includes(item)) return item;
      const pool = item.isEssential ? total - flexible : flexible;
      const cut = item.isEssential ? fromEssential : fromFlexible;
      return pool > 0 ? { ...item, amount: item.amount * (1 - cut / pool) } : item;
    }),
  };
}

/** Age at which someone in the plan starts this income. */
function startAge(source: IncomeSource, { settings }: PlanData): number {
  const age = source.owner === "partner" ? settings.partnerAge ?? settings.currentAge : settings.currentAge;
  return age + source.startYear - settings.currentYear;
}

/** When Social Security starts: the owner's own benefit first, then a partner's, then the figure in the settings. */
export function claimingAge(plan: PlanData): number {
  const benefits = plan.income.filter((source) => source.incomeType === "socialSecurity");
  const own = benefits.find((source) => source.owner === "me") ?? benefits[0];
  return own ? startAge(own, plan) : plan.settings.socialSecurityStartAge ?? 67;
}

/** Everyone in the plan claims at this age. A benefit that is already being paid stays as it is. */
export function withClaimingAge(plan: PlanData, age: number): PlanData {
  const { settings } = plan;
  const oldAge = settings.socialSecurityStartAge ?? 67;
  const change = claimingFactor(age) / claimingFactor(oldAge);
  return {
    ...plan,
    settings: {
      ...settings,
      socialSecurityStartAge: age,
      ...(settings.socialSecurityAmount ? { socialSecurityAmount: settings.socialSecurityAmount * change } : {}),
    },
    income: plan.income.map((source) => {
      if (source.incomeType !== "socialSecurity" || source.startYear <= settings.currentYear) return source;
      const from = startAge(source, plan);
      return { ...source, startYear: source.startYear + age - from, amount: source.amount * (claimingFactor(age) / claimingFactor(from)) };
    }),
  };
}

export function hasSocialSecurity(plan: PlanData): boolean {
  return Boolean(plan.settings.socialSecurityAmount)
    || plan.income.some((source) => source.incomeType === "socialSecurity");
}

export interface Lever {
  id: "work" | "spend" | "claim" | "work-less" | "spend-more";
  label: string;
  changes: PlanChanges;
  plan: PlanData;
}

/** Five percent of spending, rounded to a figure people would say. */
function spendingStep(plan: PlanData): number {
  return Math.round((yearlySpendingTotal(plan) * 0.05) / 500) * 500;
}

/** Changes that would make the money last longer, each on its own. */
export function saferLevers(plan: PlanData): Lever[] {
  const { settings } = plan;
  const retirementAge = settings.retirementAge ?? 65;
  const levers: Lever[] = [];
  const make = (lever: Omit<Lever, "plan">): Lever => ({ ...lever, plan: applyChanges(plan, lever.changes) });
  if (settings.currentAge < retirementAge) {
    const age = retirementAge + 2;
    levers.push(make({ id: "work", label: `Work until ${age}`, changes: { retirementAge: age } }));
  }
  const step = spendingStep(plan);
  if (step > 0) {
    levers.push(make({ id: "spend", label: `Spend $${step.toLocaleString("en-US")} less a year`, changes: { spending: -step } }));
  }
  const claimAge = claimingAge(plan);
  if (hasSocialSecurity(plan) && claimAge < 70 && settings.currentAge < claimAge) {
    levers.push(make({ id: "claim", label: "Claim Social Security at 70", changes: { claimingAge: 70 } }));
  }
  return levers;
}

/** What a plan with room to spare could pay for instead. */
export function roomLevers(plan: PlanData): Lever[] {
  const { settings } = plan;
  const retirementAge = settings.retirementAge ?? 65;
  const levers: Lever[] = [];
  const make = (lever: Omit<Lever, "plan">): Lever => ({ ...lever, plan: applyChanges(plan, lever.changes) });
  for (const years of [2, 5]) {
    const age = retirementAge - years;
    if (age > settings.currentAge) levers.push(make({ id: "work-less", label: `Retire at ${age}`, changes: { retirementAge: age } }));
  }
  const step = spendingStep(plan) * 4;
  if (step > 0) {
    levers.push(make({ id: "spend-more", label: `Spend $${step.toLocaleString("en-US")} more a year`, changes: { spending: step } }));
  }
  return levers;
}

/** From this success rate on, Home shows what the plan could afford and not how to save it. */
export const SECURE_RATE = 97;
