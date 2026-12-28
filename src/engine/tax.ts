import { FIXED_RULES, rulesFor, type Bracket, type FilingStatus, type TaxRules } from "./rules";

export type { FilingStatus } from "./rules";

export function bracketTax(brackets: readonly Bracket[], income: number, growth = 1): number {
  let tax = 0;
  let from = 0;
  for (const [upTo, rate] of brackets) {
    const to = upTo * growth;
    if (income <= from) break;
    tax += (Math.min(income, to) - from) * rate;
    from = to;
  }
  return tax;
}

/** Federal income tax on income after deductions, for the first set of rules unless told otherwise. */
export function computeFederalTax(
  taxableIncome: number,
  filingStatus: FilingStatus,
  rules: TaxRules = rulesFor(0),
  growth = 1,
): number {
  return bracketTax(rules.income[filingStatus], taxableIncome, growth);
}

/**
 * Part of a year's Social Security that counts as taxable income (IRS Publication 915, Worksheet 1).
 * The dollar amounts are fixed in law and are not adjusted for inflation.
 * https://www.irs.gov/pub/irs-pdf/p915.pdf
 */
export function taxableSocialSecurity(
  benefits: number,
  otherIncome: number,
  filingStatus: FilingStatus,
): number {
  const joint = filingStatus === "marriedFilingJointly";
  const overBase = otherIncome + benefits * 0.5 - (joint ? 32000 : 25000);
  if (benefits <= 0 || overBase <= 0) return 0;

  const secondTier = joint ? 12000 : 9000;
  const lower = Math.min(benefits * 0.5, Math.min(overBase, secondTier) * 0.5);
  const upper = Math.max(0, overBase - secondTier) * 0.85;
  return Math.min(lower + upper, benefits * 0.85);
}

export interface TaxInput {
  /** The calendar year, for rules that end. */
  year: number;
  filingStatus: FilingStatus;
  /** Wages of each person, before any 401(k) saving. Only used for payroll tax. */
  wages: readonly number[];
  /** Wages, pensions and withdrawals taxed at normal rates, after 401(k) saving. No Social Security. */
  ordinary: number;
  /** Long-term gains and qualified dividends. */
  gains: number;
  socialSecurity: number;
  /** People on the return who are 65 or older. */
  over65: number;
  /** One flat rate that the user enters. */
  stateRate: number;
}

export interface TaxBill {
  /** Federal tax on normal income. */
  income: number;
  /** Federal tax on gains, with the 3.8% net investment income tax. */
  gains: number;
  payroll: number;
  state: number;
  total: number;
  taxableSocialSecurity: number;
  adjustedGross: number;
  /** Normal income after the standard deduction. This is what fills the brackets. */
  taxableOrdinary: number;
  /** Gains after what is left of the standard deduction. */
  taxableGains: number;
}

/** The extra deduction of 2025 to 2028 for `people` of 65 or older, at this adjusted gross income. */
export function seniorDeduction(status: FilingStatus, people: number, adjustedGross: number, year: number): number {
  const { amount, from, rate, lastYear } = FIXED_RULES.seniorDeduction;
  if (year > lastYear) return 0;
  return people * Math.max(0, amount - rate * Math.max(0, adjustedGross - from[status]));
}

/** The standard deduction of a return, with the extra for people of 65 or older. */
export function standardDeduction(status: FilingStatus, over65: number, rules: TaxRules, growth: number): number {
  return (rules.standardDeduction[status] + rules.extraDeduction65[status] * over65) * growth;
}

export function taxBill(input: TaxInput, rules: TaxRules, growth: number): TaxBill {
  const { filingStatus, gains } = input;
  const ordinary = Math.max(0, input.ordinary);
  const benefits = taxableSocialSecurity(input.socialSecurity, ordinary + gains, filingStatus);
  const adjustedGross = ordinary + gains + benefits;

  const standard = standardDeduction(filingStatus, input.over65, rules, growth);
  const deduction = standard + seniorDeduction(filingStatus, input.over65, adjustedGross, input.year);
  const taxableOrdinary = Math.max(0, ordinary + benefits - deduction);
  const taxableGains = Math.max(0, Math.min(gains, adjustedGross - deduction));

  // Gains sit on top of normal income and fill the 0%, 15% and 20% bands from there.
  const [zero, fifteen] = rules.gains[filingStatus];
  const top = taxableOrdinary + taxableGains;
  const above = (limit: number): number => Math.max(0, top - Math.max(taxableOrdinary, limit * growth));
  const over = Math.max(0, adjustedGross - FIXED_RULES.surtaxFrom[filingStatus]);
  const gainsTax = above(zero) * 0.15 + above(fifteen) * 0.05 + Math.min(gains, over) * FIXED_RULES.netInvestmentRate;

  let payroll = 0;
  let allWages = 0;
  for (const wage of input.wages) {
    allWages += wage;
    payroll += Math.min(wage, rules.payroll.wageBase * growth) * rules.payroll.socialSecurityRate;
  }
  payroll += allWages * rules.payroll.medicareRate;
  payroll += Math.max(0, allWages - FIXED_RULES.surtaxFrom[filingStatus]) * FIXED_RULES.extraMedicareRate;

  const income = bracketTax(rules.income[filingStatus], taxableOrdinary, growth);
  // Most states don't tax Social Security, so the flat rate leaves it out. They don't know the extra deduction either.
  const state = Math.max(0, Math.max(0, adjustedGross - standard) - benefits) * input.stateRate;

  return {
    income, gains: gainsTax, payroll, state,
    total: income + gainsTax + payroll + state,
    taxableSocialSecurity: benefits, adjustedGross, taxableOrdinary, taxableGains,
  };
}
