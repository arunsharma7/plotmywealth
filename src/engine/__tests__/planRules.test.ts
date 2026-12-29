import { describe, expect, it } from "vitest";
import type { Expense, Liability, PlanData, PlanSettings, RealAsset } from "../../types";
import { getDefaultPlan } from "../defaults";
import { planFromAnswers } from "../firstPlan";
import { saleOf } from "../homeSale";
import { withRetirementAge } from "../levers";
import { runRealMarketSimulation } from "../realMarkets";
import { LEFTOVER_ACCOUNT_ID } from "../prepare";
import { runProjection, simulatePlan } from "../projection";
import { estimateSocialSecurity } from "../socialSecurity";

/** A retired person with cash, no growth, no inflation and no tax, so every figure can be checked by hand. */
function plain(settings: Partial<PlanSettings> = {}, rest: Partial<PlanData> = {}): PlanData {
  const base = getDefaultPlan();
  return {
    ...base,
    settings: {
      ...base.settings, currentYear: 2027, currentAge: 65, retirementAge: 65, maxAge: 70, inflationRate: 0,
      expectedReturn: 0, stockAllocation: 1, bondAllocation: 0, socialSecurityAmount: 0, surplus: undefined, ...settings,
    },
    accounts: [cash(100_000)], income: [], expenses: [], liabilities: [], realAssets: [], cashFlowPriorities: [], ...rest,
  };
}
const cash = (balance: number) => ({ ...planFromAnswers({ age: 65, yearlyPay: 0, monthlySpending: 0, savings: balance, savingsKind: "cash", retirementAge: 60 }, 2027).accounts[0], id: "cash" });
const spend = (amount: number, more: Partial<Expense> = {}): Expense => ({
  id: `e${amount}`, name: "Spending", category: "other", amount, currencyMode: "todaysCurrency", startYear: 2027, changeMode: "none", isEssential: true, ...more,
});
const house = (more: Partial<RealAsset> = {}): RealAsset => ({
  id: "house", assetType: "house", name: "Home", purchaseYear: 2000, purchasePrice: 300_000, currentValue: 500_000, growthRate: 0, ...more,
});
const mortgage = (balance: number, more: Partial<Liability> = {}): Liability => ({
  id: "loan", name: "Mortgage", liabilityType: "mortgage", currentBalance: balance, interestRate: 0, monthlyPayment: 1_000, isPaidOff: false, interestIsTaxDeductible: true, ...more,
});

describe("dates that follow an event", () => {
  const plan = plain({ currentAge: 60, retirementAge: 63, maxAge: 68 }, {
    expenses: [spend(1_000, { endEvent: "retirement" }), spend(3_000, { startEvent: "retirement", endEvent: "medicare" })],
  });
  it("become years, and move with retirement", () => {
    expect(runProjection(plan).map((year) => year.expenses)).toEqual([1_000, 1_000, 1_000, 3_000, 3_000, 0, 0, 0, 0]);
    expect(runProjection(withRetirementAge(plan, 64)).map((year) => year.expenses)).toEqual([1_000, 1_000, 1_000, 1_000, 3_000, 0, 0, 0, 0]);
  });
});

describe("leftover money", () => {
  const income = [{ id: "i", incomeType: "other" as const, name: "Income", owner: "me" as const, startYear: 2027, amount: 10_000, currencyMode: "todaysCurrency" as const, changeMode: "none" as const, isTaxable: false }];
  it("stays in cash unless the plan says otherwise", () => {
    const last = runProjection(plain({ expectedReturn: 0.1 }, { income })).at(-1)!;
    expect(last.unallocatedCash).toBe(60_000);
  });
  it("goes to a brokerage account, a new one if need be, and grows there", () => {
    const [first] = runProjection(plain({ expectedReturn: 0.1, surplus: "brokerage" }, { income }));
    expect(first.unallocatedCash).toBe(0);
    expect(first.accounts[LEFTOVER_ACCOUNT_ID]).toBeCloseTo(11_000, 6);
    expect(first.savings).toBeCloseTo(111_000, 6);
  });
});

describe("selling things", () => {
  it("turns the house into money after costs, the loan and tax on the gain", () => {
    const plan = plain({ filingStatus: "single" }, { realAssets: [house({ sellYear: 2029, saleCostPercent: 6 })], liabilities: [mortgage(100_000)] });
    const years = runProjection(plan);
    // Two years of 12,000 leave 76,000 owed. 500,000 less 6% is 470,000. The gain of 170,000 is under the exclusion.
    expect(years[2]).toMatchObject({ saleProceeds: 394_000, taxes: 0, totalLiabilities: 0, loanPayments: 0 });
    expect(years[2].savings).toBeCloseTo(100_000 - 24_000 + 394_000, 6);
    expect(years[2].totalAssets).toBe(years[2].savings);
  });
  it("taxes a home gain above the exclusion, and the whole gain on other things", () => {
    expect(saleOf(house({ purchasePrice: 100_000 }), 700_000, "single")).toEqual({ price: 700_000, taxableGain: 350_000 });
    expect(saleOf(house({ purchasePrice: 100_000 }), 700_000, "marriedFilingJointly").taxableGain).toBe(100_000);
    expect(saleOf(house({ assetType: "other", purchasePrice: 10_000 }), 60_000, "single").taxableGain).toBe(50_000);
    expect(saleOf(house({ purchasePrice: 900_000 }), 700_000, "single").taxableGain).toBe(0);
  });
  it("only pays off the loans on the thing that is sold", () => {
    const plan = plain({}, {
      realAssets: [house({ sellYear: 2027 }), house({ id: "cabin", name: "Cabin" })],
      liabilities: [mortgage(50_000, { linkedAssetId: "cabin" }), mortgage(20_000, { id: "home-loan", linkedAssetId: "house" })],
    });
    const [year] = runProjection(plan);
    expect(year.saleProceeds).toBe(480_000);
    expect(year.totalLiabilities).toBe(50_000 - 12_000);
  });
  it("can wait until the money would run out", () => {
    const rest = { realAssets: [house()], expenses: [spend(60_000)] };
    expect(runProjection(plain({}, rest)).find((year) => year.shortfall > 0)?.year).toBe(2028);
    const saved = runProjection(plain({ sellHouseIfNeeded: true }, rest));
    expect(saved.find((year) => year.saleProceeds > 0)).toMatchObject({ year: 2028, saleProceeds: 500_000, shortfall: 0 });
    expect(saved.every((year) => year.shortfall === 0)).toBe(true);
  });
});

describe("when a plan fails", () => {
  const expenses = [spend(30_000), spend(10_000, { isEssential: false })];
  it("is the first bill that can't be paid, or the first must-have", () => {
    const failedIn = (settings: Partial<PlanSettings>) => runProjection(plain(settings, { expenses })).find((year) => year.shortfall > 0)?.year;
    // 100,000 pays 40,000 twice. In the third year 20,000 is left for 30,000 of must-haves.
    expect(failedIn({})).toBe(2029);
    expect(failedIn({ failWhen: "mustHaves" })).toBe(2029);
    const plenty = runProjection(plain({ failWhen: "mustHaves" }, { expenses, accounts: [cash(110_000)] }));
    expect(plenty[2]).toMatchObject({ shortfall: 0, trimmed: 10_000, expenses: 30_000 });
    expect(plenty[3].shortfall).toBe(30_000);
  });
});

describe("spending that can shrink", () => {
  const plan = plain({ inflationRate: 0 }, { accounts: [{ ...cash(100_000), accountType: "RothIRA", isRoth: true }], expenses: [spend(5_000), spend(5_000, { isEssential: false, canShrink: true })] });
  it("is cut by a fifth after a bad year and comes back", () => {
    const expected = [90_000, 80_000, 70_000, 60_000, 50_000, 40_000];
    const crash = simulatePlan(plan, (index) => ({ stocks: index === 0 ? -0.3 : index === 1 ? 0.6 : 0, bonds: 0 }), expected);
    expect(crash.map((year) => year.trimmed)).toEqual([0, 1_000, 0, 0, 0, 0]);
    expect(crash[1].expenses).toBe(9_000);
  });
  it("helps the plan last, and changes nothing with average returns", () => {
    const risky = plain({ maxAge: 95, expectedReturn: 0.05 }, { accounts: [{ ...cash(1_000_000), accountType: "RothIRA", isRoth: true }], expenses: [spend(25_000), spend(25_000, { isEssential: false })] });
    const flexible = { ...risky, expenses: risky.expenses.map((item) => ({ ...item, canShrink: true })) };
    const last = (p: PlanData) => runRealMarketSimulation(p, 300).years.at(-1)!.successRate;
    expect(last(flexible)).toBeGreaterThan(last(risky) + 2);
    expect(runProjection(flexible)).toEqual(runProjection(risky));
  });
});

describe("partner's age", () => {
  it("counts for required withdrawals and the extra deduction", () => {
    const deferred = { ...cash(1_000_000), accountType: "401k" as const, owner: "partner" as const, rmdType: "own" as const };
    const run = (partnerAge?: number) => runProjection(plain({ currentAge: 65, partnerAge }, { accounts: [deferred] }))[0];
    expect(run().rmds).toBe(0);
    // Table factor at 75 is 24.6.
    expect(run(75).rmds).toBeCloseTo(1_000_000 / 24.6, 4);
  });
});

describe("fees", () => {
  it("come off the return", () => {
    const accounts = [{ ...cash(100_000), accountType: "RothIRA" as const, isRoth: true }];
    expect(runProjection(plain({ expectedReturn: 0.05, feeRate: 0.01 }, { accounts }))[0].savings).toBeCloseTo(104_000, 6);
  });
});

describe("Social Security estimate", () => {
  it("follows the 2027 formula", () => {
    // 35 years of 60,000 is 5,000 a month: 90% of 1,340 and 32% of the next 3,660.
    expect(estimateSocialSecurity(60_000, 67, 2027)).toBe(2_377 * 12);
    // Pay above the wage base doesn't count.
    expect(estimateSocialSecurity(900_000, 67, 2027)).toBe(estimateSocialSecurity(192_300, 67, 2027));
    expect(estimateSocialSecurity(60_000, 39.5, 2027)).toBeLessThan(estimateSocialSecurity(60_000, 57, 2027));
  });
});

describe("a plan from five answers", () => {
  const couple = { age: 46, partnerAge: 45, yearlyPay: 240_000, monthlySpending: 9_900, savings: 1_036_000, savingsKind: "401k" as const, retirementAge: 58 };
  it("is a whole plan that runs", () => {
    const plan = planFromAnswers(couple, 2027);
    const years = runProjection(plan);
    expect(years).toHaveLength(50);
    expect(years[0]).toMatchObject({ income: 240_000, expenses: 118_800 });
    expect(years.find((year) => year.age === 58)?.income).toBe(0);
    expect(plan.settings.guesses).toEqual(["socialSecurity", "returns", "spending", "accounts"]);
    expect(plan.income.filter((item) => item.incomeType === "socialSecurity").map((item) => item.startYear)).toEqual([2048, 2049]);
  });
  it("works for one person who has already stopped", () => {
    const plan = planFromAnswers({ ...couple, partnerAge: undefined, age: 70, retirementAge: 65, yearlyPay: 30_000 }, 2027);
    expect(plan.settings.filingStatus).toBe("single");
    expect(plan.income).toHaveLength(1);
    expect(runProjection(plan)[0].income).toBe(30_000);
  });
});
