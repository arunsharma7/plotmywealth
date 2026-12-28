import type { IncomeSource, PlanChanges, PlanData } from "../types";
import { BAD_START } from "./historical";
import { withClaimingAge, withLessSpending, withRetirementAge } from "./levers";
import { eventYear } from "./prepare";

/** An id that nothing in the list has yet, also when the same change is made twice. */
function freeId(wanted: string, items: readonly { id: string }[]): string {
  let id = wanted;
  for (let n = 2; items.some((item) => item.id === id); n++) id = `${wanted}-${n}`;
  return id;
}

/** The plan with these changes made. A version stores only its changes, so it follows every edit of the plan. */
export function applyChanges(plan: PlanData, changes: PlanChanges): PlanData {
  let next = plan;
  if (changes.retirementAge !== undefined) next = withRetirementAge(next, changes.retirementAge);
  if (changes.spending) next = withLessSpending(next, -changes.spending);
  if (changes.claimingAge !== undefined) next = withClaimingAge(next, changes.claimingAge);
  if (changes.trimExtras !== undefined) {
    const canShrink = changes.trimExtras;
    next = { ...next, expenses: next.expenses.map((item) => (item.isEssential ? item : { ...item, canShrink })) };
  }
  if (changes.oneCost) {
    const year = next.settings.currentYear + changes.oneCost.age - next.settings.currentAge;
    next = {
      ...next,
      expenses: [...next.expenses, {
        id: freeId(`cost-${year}`, next.expenses), name: "One big cost", category: "other", amount: changes.oneCost.amount,
        startYear: year, endYear: year, currencyMode: "todaysCurrency", changeMode: "none", isEssential: true,
      }],
    };
  }
  if (changes.partTime) {
    const start = Math.max(next.settings.currentYear, eventYear("retirement", next.settings));
    const job: IncomeSource = {
      id: freeId(`part-time-${start}`, next.income), name: "Part-time work", incomeType: "salary", owner: "me",
      amount: changes.partTime.amount, startYear: start, endYear: start + changes.partTime.years - 1,
      currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true,
    };
    next = { ...next, income: [...next.income, job] };
  }
  if (changes.alone) next = { ...next, settings: { ...next.settings, alone: changes.alone } };
  if (changes.money) next = { ...next, settings: { ...next.settings, ...changes.money } };
  const { badStart, lowerSocialSecurity } = changes;
  if (badStart !== undefined || lowerSocialSecurity !== undefined) {
    next = {
      ...next,
      settings: {
        ...next.settings,
        ...(badStart !== undefined ? { badStart } : {}),
        ...(lowerSocialSecurity !== undefined ? { lowerSocialSecurity } : {}),
      },
    };
  }
  return next;
}

export const isUnchanged = (changes: PlanChanges): boolean => Object.values(changes).every((value) => value === undefined || value === 0);

const money = (value: number): string => `$${Math.round(value).toLocaleString("en-US")}`;

/** Each change in a few words, for lists and tables. */
export function describeChanges(changes: PlanChanges): string[] {
  const { retirementAge, spending, claimingAge, trimExtras, oneCost, partTime, badStart, lowerSocialSecurity, alone, money: moves } = changes;
  const list: string[] = [];
  if (retirementAge !== undefined) list.push(`Retire at ${retirementAge}`);
  if (spending) list.push(`Spend ${money(Math.abs(spending))} ${spending > 0 ? "more" : "less"} a year`);
  if (claimingAge !== undefined) list.push(`Social Security from ${claimingAge}`);
  if (trimExtras !== undefined) list.push(trimExtras ? "Trim extras after bad markets" : "Never trim extras");
  if (oneCost) list.push(`${money(oneCost.amount)} once, at ${oneCost.age}`);
  if (partTime) list.push(`Earn ${money(partTime.amount)} a year for ${partTime.years} ${partTime.years === 1 ? "year" : "years"} after retiring`);
  if (badStart !== undefined) list.push(badStart ? `Retire into markets like ${BAD_START.from}` : "No bad start");
  if (lowerSocialSecurity !== undefined) list.push(lowerSocialSecurity ? "Lower Social Security from 2035" : "Full Social Security");
  if (alone) list.push(`Live on without your partner from ${alone.age}`);
  if (moves) {
    const { conversion, harvest, drawMix, drawOrder, spendShare } = moves;
    if (conversion) list.push(`Convert ${money(conversion.amount)} a year to Roth from ${conversion.fromAge} to ${conversion.toAge}`);
    if (harvest) list.push(`Take gains at the 0% rate from ${harvest.fromAge} to ${harvest.toAge}`);
    if (drawMix) list.push(`Take ${money(drawMix.amount)} a year from the 401(k) first, from ${drawMix.fromAge}`);
    if (drawOrder) list.push(drawOrder === "deferredFirst" ? "Use the 401(k) before the brokerage" : "Use the brokerage before the 401(k)");
    if (spendShare !== undefined) list.push(`Spend ${Number((spendShare * 100).toFixed(1))}% of savings a year`);
  }
  return list;
}

/** The plan as if the version had been the plan all along. The other versions stay. */
export function adoptVersion(plan: PlanData, id: string): PlanData {
  const version = plan.versions?.find((item) => item.id === id);
  if (!version) return plan;
  return { ...applyChanges(plan, version.changes), versions: plan.versions?.filter((item) => item.id !== id) };
}
