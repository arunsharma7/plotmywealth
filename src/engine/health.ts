import type { PlanSettings } from "../types";
import type { FilingStatus, TaxRules } from "./rules";

export function povertyLine(household: number, rules: TaxRules, growth: number): number {
  const { first, more } = rules.health.povertyLine;
  return (first + more * (Math.max(1, household) - 1)) * growth;
}

/** The highest income that still gets a credit: 400% of the poverty line. One dollar more, and it is gone. */
export function creditLimit(household: number, rules: TaxRules, growth: number): number {
  const steps = rules.health.creditSteps;
  return povertyLine(household, rules, growth) * steps[steps.length - 1][0];
}

/**
 * Share of income that a household is expected to pay for the reference plan, or null without a credit.
 * Under 100% of the poverty line there is mostly no credit, and Medicaid may take its place.
 */
export function expectedShare(income: number, line: number, rules: TaxRules): number | null {
  const level = income / line;
  if (level < 1) return null;
  let from = 0;
  for (const [upTo, low, high] of rules.health.creditSteps) {
    if (level < upTo || (level === upTo && upTo === 4)) {
      const progress = from === 0 ? 0 : (level - from) / (upTo - from);
      return low + (high - low) * progress;
    }
    from = upTo;
  }
  return null;
}

/** The yearly premium tax credit. `premium` is the full price of the reference (second-lowest silver) plan. */
export function premiumCredit(premium: number, income: number, household: number, rules: TaxRules, growth: number): number {
  const share = expectedShare(income, povertyLine(household, rules, growth), rules);
  return share === null ? 0 : Math.max(0, premium - share * income);
}

/** Medicare a year for one person: Part B, and what higher incomes pay on top for Part B and drug cover. */
export function medicarePremium(income: number, status: FilingStatus, rules: TaxRules, growth: number): number {
  const { partB, surcharges } = rules.health;
  // The top tier starts at its amount, and the others just above theirs.
  const extra = surcharges.findLast((step, index) => (index === surcharges.length - 1 ? income >= step.above[status] * growth : income > step.above[status] * growth));
  return (partB + (extra ? extra.partB + extra.partD : 0)) * 12 * growth;
}

/** What cover costs at one age against another, for example 1.1 for a tenth more. */
export function agePrice(age: number, against: number, rules: TaxRules): number {
  const { from, ratios } = rules.health.ageCurve;
  const at = (value: number): number => ratios[Math.max(0, Math.min(ratios.length - 1, Math.floor(value) - from))];
  return at(age) / at(against);
}

export interface CoverNeeds {
  /** Ages of the people who have to buy cover this year. */
  buying: number[];
  /** People on Medicare whose premium the plan works out. */
  onMedicare: number;
  household: number;
}

/**
 * The owner's age at which employer cover ends and the plan buys its own.
 * With `coverUntilBothRetire` on a joint plan, that is the later of the two retirements.
 */
export function healthCoverStartAge(settings: PlanSettings): number {
  const yourRetirementAge = settings.retirementAge ?? 65;
  if (
    settings.filingStatus === "marriedFilingJointly"
    && settings.health?.coverUntilBothRetire
    && settings.partnerAge !== undefined
    && settings.partnerRetirementAge !== undefined
  ) {
    const partnerRetiresAtYourAge = settings.currentAge + (settings.partnerRetirementAge - settings.partnerAge);
    return Math.max(yourRetirementAge, partnerRetiresAtYourAge);
  }
  return yourRetirementAge;
}

/** Who needs which cover. Before retirement an employer is assumed to pay. */
export function coverNeeds(settings: PlanSettings, age: number, partnerAge: number): CoverNeeds {
  const couple = settings.filingStatus === "marriedFilingJointly";
  const ages = couple ? [age, partnerAge] : [age];
  const retired = age >= healthCoverStartAge(settings);
  return {
    buying: retired && settings.health?.premium ? ages.filter((item) => item < 65) : [],
    onMedicare: settings.health?.medicare ? ages.filter((item) => item >= 65).length : 0,
    household: settings.health?.household ?? ages.length,
  };
}
