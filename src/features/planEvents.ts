import { isTaxDeferred, preparePlan, rmdStartAge } from "../engine";
import type { PlanData } from "../types";
import type { LifeEvent } from "../ui/charts";

/** The moments that shape a plan. Every chart shows the same ones under its age axis. */
export function planEvents(original: PlanData): LifeEvent[] {
  const plan = preparePlan(original);
  const { settings } = plan;
  const ageIn = (year: number): number => settings.currentAge + year - settings.currentYear;
  const events: LifeEvent[] = [];

  const retirementAge = settings.retirementAge ?? 65;
  if (retirementAge > settings.currentAge) events.push({ age: retirementAge, label: "Retire" });
  if (settings.partnerAge !== undefined && settings.partnerRetirementAge !== undefined) {
    const partnerRetiresAtYourAge = settings.currentAge + (settings.partnerRetirementAge - settings.partnerAge);
    if (partnerRetiresAtYourAge > settings.currentAge && partnerRetiresAtYourAge !== retirementAge) {
      events.push({ age: partnerRetiresAtYourAge, label: "Partner retires", short: "Partner" });
    }
  }
  if (settings.currentAge < 65) events.push({ age: 65, label: "Medicare" });
  for (const milestone of settings.milestones ?? []) {
    if (milestone.age > settings.currentAge && milestone.age <= settings.maxAge) {
      events.push({ age: milestone.age, label: milestone.name, short: milestone.name });
    }
  }

  const benefits = plan.income.filter((source) => source.incomeType === "socialSecurity");
  const start = benefits.length > 0
    ? Math.min(...benefits.map((source) => ageIn(source.startYear)))
    : settings.socialSecurityAmount ? settings.socialSecurityStartAge ?? 67 : null;
  if (start !== null && start >= settings.currentAge) {
    events.push({ age: start, label: "Social Security", short: "Soc. Sec." });
  }

  const required = rmdStartAge(settings.currentYear - settings.currentAge);
  if (required >= settings.currentAge && plan.accounts.some((account) => account.rmdType === "own" && isTaxDeferred(account))) {
    events.push({ age: required, label: "Required withdrawals", short: "Must withdraw" });
  }
  for (const asset of plan.realAssets) {
    const named = asset.name.trim() !== "";
    if (asset.purchaseYear > settings.currentYear) {
      events.push({ age: ageIn(asset.purchaseYear), label: named ? `Buy ${asset.name}` : "Buy", short: "Buy" });
    }
    const sellable = asset.assetType === "house" || asset.assetType === "overseas" || (asset.assetType === "other" && named);
    if (sellable && asset.sellYear && asset.sellYear >= settings.currentYear && asset.sellYear >= asset.purchaseYear) {
      const short = asset.assetType === "house" ? "Sell home" : asset.assetType === "overseas" ? "Sell overseas" : "Sell";
      const fallback = asset.assetType === "overseas" ? "Sell overseas property" : asset.assetType === "house" ? "Sell home" : "Sell";
      events.push({ age: ageIn(asset.sellYear), label: named ? `Sell ${asset.name}` : fallback, short });
    }
  }
  if (settings.abroad && settings.abroad.fromAge > settings.currentAge) events.push({ age: settings.abroad.fromAge, label: "Move abroad", short: "Move" });
  events.sort((a, b) => a.age - b.age);
  return events.filter((event) => event.age <= settings.maxAge);
}
