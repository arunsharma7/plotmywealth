import { describe, expect, it } from "vitest";
import type { PlanData } from "../../types";
import { applyChanges, describeChanges, estateOf, getDefaultPlan, runRealMarketSimulation, runProjection, snapshotsToday, taxStillOwed } from "../index";

const today = (plan: PlanData) => snapshotsToday(runProjection(plan), plan.settings);
const at = (plan: PlanData, age: number) => today(plan).find((year) => year.age === age)!;
const withSettings = (settings: Partial<PlanData["settings"]>): PlanData => {
  const plan = getDefaultPlan();
  return { ...plan, settings: { ...plan.settings, ...settings } };
};

describe("life abroad", () => {
  const abroad = { country: "Portugal", fromAge: 66, livingCost: 0.8, extraTax: 0.1 };

  it("changes nothing before the move, and spending after it", () => {
    const home = getDefaultPlan();
    const away = withSettings({ abroad });
    expect(at(away, 65)).toEqual(at(home, 65));
    expect(at(away, 66).expenses).toBeCloseTo(at(home, 66).expenses * 0.8, 6);
  });

  it("adds its tax to US tax on all income, and pays it from savings", () => {
    const year = at(withSettings({ abroad }), 70);
    expect(year.taxParts.abroad).toBeCloseTo(year.creditIncome * 0.1, 6);
    const { income, gains, payroll, state, penalty, abroad: there } = year.taxParts;
    expect(year.taxes).toBeCloseTo(income + gains + payroll + state + penalty + there, 6);
    expect(year.income + year.withdrawals + year.shortfall).toBeCloseTo(year.expenses + year.loanPayments + year.taxes + year.contributions + year.leftover, 4);
  });

  it("counts the tax there on savings that are left at the end, too", () => {
    const [free, taxed] = [0, 0.1].map((extraTax) => {
      const plan = withSettings({ abroad: { ...abroad, extraTax } });
      // The same savings on the last day, so that only the tax on them differs.
      const last = runProjection(withSettings({ abroad: { ...abroad, extraTax: 0 } })).at(-1)!;
      return { owed: taxStillOwed(plan, { ...last, accounts: { ...last.accounts }, unrealizedGains: 100_000 }), last };
    });
    expect(taxed.owed.gains - free.owed.gains).toBeCloseTo(10_000, 4);
    expect(taxed.owed.deferred).toBeGreaterThanOrEqual(free.owed.deferred);
  });

  it("costs more every year when the dollar loses value", () => {
    const weak = withSettings({ abroad: { ...abroad, dollarChange: -0.01 } });
    const steady = withSettings({ abroad });
    expect(at(weak, 70).expenses / at(steady, 70).expenses).toBeCloseTo(1 / 0.99 ** 35, 6);
  });

  it("ends state tax and the US health credit, unless the state keeps taxing", () => {
    const base = { stateTaxRate: 0.05, health: { premium: 10_000 }, abroad: { ...abroad, fromAge: 62 } };
    const moved = at(withSettings(base), 62);
    expect(moved.health.credit).toBe(0);
    expect(moved.taxParts.state).toBe(0);
    expect(at(withSettings({ ...base, abroad: { ...base.abroad, keepsStateTax: true } }), 80).taxParts.state).toBeGreaterThan(0);
  });
});

describe("health coverage abroad", () => {
  const couple = { currentAge: 58, partnerAge: 58, retirementAge: 58, filingStatus: "marriedFilingJointly", health: { premium: 18_000 } } as const;
  const untouched = { country: "", fromAge: 58, livingCost: 1, extraTax: 0 };
  const cover = (plan: PlanData, age: number) => at(plan, age).health;

  it("costs the full US price until someone fills in another one", () => {
    const home = withSettings(couple);
    const away = withSettings({ ...couple, abroad: untouched });
    for (const age of [58, 60, 64]) {
      expect(cover(away, age).premium).toBeCloseTo(cover(home, age).premium, 6);
      expect(cover(away, age).premium).toBeGreaterThan(30_000);
      expect(cover(away, age).credit).toBe(0);
    }
    expect(cover(away, 65).premium).toBe(0);
  });

  it("never makes a plan look better by itself", () => {
    const low = { ...couple, stateTaxRate: undefined };
    const left = (settings: Partial<PlanData["settings"]>) => {
      const years = today(withSettings(settings));
      return years.at(-1)!.savings - years.reduce((sum, year) => sum + year.shortfall, 0);
    };
    expect(left({ ...low, abroad: untouched })).toBeLessThanOrEqual(left(low));
    // Without a price for health coverage or state tax, nothing at all changes.
    const bare = { ...couple, health: undefined };
    expect(today(withSettings({ ...bare, abroad: untouched }))).toEqual(today(withSettings(bare)));
  });

  it("uses the price there, before 65 and from 65", () => {
    const plan = withSettings({ ...couple, abroad: { ...untouched, healthCost: 5000, healthFrom65: 3000 } });
    expect(cover(plan, 58).premium).toBeCloseTo(10_000, 6);
    expect(cover(plan, 70).premium).toBeCloseTo(6000, 6);
    expect(cover(plan, 70).medicare).toBe(0);
  });
});

describe("living on alone", () => {
  const alone = { age: 70, spendingShare: 0.75 };

  it("keeps the larger Social Security payment, and drops a partner's other income", () => {
    const plan = getDefaultPlan();
    const base = { startYear: plan.settings.currentYear, currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true } as const;
    plan.income = [
      { ...base, id: "a", name: "Mine", incomeType: "socialSecurity", owner: "me", amount: 20_000 },
      { ...base, id: "b", name: "Theirs", incomeType: "socialSecurity", owner: "partner", amount: 30_000 },
      { ...base, id: "c", name: "Pension", incomeType: "pension", owner: "partner", amount: 12_000 },
    ];
    const without = applyChanges(plan, { alone });
    expect(at(without, 69).income).toBeCloseTo(62_000, 6);
    expect(at(without, 70).income).toBeCloseTo(30_000, 6);
    expect(at(without, 70).expenses).toBeCloseTo(at(plan, 70).expenses * 0.75, 6);
  });

  it("keeps two thirds of one amount for both", () => {
    const plan = withSettings({ alone });
    expect(at(plan, 70).socialSecurity).toBeCloseTo((getDefaultPlan().settings.socialSecurityAmount! * 2) / 3, 6);
  });

  it("uses single brackets, so the same income costs more tax", () => {
    const same = { ...alone, spendingShare: 1 };
    const pension = { id: "p", name: "Pension", incomeType: "pension", owner: "me", amount: 90_000, startYear: 2030, currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true } as const;
    const plan = { ...getDefaultPlan(), income: [pension] };
    expect(at(applyChanges(plan, { alone: same }), 71).taxes).toBeGreaterThan(at(plan, 71).taxes);
  });

  it("has a name as a version, and works in the simulations", () => {
    expect(describeChanges({ alone })).toEqual(["Live on without your partner from 70"]);
    expect(runRealMarketSimulation(applyChanges(getDefaultPlan(), { alone }), 20).years).toHaveLength(61);
  });
});

describe("the estate", () => {
  /** A year that holds exactly this much, in the plan's first year of 2027. */
  const estate = (size: number, settings: Partial<PlanData["settings"]> = {}) => {
    const plan = withSettings({ currentYear: 2027, filingStatus: "single", ...settings });
    const year = { ...today(plan)[0], accounts: { "401k": size / 2 }, unallocatedCash: size / 2, savings: size, totalAssets: size, totalLiabilities: 0, netWorth: size };
    return estateOf(plan, year);
  };

  it("adds up, and counts the income tax of heirs", () => {
    const result = estate(1_000_000);
    expect(result.deferred + result.taxFree + result.taxable + result.things - result.debts).toBe(result.total);
    expect(result.heirTax).toBeCloseTo(110_000, 6);
    expect(result.federalTax).toBe(0);
    expect(result.worth).toBeCloseTo(890_000, 6);
  });

  it("taxes what is above the federal limit at 40%, and doubles the limit for two", () => {
    expect(estate(16_480_000).federalTax).toBeCloseTo(400_000, 4);
    expect(estate(16_480_000, { filingStatus: "marriedFilingJointly" }).federalTax).toBe(0);
  });

  it("follows Washington's own table", () => {
    // 10% of the first million over the limit, and 14% of the next half million.
    expect(estate(4_500_000, { estate: { state: "WA" } }).stateTax).toBeCloseTo(170_000, 4);
    expect(estate(2_900_000, { estate: { state: "WA" } }).stateTax).toBe(0);
  });

  it("takes the state's tax off before the federal one", () => {
    // Washington: 1,490,000 on the first nine million over its limit, and 20% of the other 6,480,000.
    const both = estate(18_480_000, { estate: { state: "WA" } });
    expect(both.stateTax).toBeCloseTo(2_786_000, 4);
    expect(both.federalTax).toBeCloseTo((18_480_000 - 2_786_000 - 15_480_000) * 0.4, 4);
  });

  it("matches the last year of a plan", () => {
    const plan = getDefaultPlan();
    const last = today(plan).at(-1)!;
    const result = estateOf(plan, last);
    expect(result.deferred + result.taxFree + result.taxable + result.things - result.debts).toBeCloseTo(last.netWorth, 4);
  });
});
