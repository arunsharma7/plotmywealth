import { describe, expect, it } from "vitest";
import type { PlanData, RealAsset, YearlySnapshot } from "../../types";
import { moneyOf, yearsAsCsv } from "../../features/cashflow/money";
import { ownedValue } from "../../features/plan/labels";
import { planEvents } from "../../features/planEvents";
import { getDefaultPlan } from "../defaults";
import { snapshotsToday } from "../display";
import { saleOf } from "../homeSale";
import { runProjection } from "../projection";

function makePlan(settings: Partial<PlanData["settings"]>, parts: Partial<PlanData> = {}): PlanData {
  return {
    settings: {
      name: "Case", currentYear: 2030, currentAge: 65, retirementAge: 65, maxAge: 69, inflationRate: 0,
      investmentReturnMode: "fixed", expectedReturn: 0, stockAllocation: 1, bondAllocation: 0,
      withdrawalStrategy: "fixedPercent", monteCarloRuns: 10, filingStatus: "single", ...settings,
    },
    accounts: [], income: [], expenses: [], liabilities: [], realAssets: [], cashFlowPriorities: [], ...parts,
  };
}

function cash(balance: number): PlanData["accounts"] {
  return [{
    ...getDefaultPlan().accounts[0], id: "cash", accountType: "CashBalance", accountName: "Cash",
    startingBalance: balance, costBasis: balance, isRoth: false, rmdType: "none", earlyWithdrawalPenaltyEnabled: false,
  }];
}

function asset(more: Partial<RealAsset> = {}): RealAsset {
  return {
    id: "thing", assetType: "other", name: "Boat", purchaseYear: 2030, purchasePrice: 50_000, currentValue: 50_000, growthRate: 0, ...more,
  };
}

function expectConservation(years: readonly YearlySnapshot[]): void {
  for (const year of years) {
    const purchases = year.assetPurchases ?? 0;
    const paidIn = year.income + year.saleProceeds + year.withdrawals + year.shortfall;
    const paidOut = year.expenses + year.loanPayments + year.taxes + year.contributions + year.leftover + purchases;
    expect(Math.abs(paidIn - paidOut)).toBeLessThan(0.51);
    const { from, to } = moneyOf(year);
    const sum = (parts: typeof from) => parts.reduce((total, part) => total + part.value, 0);
    expect(Math.abs(sum(from) - sum(to))).toBeLessThan(3);
  }
}

describe("future asset purchases", () => {
  it("start at nothing, cost their inflated price in the purchase year, grow, and sell with the inflated cost basis", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 60, maxAge: 66, inflationRate: 0.05 }, {
      accounts: cash(500_000),
      realAssets: [asset({
        id: "flat", assetType: "overseas", name: "Apartment", purchaseYear: 2032, purchasePrice: 100_000,
        currentValue: 999_999, growthRate: 0.05, sellYear: 2034, saleCostPercent: 0,
      })],
    });
    const years = runProjection(plan);
    const [y2030, y2031, y2032, y2033, y2034] = years;

    // Not owned yet, even though currentValue holds a figure.
    expect(y2030.totalAssets).toBeCloseTo(500_000, 6);
    expect(y2031.totalAssets).toBeCloseTo(500_000, 6);
    expect(y2030.assetPurchases).toBeUndefined();
    expect(y2031.assetPurchases).toBeUndefined();
    expect(y2030.saleProceeds).toBe(0);

    // 2032: 100,000 grown at 5% for two years is 110,250, paid from savings.
    expect(y2032.assetPurchases).toBeCloseTo(110_250, 6);
    expect(y2032.withdrawals).toBeCloseTo(110_250, 6);
    expect(y2032.savings).toBeCloseTo(389_750, 6);
    expect(y2032.shortfall).toBe(0);
    // The value grows through the purchase year like any other asset.
    expect(y2032.totalAssets).toBeCloseTo(389_750 + 110_250 * 1.05, 6);

    expect(y2033.assetPurchases).toBeUndefined();
    expect(y2033.savings).toBeCloseTo(389_750, 6);
    expect(y2033.totalAssets).toBeCloseTo(389_750 + 110_250 * 1.05 * 1.05, 6);

    // 2034: sold at 121,550.625. The basis is the inflated cost of 110,250, so the gain is 11,300.625.
    expect(y2034.saleProceeds).toBeCloseTo(121_550.625, 6);
    expect(y2034.realizedGains).toBeCloseTo(11_300.625, 6);
    expect(y2034.assetPurchases).toBeUndefined();
    expect(y2034.totalAssets).toBeCloseTo(511_300.625, 6);
    expect(y2034.savings).toBeCloseTo(511_300.625, 6);

    // The purchase shows on the money picture's outgoing side.
    expect(moneyOf(y2032).to.find((part) => part.id === "purchase")?.value).toBeCloseTo(110_250, 6);
    expect(moneyOf(y2030).to.some((part) => part.id === "purchase")).toBe(false);
    expectConservation(years);
  });

  it("supports selling the old home and buying a smaller one in the same year", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 65, maxAge: 67 }, {
      accounts: cash(100_000),
      realAssets: [
        asset({ id: "old", assetType: "house", name: "Old home", purchaseYear: 2000, purchasePrice: 200_000, currentValue: 400_000, growthRate: 0, sellYear: 2031, saleCostPercent: 0 }),
        asset({ id: "new", assetType: "house", name: "Smaller home", purchaseYear: 2031, purchasePrice: 250_000, currentValue: 0, growthRate: 0 }),
      ],
    });
    const years = runProjection(plan);
    const [y2030, y2031, y2032] = years;

    expect(y2030.totalAssets).toBeCloseTo(500_000, 6);
    expect(y2030.assetPurchases).toBeUndefined();
    expect(y2030.saleProceeds).toBe(0);

    expect(y2031.saleProceeds).toBeCloseTo(400_000, 6);
    expect(y2031.assetPurchases).toBeCloseTo(250_000, 6);
    expect(y2031.taxes).toBe(0); // The 200,000 gain is under the 250,000 home exclusion.
    expect(y2031.withdrawals).toBe(0);
    expect(y2031.shortfall).toBe(0);
    expect(y2031.unallocatedCash).toBeCloseTo(150_000, 6); // 400,000 from the sale less 250,000 for the new home.
    expect(y2031.savings).toBeCloseTo(250_000, 6); // Plus the 100,000 already in cash.
    expect(y2031.loanPayments).toBe(0);
    expect(y2031.totalAssets).toBeCloseTo(500_000, 6);
    expect(y2032.totalAssets).toBeCloseTo(500_000, 6);

    expectConservation(years);
  });

  it("still pays the mortgage from the old home when a new one is planned", () => {
    const house = { assetType: "house", growthRate: 0, saleCostPercent: 0 } as const;
    const plan = makePlan({ currentYear: 2030, currentAge: 65, maxAge: 67 }, {
      realAssets: [
        { ...house, id: "old", name: "Old", purchaseYear: 2030, purchasePrice: 500_000, currentValue: 500_000, sellYear: 2031 },
        { ...house, id: "new", name: "New", purchaseYear: 2031, purchasePrice: 200_000, currentValue: 200_000 },
      ],
      liabilities: [{ id: "loan", name: "Loan", liabilityType: "mortgage", currentBalance: 100_000, interestRate: 0, monthlyPayment: 0, isPaidOff: false, interestIsTaxDeductible: true }],
    });
    const year = runProjection(plan)[1];
    expect(year.saleProceeds).toBeCloseTo(400_000, 6);
    expect(year.totalLiabilities).toBe(0);
  });

  it("keeps every dollar accounted for across a whole plan with inflation, growth and a later sale", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 60, retirementAge: 60, maxAge: 78, inflationRate: 0.03, expectedReturn: 0.05, stockAllocation: 0.6, bondAllocation: 0.4 }, {
      accounts: cash(1_000_000),
      expenses: [{
        id: "living", name: "Living", category: "other", amount: 40_000, currencyMode: "todaysCurrency",
        startYear: 2026, changeMode: "none", isEssential: true,
      }],
      realAssets: [asset({
        id: "cabin", assetType: "overseas", name: "Cabin", purchaseYear: 2033, purchasePrice: 120_000, currentValue: 0,
        growthRate: 0.04, sellYear: 2040, saleCostPercent: 5,
      })],
    });
    const years = runProjection(plan);
    expect(years.find((year) => year.year === 2033)?.assetPurchases).toBeCloseTo(120_000 * 1.03 ** 3, 6);
    expect(years.find((year) => year.year === 2040)?.saleProceeds).toBeGreaterThan(0);
    expectConservation(years);
  });

  it("sells in the purchase year when the sale year is the purchase year, without double-counting or growing it first", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 65, maxAge: 68 }, {
      accounts: cash(500_000),
      realAssets: [asset({
        id: "flip", assetType: "other", name: "Flip", purchaseYear: 2032, purchasePrice: 100_000, currentValue: 0,
        growthRate: 0.1, sellYear: 2032, saleCostPercent: 10,
      })],
    });
    const years = runProjection(plan);
    const y2032 = years.find((year) => year.year === 2032);
    expect(y2032?.assetPurchases).toBeCloseTo(100_000, 6);
    expect(y2032?.saleProceeds).toBeCloseTo(90_000, 6); // At cost, less 10% selling costs.
    expect(y2032?.realizedGains).toBeCloseTo(0, 6);
    expect(y2032?.savings).toBeCloseTo(490_000, 6);
    expect(y2032?.totalAssets).toBeCloseTo(490_000, 6);
    // Gone afterwards: no growth on something already sold.
    expect(years.find((year) => year.year === 2033)?.totalAssets).toBeCloseTo(490_000, 6);
    expect(years.find((year) => year.year === 2033)?.saleProceeds).toBe(0);
    expectConservation(years);
  });

  it("never sells a future home before it is bought, even when the house may be sold to stop a shortfall", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 65, maxAge: 68, sellHouseIfNeeded: true }, {
      accounts: cash(10_000),
      expenses: [{
        id: "living", name: "Living", category: "other", amount: 20_000, currencyMode: "todaysCurrency",
        startYear: 2030, changeMode: "none", isEssential: true,
      }],
      realAssets: [asset({
        id: "future-home", assetType: "house", name: "Future home", purchaseYear: 2032, purchasePrice: 100_000,
        currentValue: 100_000, growthRate: 0,
      })],
    });
    const years = runProjection(plan);
    expect(years.find((year) => year.year === 2030)?.saleProceeds).toBe(0);
    expect(years.find((year) => year.year === 2031)?.saleProceeds).toBe(0);
    const y2032 = years.find((year) => year.year === 2032);
    expect(y2032?.assetPurchases).toBeCloseTo(100_000, 6);
    expect(y2032?.saleProceeds).toBe(0); // Bought this year, so not sold to cover this year's bills.
    expect(y2032?.totalAssets).toBeCloseTo(100_000, 6);
    // Once owned, a later shortfall year can sell it.
    expect(years.find((year) => year.year === 2033)?.saleProceeds).toBeGreaterThan(0);
    expectConservation(years);
  });

  it("shows purchases in today's dollars and in the spreadsheet file, so each row still balances", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 60, maxAge: 66, inflationRate: 0.05 }, {
      accounts: cash(500_000),
      realAssets: [asset({
        id: "flat", assetType: "overseas", name: "Apartment", purchaseYear: 2032, purchasePrice: 100_000, currentValue: 0, growthRate: 0,
      })],
    });
    const years = snapshotsToday(runProjection(plan), plan.settings);
    expect(years.find((year) => year.year === 2032)?.assetPurchases).toBeCloseTo(100_000, 6);

    const rows = yearsAsCsv(years).split("\r\n");
    const header = rows[0].split(",");
    const bought = header.indexOf("Things bought");
    expect(bought).toBeGreaterThanOrEqual(0);
    const rowFor = (year: number) => rows.find((row) => row.startsWith(`${year},`))?.split(",");
    expect(Number(rowFor(2032)?.[bought])).toBe(100_000);
    expect(Number(rowFor(2031)?.[bought])).toBe(0);
  });

  it("does not count things planned for a later year in what is owned today", () => {
    const plan = makePlan({ currentYear: 2030 }, {
      realAssets: [
        asset({ id: "now", assetType: "house", name: "Current home", purchaseYear: 2010, purchasePrice: 250_000, currentValue: 300_000 }),
        asset({ id: "later", assetType: "house", name: "Future home", purchaseYear: 2035, purchasePrice: 400_000, currentValue: 400_000 }),
        asset({ id: "same", assetType: "overseas", name: "Flat", purchaseYear: 2030, purchasePrice: 90_000, currentValue: 100_000 }),
      ],
    });
    expect(ownedValue(plan)).toBe(400_000);
  });
});

describe("saleOf with the cost actually paid", () => {
  it("uses the given cost basis, not the entered purchase price, and falls back without one", () => {
    const item = asset({ assetType: "overseas", purchasePrice: 50_000, currentValue: 200_000, saleCostPercent: 0 });
    expect(saleOf(item, 200_000, "single", 180_000)).toEqual({ price: 200_000, taxableGain: 20_000 });
    expect(saleOf(item, 200_000, "single")).toEqual({ price: 200_000, taxableGain: 150_000 });
  });
});

describe("overseas assets", () => {
  it("grow in dollars without any currency drift in the engine", () => {
    const [year] = runProjection(makePlan({ currentYear: 2030, currentAge: 65, maxAge: 65 }, {
      realAssets: [asset({ id: "flat", assetType: "overseas", name: "Flat", purchaseYear: 2015, purchasePrice: 100_000, currentValue: 200_000, growthRate: 0.05 })],
    }));
    expect(year.totalAssets).toBeCloseTo(210_000, 6);
  });

  it("pay tax on the whole gain when sold, unlike a main home", () => {
    const run = (assetType: "overseas" | "house") => runProjection(makePlan({ currentYear: 2030, currentAge: 65, maxAge: 65 }, {
      realAssets: [asset({ id: "place", assetType, name: "Place", purchaseYear: 2015, purchasePrice: 300_000, currentValue: 600_000, growthRate: 0, sellYear: 2030, saleCostPercent: 0 })],
    }))[0];
    const overseas = run("overseas");
    const home = run("house");
    expect(overseas.saleProceeds).toBeCloseTo(600_000, 6);
    expect(overseas.realizedGains).toBeCloseTo(300_000, 6);
    expect(home.realizedGains).toBeCloseTo(50_000, 6);
    expect(overseas.taxes).toBeGreaterThan(home.taxes);
  });
});

describe("plan events for new assets", () => {
  it("shows future purchases and overseas, named other, and home sales", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 60, retirementAge: 70, maxAge: 85 }, {
      realAssets: [
        asset({ id: "abroad", assetType: "overseas", name: "Flat in Lisbon", purchaseYear: 2015, currentValue: 300_000, sellYear: 2033 }),
        asset({ id: "lake", assetType: "house", name: "Lake house", purchaseYear: 2035, purchasePrice: 300_000, currentValue: 0 }),
        asset({ id: "art", assetType: "other", name: "Painting", purchaseYear: 2020, currentValue: 20_000, sellYear: 2031 }),
        asset({ id: "unnamed", assetType: "other", name: "  ", purchaseYear: 2020, currentValue: 5_000, sellYear: 2032 }),
        asset({ id: "car", assetType: "car", name: "Car", purchaseYear: 2020, currentValue: 15_000, sellYear: 2034 }),
        asset({ id: "owned", assetType: "house", name: "Cabin", purchaseYear: 2030, currentValue: 100_000 }),
      ],
    });
    const events = planEvents(plan);
    expect(events).toContainEqual({ age: 63, label: "Sell Flat in Lisbon", short: "Sell overseas" });
    expect(events).toContainEqual({ age: 65, label: "Buy Lake house", short: "Buy" });
    expect(events).toContainEqual({ age: 61, label: "Sell Painting", short: "Sell" });
    expect(events.some((event) => event.label === "Buy Cabin")).toBe(false);
    expect(events.some((event) => event.age === 62 && event.label.startsWith("Sell"))).toBe(false);
    expect(events.some((event) => event.age === 64 && event.label.startsWith("Sell"))).toBe(false);
  });

  it("names unnamed purchases plainly and shows no sale dated before the purchase", () => {
    const plan = makePlan({ currentYear: 2030, currentAge: 60, retirementAge: 70, maxAge: 85 }, {
      realAssets: [
        asset({ id: "unnamed-future", assetType: "house", name: "   ", purchaseYear: 2035, purchasePrice: 300_000, currentValue: 0 }),
        asset({ id: "backwards", assetType: "house", name: "Backwards flat", purchaseYear: 2035, purchasePrice: 300_000, currentValue: 0, sellYear: 2032 }),
        asset({ id: "far-future", assetType: "other", name: "Far away", purchaseYear: 2099, purchasePrice: 10_000, currentValue: 0 }),
      ],
    });
    const events = planEvents(plan);
    expect(events).toContainEqual({ age: 65, label: "Buy", short: "Buy" });
    expect(events.some((event) => event.label === "Sell Backwards flat")).toBe(false);
    expect(events.some((event) => event.label.includes("Far away"))).toBe(false);
  });
});
