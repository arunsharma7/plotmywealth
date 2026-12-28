import type { PlanData } from "../types";
import { claimingAge, hasSocialSecurity, yearlySpendingTotal } from "./levers";
import { applyChanges } from "./versions";

export interface Nudge {
  label: string;
  plan: PlanData;
}

/** One input, moved a little each way. */
export interface Factor {
  id: "retire" | "spend" | "returns" | "claim" | "benefit" | "start" | "length";
  title: string;
  /** For the heading of the page: "{subject} matters most". */
  subject: string;
  worse: Nudge;
  /** Missing where only one way makes sense. */
  better?: Nudge;
  /** Whether the owner of the plan decides it. */
  yours: boolean;
}

const money = (value: number): string => `$${value.toLocaleString("en-US")}`;

/** The inputs worth testing for this plan. Each nudge changes one thing and leaves the rest. */
export function factorsOf(plan: PlanData): Factor[] {
  const { settings } = plan;
  const retirementAge = settings.retirementAge ?? 65;
  const factors: Factor[] = [];
  if (retirementAge - 2 > settings.currentAge) {
    const at = (age: number): Nudge => ({ label: `Retire at ${age}`, plan: applyChanges(plan, { retirementAge: age }) });
    factors.push({ id: "retire", title: "When you stop work", subject: "When you stop work", worse: at(retirementAge - 2), better: at(retirementAge + 2), yours: true });
  }
  const step = Math.round((yearlySpendingTotal(plan) * 0.1) / 500) * 500;
  if (step > 0) {
    factors.push({
      id: "spend", title: "Spending", subject: "What you spend", yours: true,
      worse: { label: `${money(step)} more a year`, plan: applyChanges(plan, { spending: step }) },
      better: { label: `${money(step)} less a year`, plan: applyChanges(plan, { spending: -step }) },
    });
  }
  const fee = (change: number): PlanData => ({ ...plan, settings: { ...settings, feeRate: (settings.feeRate ?? 0) + change } });
  factors.push({
    id: "returns", title: "Market returns", subject: "What markets return", yours: false,
    worse: { label: "0.5% lower a year", plan: fee(0.005) }, better: { label: "0.5% higher a year", plan: fee(-0.005) },
  });
  if (hasSocialSecurity(plan)) {
    const claim = claimingAge(plan);
    if (settings.currentAge < claim && settings.currentAge < 62) {
      const at = (age: number): Nudge => ({ label: `Claim at ${age}`, plan: applyChanges(plan, { claimingAge: age }) });
      factors.push({ id: "claim", title: "Social Security age", subject: "When you claim Social Security", worse: at(62), better: at(70), yours: true });
    }
    if (!settings.lowerSocialSecurity) {
      factors.push({
        id: "benefit", title: "Lower Social Security", subject: "What Social Security pays", yours: false,
        worse: { label: "83% paid from 2035, then less", plan: applyChanges(plan, { lowerSocialSecurity: true }) },
      });
    }
  }
  if (!settings.badStart) {
    factors.push({
      id: "start", title: "A bad first ten years", subject: "The first ten years of retirement", yours: false,
      worse: { label: "Like 1965 to 1974", plan: applyChanges(plan, { badStart: true }) },
    });
  }
  const until = (maxAge: number): Nudge => ({ label: `To ${maxAge}`, plan: { ...plan, settings: { ...settings, maxAge } } });
  if (settings.maxAge - 5 > Math.max(retirementAge, settings.currentAge)) {
    factors.push({ id: "length", title: "How long it must last", subject: "How long you live", worse: until(settings.maxAge + 5), better: until(settings.maxAge - 5), yours: false });
  }
  return factors;
}
