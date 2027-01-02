import type { PlanData, YearlySnapshot } from "../types";
import { todayFactor } from "./display";
import { isAlone } from "./life";
import { preparePlan } from "./prepare";
import { moneyKind } from "./projection";
import { ruleGrowth, rulesFor, WASHINGTON_ESTATE } from "./rules";
import { bracketTax } from "./tax";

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

/** The federal limit of one person who dies in `year`, in the dollars of that year. */
function exclusionIn(year: number, inflationRate: number): number {
  const rules = rulesFor(year);
  return rules.estate.exclusion * ruleGrowth(rules, year, inflationRate);
}

/** What is left in one year of the plan and who takes a part of it. `year` is in today's dollars, and so is the answer. */
export function estateOf(plan: PlanData, year: YearlySnapshot): Estate {
  const { settings } = plan;
  const of = { deferred: 0, taxFree: 0, taxable: 0, cash: year.unallocatedCash };
  for (const account of preparePlan(plan).accounts) of[moneyKind(account)] += year.accounts[account.id] ?? 0;
  const things = year.totalAssets - year.savings;
  const total = year.netWorth;

  const today = todayFactor(settings, year.year);
  // What the first of two leaves unused passes to the other, when the family files for it. It is the limit of the year
  // of that death and doesn't rise after it: https://www.law.cornell.edu/cfr/text/26/20.2010-2 (read 2027-01-02)
  const couple = settings.filingStatus === "marriedFilingJointly";
  const firstDeath = settings.alone && isAlone(settings, year.age) ? settings.currentYear + settings.alone.age - settings.currentAge : year.year;
  const limits = exclusionIn(year.year, settings.inflationRate) + (couple ? exclusionIn(firstDeath, settings.inflationRate) : 0);
  const federalLimit = limits * today;
  // Washington's amounts don't rise with inflation, so they shrink in today's dollars.
  const stateLimit = settings.estate?.state === "WA" ? WASHINGTON_ESTATE.exclusion * today : null;
  // Washington doesn't tax land and things outside the state: its tax shrinks by their share of everything owned.
  // https://dor.wa.gov/taxes-rates/other-taxes/estate-tax/estate-tax-apportionment-out-state-property (read 2027-01-02)
  const inState = year.totalAssets > 0 ? 1 - (year.overseas ?? 0) / year.totalAssets : 1;
  const stateTax = stateLimit === null ? 0 : bracketTax(WASHINGTON_ESTATE.brackets, Math.max(0, total - stateLimit), today) * inState;
  // What the state takes comes off the estate first: line 3b of Form 706, same instructions.
  const overLimit = Math.max(0, total - stateTax - federalLimit);
  const federalTax = overLimit * FEDERAL_RATE;
  const heirRate = settings.estate?.heirTaxRate ?? HEIR_TAX_RATE;
  // Heirs take the federal estate tax on that money off their income: section 691(c),
  // https://www.law.cornell.edu/uscode/text/26/691 (read 2027-01-02). They don't inherit debts, so they never end below zero.
  const taxedTwice = Math.min(of.deferred, overLimit) * FEDERAL_RATE;
  const beforeHeirs = Math.max(0, total - federalTax - stateTax);
  const heirTax = Math.min(beforeHeirs, (of.deferred - taxedTwice) * heirRate);

  return {
    deferred: of.deferred, taxFree: of.taxFree, taxable: of.taxable + of.cash, things, debts: year.totalLiabilities, total,
    heirTax, heirRate, federalTax, federalLimit, stateTax, stateLimit,
    worth: beforeHeirs - heirTax,
  };
}
