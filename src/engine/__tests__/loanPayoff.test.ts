import { describe, expect, it } from "vitest";
import type { Liability, PlanData, RealAsset } from "../../types";
import { estimateLoanPayoff, linkedSellYear, loanPayoffSummary, runProjection } from "../index";

const mortgage: Liability = {
  id: "home",
  name: "Home loan",
  liabilityType: "mortgage",
  currentBalance: 400_000,
  interestRate: 0.06,
  monthlyPayment: 2_398.21,
  isPaidOff: false,
  interestIsTaxDeductible: false,
};

const house: RealAsset = {
  id: "house",
  assetType: "house",
  name: "Home",
  purchaseYear: 2015,
  purchasePrice: 300_000,
  currentValue: 500_000,
  growthRate: 0.03,
};

function makePlan(liabilities: Liability[], realAssets: RealAsset[] = [], overrides: Partial<PlanData["settings"]> = {}): PlanData {
  return {
    settings: {
      name: "Test Plan",
      currentYear: 2026,
      currentAge: 30,
      retirementAge: 65,
      maxAge: 75,
      inflationRate: 0,
      investmentReturnMode: "fixed",
      expectedReturn: 0.05,
      stockAllocation: 1,
      bondAllocation: 0,
      withdrawalStrategy: "fixedPercent",
      withdrawalRate: 0.04,
      retirementSpending: 0,
      monteCarloRuns: 10,
      filingStatus: "single",
      ...overrides,
    },
    accounts: [],
    income: [],
    expenses: [],
    liabilities,
    realAssets,
    cashFlowPriorities: [],
  };
}

describe("estimateLoanPayoff", () => {
  it("matches the year runProjection pays off a standard 30-year mortgage", () => {
    const plan = makePlan([mortgage]);
    const snapshots = runProjection(plan);
    const projectionYear = snapshots.find((snapshot) => snapshot.totalLiabilities === 0)?.year;

    const estimate = estimateLoanPayoff(mortgage, plan.settings.currentYear);
    expect(estimate.status).toBe("amortizes");
    expect(estimate.year).toBe(projectionYear);
    expect(estimate.year).toBe(2055);
  });

  it("caps the payoff at an early payoffYear", () => {
    const loan: Liability = { ...mortgage, payoffYear: 2039 };
    const estimate = estimateLoanPayoff(loan, 2026);
    expect(estimate).toEqual({ status: "amortizes", year: 2039 });

    const plan = makePlan([loan]);
    const snapshots = runProjection(plan);
    expect(snapshots.find((snapshot) => snapshot.totalLiabilities === 0)?.year).toBe(2039);
  });

  it("pays off in currentYear when payoffYear is now or already past", () => {
    expect(estimateLoanPayoff({ ...mortgage, payoffYear: 2026 }, 2026)).toEqual({ status: "amortizes", year: 2026 });
    expect(estimateLoanPayoff({ ...mortgage, payoffYear: 2020 }, 2026)).toEqual({ status: "amortizes", year: 2026 });
  });

  it("handles a 0% loan with a payment, and never pays off at $0 a month", () => {
    const free: Liability = { ...mortgage, currentBalance: 12_000, interestRate: 0, monthlyPayment: 500 };
    expect(estimateLoanPayoff(free, 2026)).toEqual({ status: "amortizes", year: 2027 });
    expect(loanPayoffSummary(free, { currentYear: 2026, currentAge: 45 })).toBe("Paid off at age 46 (2027)");

    const zero: Liability = { ...free, monthlyPayment: 0 };
    expect(estimateLoanPayoff(zero, 2026)).toEqual({ status: "grows" });
    expect(loanPayoffSummary(zero, { currentYear: 2026, currentAge: 45 })).toBe("No monthly payment");
  });

  it("clamps a negative payment to zero", () => {
    const loan: Liability = { ...mortgage, currentBalance: 1_000, interestRate: 0, monthlyPayment: -50 };
    expect(estimateLoanPayoff(loan, 2026)).toEqual({ status: "grows" });
    expect(loanPayoffSummary(loan, { currentYear: 2026, currentAge: 45 })).toBe("No monthly payment");
  });

  it("keeps a sub-cent residue until the next year, matching runProjection", () => {
    const loan: Liability = { ...mortgage, currentBalance: 1_200.004, interestRate: 0, monthlyPayment: 100 };
    const plan = makePlan([loan]);
    const snapshots = runProjection(plan);
    const lastOwed = snapshots.filter((snapshot) => snapshot.totalLiabilities > 0).at(-1)?.year;
    const firstClear = snapshots.find((snapshot) => snapshot.totalLiabilities === 0)?.year;

    expect(lastOwed).toBe(2026);
    expect(firstClear).toBe(2027);
    expect(estimateLoanPayoff(loan, 2026)).toEqual({ status: "amortizes", year: 2027 });
  });

  it("still accepts maxYears as a number", () => {
    expect(estimateLoanPayoff(mortgage, 2026, 10)).toEqual({ status: "grows" });
    expect(estimateLoanPayoff(mortgage, 2026, 30)).toEqual({ status: "amortizes", year: 2055 });
  });

  it("reports grows when the payment does not exceed monthly interest", () => {
    const loan: Liability = { ...mortgage, currentBalance: 100_000, interestRate: 0.06, monthlyPayment: 500 };
    expect(estimateLoanPayoff(loan, 2026)).toEqual({ status: "grows" });

    const below: Liability = { ...loan, monthlyPayment: 499 };
    expect(estimateLoanPayoff(below, 2026)).toEqual({ status: "grows" });
  });

  it("reports paidOff for a paid-off loan or a zero balance", () => {
    expect(estimateLoanPayoff({ ...mortgage, isPaidOff: true }, 2026)).toEqual({ status: "paidOff" });
    expect(estimateLoanPayoff({ ...mortgage, currentBalance: 0 }, 2026)).toEqual({ status: "paidOff" });
  });

  it("reports sold at the start of a linked asset's sell year", () => {
    const loan: Liability = { ...mortgage, payoffYear: 2045 };
    const estimate = estimateLoanPayoff(loan, 2026, { sellYear: 2030 });
    expect(estimate).toEqual({ status: "sold", year: 2030 });
  });

  it("ignores a linked sale year before the purchase year, as runProjection never sells then", () => {
    const loan: Liability = { ...mortgage, linkedAssetId: "house" };
    const plan = makePlan([loan], [{ ...house, purchaseYear: 2040, sellYear: 2035 }]);
    expect(linkedSellYear(loan, plan)).toBeUndefined();
    expect(loanPayoffSummary(loan, { currentYear: 2026, currentAge: 45 }, plan)).toBe("Paid off at age 74 (2055)");
  });

  it("ignores a sellYear that is already past, as runProjection never sells then", () => {
    expect(estimateLoanPayoff(mortgage, 2026, { sellYear: 2020 })).toEqual({ status: "amortizes", year: 2055 });
    const loan: Liability = { ...mortgage, linkedAssetId: "house" };
    const plan = makePlan([loan], [{ ...house, sellYear: 2020 }]);
    expect(linkedSellYear(loan, plan)).toBe(2020);
    expect(loanPayoffSummary(loan, { currentYear: 2026, currentAge: 45 }, plan)).toBe("Paid off at age 74 (2055)");
  });
});

describe("linkedSellYear and sold loans", () => {
  const settings = { currentYear: 2026, currentAge: 45 };

  it("finds the year through linkedAssetId", () => {
    const loan: Liability = { ...mortgage, linkedAssetId: "house" };
    const plan = makePlan([loan], [{ ...house, sellYear: 2030 }]);
    expect(linkedSellYear(loan, plan)).toBe(2030);
    expect(loanPayoffSummary(loan, settings, plan)).toBe("Paid off when sold at age 49 (2030)");

    const snapshots = runProjection(plan);
    expect(snapshots.find((snapshot) => snapshot.totalLiabilities === 0)?.year).toBe(2030);
  });

  it("finds the year for the sole mortgage on the sole house", () => {
    const loan: Liability = { ...mortgage };
    const plan = makePlan([loan], [{ ...house, sellYear: 2032 }]);
    expect(linkedSellYear(loan, plan)).toBe(2032);
    expect(loanPayoffSummary(loan, settings, plan)).toBe("Paid off when sold at age 51 (2032)");

    const snapshots = runProjection(plan);
    expect(snapshots.find((snapshot) => snapshot.totalLiabilities === 0)?.year).toBe(2032);
  });

  it("does not link a second house's mortgage without linkedAssetId", () => {
    const loan: Liability = { ...mortgage };
    const plan = makePlan([loan], [{ ...house, sellYear: 2032 }, { ...house, id: "rental", name: "Rental" }]);
    expect(linkedSellYear(loan, plan)).toBeUndefined();
    expect(loanPayoffSummary(loan, settings, plan)).toBe("Paid off at age 74 (2055)");
  });

  it("ignores the earlier sale of an asset the loan is not linked to", () => {
    const loan: Liability = { ...mortgage, id: "shared", linkedAssetId: "house" };
    const cabin: RealAsset = { ...house, id: "cabin", name: "Cabin", sellYear: 2029 };
    const plan = makePlan([loan], [{ ...house, sellYear: 2031 }, cabin]);
    expect(linkedSellYear(loan, plan)).toBe(2031);
    expect(loanPayoffSummary(loan, settings, plan)).toBe("Paid off when sold at age 50 (2031)");
  });
});

describe("loanPayoffSummary", () => {
  const settings = { currentYear: 2026, currentAge: 45 };

  it("formats the payoff age and year", () => {
    const loan: Liability = { ...mortgage, payoffYear: 2039 };
    expect(loanPayoffSummary(loan, settings)).toBe("Paid off at age 58 (2039)");
  });

  it("warns when the payment does not cover interest", () => {
    const loan: Liability = { ...mortgage, currentBalance: 100_000, interestRate: 0.06, monthlyPayment: 500 };
    expect(loanPayoffSummary(loan, settings)).toBe("Payment doesn't cover interest");
  });

  it("returns null when the loan is already paid off", () => {
    expect(loanPayoffSummary({ ...mortgage, isPaidOff: true }, settings)).toBeNull();
    expect(loanPayoffSummary({ ...mortgage, currentBalance: 0 }, settings)).toBeNull();
  });
});
