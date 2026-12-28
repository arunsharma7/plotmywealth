import { RULES_2027 } from "./2027";
import type { TaxRules } from "./types";

export * from "./types";
export { RULES_2027 };
export { WASHINGTON_ESTATE } from "./washington";

/** Oldest first. Add a year as its own file; never edit a released one. */
const RULE_YEARS: readonly TaxRules[] = [RULES_2027];

/** The newest rules that are out for a year. Years before the first set use the first set. */
export function rulesFor(year: number): TaxRules {
  let found = RULE_YEARS[0];
  for (const rules of RULE_YEARS) if (rules.year <= year) found = rules;
  return found;
}

/** Future brackets are not known, so the last known ones are assumed to rise with inflation. */
export function ruleGrowth(rules: TaxRules, year: number, inflationRate: number): number {
  return Math.pow(1 + inflationRate, Math.max(0, year - rules.year));
}
