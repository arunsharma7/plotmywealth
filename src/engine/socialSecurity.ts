import { rulesFor } from "./rules";

/** Highest earning years that count: https://www.ssa.gov/oact/cola/Benefits.html (read 2026-12-25) */
const COUNTED_YEARS = 35;
/** The first working year that an estimate assumes. */
const FIRST_WORKING_AGE = 22;

/**
 * A rough yearly benefit at 67 for one person, in today's dollars. It assumes that they earned today's
 * pay, after wage growth, every year from 22 until they stop. A statement from ssa.gov is always better.
 */
export function estimateSocialSecurity(yearlyPay: number, stopAge: number, year: number): number {
  const { payroll, benefit } = rulesFor(year);
  const years = Math.min(COUNTED_YEARS, Math.max(0, stopAge - FIRST_WORKING_AGE));
  const monthly = Math.floor((Math.min(yearlyPay, payroll.wageBase) * years) / (COUNTED_YEARS * 12));
  const [first, second] = benefit.bends;
  const amount = 0.9 * Math.min(monthly, first)
    + 0.32 * Math.max(0, Math.min(monthly, second) - first)
    + 0.15 * Math.max(0, monthly - second);
  return Math.floor(amount) * 12;
}
