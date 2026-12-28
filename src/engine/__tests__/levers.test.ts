import { describe, expect, it } from "vitest";
import { getDefaultPlan } from "../defaults";
import { simulationToday, snapshotsToday } from "../display";
import { claimingFactor, roomLevers, saferLevers, withClaimingAge, withLessSpending, withRetirementAge } from "../levers";
import { runProjection } from "../projection";

describe("levers", () => {
  it.each([[62, 0.7], [63, 0.75], [64, 0.8], [65, 0.8667], [66, 0.9333], [67, 1], [68, 1.08], [70, 1.24], [75, 1.24]])(
    "claiming Social Security at %d pays %d of the full benefit", (age, share) => {
      expect(claimingFactor(age)).toBeCloseTo(share, 4);
    });

  it("moves pay that ends at retirement, and nothing else", () => {
    const plan = getDefaultPlan();
    const later = withRetirementAge(plan, 62);
    expect(later.settings.retirementAge).toBe(62);
    expect(later.income[0].endYear).toBe((plan.income[0].endYear ?? 0) + 2);
    expect(withRetirementAge(plan, 60)).toBe(plan);
  });

  it("cuts flexible spending before essentials", () => {
    const plan = getDefaultPlan();
    const total = (p: typeof plan) => p.expenses.reduce((sum, item) => sum + item.amount, 0);
    const some = withLessSpending(plan, 3000);
    expect(total(plan) - total(some)).toBeCloseTo(3000, 6);
    expect(some.expenses.find((item) => item.id === "housing")?.amount).toBe(24000);
    const more = withLessSpending(plan, 20000);
    expect(total(plan) - total(more)).toBeCloseTo(20000, 6);
    expect(more.expenses.find((item) => item.id === "discretionary")?.amount).toBe(0);
  });

  it("scales the benefit when the claiming age moves", () => {
    const plan = withClaimingAge(getDefaultPlan(), 70);
    expect(plan.settings).toMatchObject({ socialSecurityStartAge: 70, socialSecurityAmount: 37200 });
  });

  it("only offers changes that are still open", () => {
    expect(saferLevers(getDefaultPlan()).map((lever) => lever.id)).toEqual(["work", "spend", "claim"]);
    const retired = getDefaultPlan();
    retired.settings.currentAge = 71;
    expect(saferLevers(retired).map((lever) => lever.id)).toEqual(["spend"]);
  });
});

describe("a plan with room to spare", () => {
  it("is shown what it could afford", () => {
    const room = roomLevers(getDefaultPlan());
    expect(room.map((lever) => lever.label)).toEqual(["Retire at 58", "Retire at 55", "Spend $12,000 more a year"]);
    expect(room[2].plan.expenses.reduce((sum, item) => sum + item.amount, 0)).toBeCloseTo(58800 + 12000, 6);
  });
});

describe("today's dollars", () => {
  it("scales money and leaves ages, years and shares alone", () => {
    const { settings } = getDefaultPlan();
    const years = runProjection(getDefaultPlan());
    const last = snapshotsToday(years, settings).at(-1)!;
    const factor = 1.03 ** -60;
    expect(last.age).toBe(95);
    expect(last.year).toBe(settings.currentYear + 60);
    expect(last.savings).toBeCloseTo(years.at(-1)!.savings * factor, 4);
    expect(last.taxParts.income).toBeCloseTo(years.at(-1)!.taxParts.income * factor, 6);

    const year = { age: 95, year: settings.currentYear + 60, p10: 100, p25: 100, p50: 100, p75: 100, p90: 100, successRate: 80 };
    const result = simulationToday({ years: [year], runs: [{ failedAge: null, endSavings: 100 }] }, settings);
    expect(result.years[0]).toMatchObject({ age: 95, successRate: 80 });
    expect(result.years[0].p50).toBeCloseTo(100 * factor, 6);
    expect(result.runs[0].endSavings).toBeCloseTo(100 * factor, 6);
  });
});
