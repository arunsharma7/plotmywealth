import {
  coverNeeds, creditLimit, expectedShare, FIXED_RULES, isAbroad, isAlone, planAt, povertyLine, ruleGrowth, rulesFor, todayFactor, type TaxRules,
} from "../../engine";
import type { PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatCompactCurrency, formatFullCurrency, roundCurrency } from "../../ui/charts";

export interface TaxStep {
  id: string;
  label: string;
  value: string;
  total?: boolean;
}

/** What the amounts in a year's rules are multiplied by to read in today's dollars. */
export const realFactor = (settings: PlanSettings, year: number): number =>
  ruleGrowth(rulesFor(year), year, settings.inflationRate) * todayFactor(settings, year);

const minus = (value: number): string => `−${formatFullCurrency(value)}`;

/** How one year's tax adds up, line by line, in today's dollars. */
export function taxSteps(settings: PlanSettings, year: YearlySnapshot): TaxStep[] {
  const rules = rulesFor(year.year);
  const real = realFactor(settings, year.year);
  const taxable = year.taxableOrdinary + year.taxableGains;
  const steps: TaxStep[] = [
    { id: "income", label: "Income that is taxed", value: formatFullCurrency(year.adjustedGross) },
    { id: "deduction", label: year.age >= 65 && year.year <= FIXED_RULES.seniorDeduction.lastYear ? "Less deductions, with the extra from 65" : "Less the standard deduction", value: minus(year.adjustedGross - taxable) },
  ];
  let from = 0;
  for (const [limit, rate] of rules.income[isAlone(settings, year.age) ? "single" : settings.filingStatus]) {
    const to = limit * real;
    const slice = Math.min(year.taxableOrdinary, to) - from;
    if (slice <= 0.5) break;
    steps.push({ id: `rate-${rate}`, label: `${Math.round(rate * 100)}% of ${from === 0 ? "the first" : "the next"} ${formatFullCurrency(slice)}`, value: formatFullCurrency(slice * rate) });
    from = to;
  }
  const { gains, state, payroll, penalty, abroad } = year.taxParts;
  if (year.realizedGains > 0.5) steps.push({ id: "gains", label: `Tax on ${formatFullCurrency(year.realizedGains)} of gains and dividends`, value: formatFullCurrency(gains) });
  if (payroll > 0.5) steps.push({ id: "payroll", label: "Social Security and Medicare tax on pay", value: formatFullCurrency(payroll) });
  if (state > 0.5) steps.push({ id: "state", label: "State income tax", value: formatFullCurrency(state) });
  if (abroad > 0.5) steps.push({ id: "abroad", label: `Tax in ${settings.abroad?.country || "the other country"}`, value: formatFullCurrency(abroad) });
  if (penalty > 0.5) steps.push({ id: "penalty", label: "Penalty for taking a 401(k) out early", value: formatFullCurrency(penalty) });
  steps.push({ id: "total", label: "All tax for the year", value: formatFullCurrency(year.taxes), total: true });
  return steps;
}

/** "$41,000 more" or "$12,000 less", rounded, because the years ahead are a guess. */
export function moreOrLess(value: number): string {
  if (Math.abs(value) < 500) return "no difference";
  return `${roundCurrency(Math.abs(value))} ${value > 0 ? "more" : "less"}`;
}

export const signed = (value: number): string =>
  Math.abs(value) < 500 ? "$0" : `${value > 0 ? "+" : "−"}${formatCompactCurrency(Math.abs(value))}`;

export interface CoverYear {
  age: number;
  year: number;
  income: number;
  full: number;
  credit: number;
  pays: number;
  /** "abroad" is cover outside the US, which has no credit. */
  state: "credit" | "over" | "under" | "none" | "abroad";
  household: number;
  /** Income up to which there is a credit, and the poverty line, for that household in that year. */
  limit: number;
  line: number;
}

/** The years in which the plan buys its own cover. `snapshots` are in today's dollars. */
export function coverYears(plan: PlanData, snapshots: readonly YearlySnapshot[]): CoverYear[] {
  const { settings } = plan;
  return snapshots.filter((year) => year.health.premium > 0.5).map((year) => {
    const rules = rulesFor(year.year);
    const real = realFactor(settings, year.year);
    const { premium, credit } = year.health;
    // A household is one person smaller after a partner's death.
    const { household } = coverNeeds(planAt(plan, year.age).settings, year.age, year.age);
    const limit = creditLimit(household, rules, real);
    const line = povertyLine(household, rules, real);
    const state = isAbroad(settings, year.age) ? "abroad" : credit > 0.5 ? "credit"
      : year.creditIncome > limit ? "over"
        : year.creditIncome < line ? "under" : "none";
    return { age: year.age, year: year.year, income: year.creditIncome, full: premium, credit, pays: premium - credit, state, household, limit, line };
  });
}

/** What cover costs at an income, after the credit. Steps down to the full price at both ends. */
export function costAt(income: number, premium: number, line: number, rules: TaxRules): number {
  const share = expectedShare(income, line, rules);
  return share === null ? premium : Math.min(premium, share * income);
}
