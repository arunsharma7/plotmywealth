import type { PlanData, YearlySnapshot } from "../types";
import { todayFactor } from "./display";
import { isAbroad, planAt } from "./life";
import { countOver65, isTaxDeferred, runProjection } from "./projection";
import { ruleGrowth, rulesFor } from "./rules";
import { taxBill } from "./tax";

/** What is left after the last year is taxed as if it came out in equal parts over this many years. */
export const DRAWN_OVER = 10;

export const deferredIn = (plan: PlanData, year: YearlySnapshot | undefined): number =>
  plan.accounts.filter(isTaxDeferred).reduce((sum, account) => sum + (year?.accounts[account.id] ?? 0), 0);

export interface TaxOwed {
  /** On what is left in a 401(k) or IRA. */
  deferred: number;
  /** On the growth in brokerage accounts, on top of that. */
  gains: number;
}

/**
 * The tax still owed on savings after the last year, in the dollars of that year. Every comparison of tax
 * moves uses this one measure. The 401(k) and IRA are taxed as income and brokerage growth as gains, both
 * on top of that year's Social Security and other income, and a Roth is free.
 * Life abroad or alone counts as it is in that year.
 */
export function taxStillOwed(plan: PlanData, last: YearlySnapshot): TaxOwed {
  const { settings } = planAt(plan, last.age);
  const abroadRate = isAbroad(settings, last.age) ? settings.abroad?.extraTax ?? 0 : 0;
  const rules = rulesFor(last.year);
  const partnerAge = settings.partnerAge === undefined ? last.age : last.age + settings.partnerAge - settings.currentAge;
  const taxOn = (drawn: number, gains: number): number => {
    const bill = taxBill({
      year: last.year, filingStatus: settings.filingStatus, wages: [], ordinary: last.income - last.socialSecurity + drawn, gains,
      socialSecurity: last.socialSecurity, over65: countOver65(settings, last.age, partnerAge), stateRate: settings.stateTaxRate ?? 0,
    }, rules, ruleGrowth(rules, last.year, settings.inflationRate));
    return bill.total + abroadRate * (bill.adjustedGross + last.socialSecurity - bill.taxableSocialSecurity);
  };
  const drawn = deferredIn(plan, last) / DRAWN_OVER;
  const withDrawn = taxOn(drawn, 0);
  return {
    deferred: (withDrawn - taxOn(0, 0)) * DRAWN_OVER,
    gains: (taxOn(drawn, last.unrealizedGains / DRAWN_OVER) - withDrawn) * DRAWN_OVER,
  };
}

/** The same for the plan as it stands, with average returns and in today's dollars. */
export function taxOwedAtEnd(plan: PlanData): TaxOwed {
  const last = runProjection(plan).at(-1)!;
  const owed = taxStillOwed(plan, last);
  const today = todayFactor(plan.settings, last.year);
  return { deferred: owed.deferred * today, gains: owed.gains * today };
}
