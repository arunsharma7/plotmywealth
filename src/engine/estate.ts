import type { PlanData, YearlySnapshot } from "../types";
import { todayFactor } from "./display";
import { isAlone } from "./life";
import { preparePlan } from "./prepare";
import { moneyKind } from "./projection";
import { ruleGrowth, rulesFor, WASHINGTON_ESTATE, type Bracket } from "./rules";

/** The rate for heirs when the plan doesn't say: the 22% bracket. */
export const HEIR_TAX_RATE = 0.22;
/** Every estate that is over the exclusion is in the top bracket: https://www.irs.gov/instructions/i706 (read 2026-12-26) */
const FEDERAL_RATE = 0.4;

export interface Estate {
  /** Before the debts, which come off the total. */
  deferred: number;
  taxFree: number;
  taxable: number;
  things: number;
  debts: number;
  total: number;
  /** What heirs would pay to take the 401(k) and IRA out. */
  heirTax: number;
  heirRate: number;
  federalTax: number;
  /** An estate up to this size owes no federal tax. */
  federalLimit: number;
  stateTax: number;
  stateLimit: number | null;
  /** After every tax. */
  worth: number;
}

function onBrackets(brackets: readonly Bracket[], amount: number, scale: number): number {
  let tax = 0;
  let from = 0;
  for (const [upTo, rate] of brackets) {
    const to = upTo * scale;
    if (amount > from) tax += (Math.min(amount, to) - from) * rate;
    from = to;
  }
  return tax;
}

/** What is left in one year of the plan and who takes a part of it. `year` is in today's dollars, and so is the answer. */
export function estateOf(plan: PlanData, year: YearlySnapshot): Estate {
  const { settings } = plan;
  const of = { deferred: 0, taxFree: 0, taxable: 0, cash: year.unallocatedCash };
  for (const account of preparePlan(plan).accounts) of[moneyKind(account)] += year.accounts[account.id] ?? 0;
  const things = year.totalAssets - year.savings;
  const total = year.netWorth;

  const rules = rulesFor(year.year);
  const today = todayFactor(settings, year.year);
  // What the first of two leaves unused can pass to the other, when the family files for it.
  const people = settings.filingStatus === "marriedFilingJointly" && !isAlone(settings, year.age) ? 2 : 1;
  const federalLimit = rules.estate.exclusion * people * ruleGrowth(rules, year.year, settings.inflationRate) * today;
  // Washington's amounts don't rise with inflation, so they shrink in today's dollars.
  const stateLimit = settings.estate?.state === "WA" ? WASHINGTON_ESTATE.exclusion * today : null;
  const stateTax = stateLimit === null ? 0 : onBrackets(WASHINGTON_ESTATE.brackets, Math.max(0, total - stateLimit), today);
  // What the state takes comes off the estate first: line 3b of Form 706, same instructions.
  const federalTax = Math.max(0, total - stateTax - federalLimit) * FEDERAL_RATE;
  const heirRate = settings.estate?.heirTaxRate ?? HEIR_TAX_RATE;
  const heirTax = of.deferred * heirRate;

  return {
    deferred: of.deferred, taxFree: of.taxFree, taxable: of.taxable + of.cash, things, debts: year.totalLiabilities, total,
    heirTax, heirRate, federalTax, federalLimit, stateTax, stateLimit,
    worth: total - heirTax - federalTax - stateTax,
  };
}
