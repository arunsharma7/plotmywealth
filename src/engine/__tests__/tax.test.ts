import { describe, expect, it } from "vitest";
import { ruleGrowth, rulesFor, RULES_2027 } from "../rules";
import { computeFederalTax, taxableSocialSecurity, taxBill, type TaxInput } from "../tax";

describe("computeFederalTax, 2027", () => {
  it("returns zero for non-positive taxable income", () => {
    expect(computeFederalTax(0, "single")).toBe(0);
    expect(computeFederalTax(-50000, "single")).toBe(0);
  });

  // Worked out by hand from the bracket limits.
  it.each([
    [12800, 1280], [52025, 5987], [109125, 18549], [208325, 42357], [264550, 60349], [661375, 199237.75], [761375, 236237.75],
  ])("single: %d of taxable income is %d", (income, tax) => {
    expect(computeFederalTax(income, "single")).toBeCloseTo(tax, 2);
  });

  it.each([
    [25600, 2560], [104050, 11974], [218250, 37098], [416650, 84714], [529100, 120698], [793650, 213290.5],
  ])("joint: %d of taxable income is %d", (income, tax) => {
    expect(computeFederalTax(income, "marriedFilingJointly")).toBeCloseTo(tax, 2);
  });
});

describe("rule years", () => {
  it("falls back to the nearest known year and grows later brackets with inflation", () => {
    expect(rulesFor(2026).year).toBe(2027);
    expect(rulesFor(2050).year).toBe(2027);
    expect(ruleGrowth(RULES_2027, 2026, 0.03)).toBe(1);
    expect(ruleGrowth(RULES_2027, 2029, 0.03)).toBeCloseTo(1.0609, 6);
  });

  it("names an official source and the day it was read for each figure", () => {
    for (const source of RULES_2027.sources) {
      expect(source.url).toMatch(/^https:\/\/((www|secure)\.)?(irs|ssa|cms|federalregister)\.gov\//);
      expect(source.readOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("taxBill", () => {
  const base: TaxInput = {
    year: 2030, filingStatus: "marriedFilingJointly", wages: [], ordinary: 0, gains: 0, socialSecurity: 0, over65: 0, stateRate: 0,
  };
  const bill = (input: Partial<TaxInput>, growth = 1) => taxBill({ ...base, ...input }, RULES_2027, growth);

  it("deducts more for people over 65", () => {
    expect(bill({ ordinary: 33200 }).total).toBe(0);
    expect(bill({ ordinary: 36600, over65: 2 }).total).toBe(0);
    expect(bill({ ordinary: 36600 }).income).toBeCloseTo(340, 6);
  });

  it("stacks gains on top of normal income", () => {
    // 60,000 + 33,200 of income leaves 42,100 of the 0% band. The other 17,900 is taxed at 15%.
    expect(bill({ ordinary: 93200, gains: 60000 }).gains).toBeCloseTo(2685, 6);
    // Unused deduction shelters gains first.
    expect(bill({ gains: 135300 }).gains).toBe(0);
    expect(bill({ gains: 135400 }).gains).toBeCloseTo(15, 6);
  });

  it("adds 20% and the 3.8% net investment income tax at the top", () => {
    // Taxable gains 966,800: 531,500 at 15%, 333,200 at 20%. 3.8% on 1,000,000 - 250,000.
    expect(bill({ gains: 1000000 }).gains).toBeCloseTo(79725 + 66640 + 28500, 4);
  });

  it("limits payroll tax for each person", () => {
    expect(bill({ wages: [100000, 50000] }).payroll).toBeCloseTo(11475, 6);
    // 192,300 x 6.2% + 300,000 x 1.45% + 50,000 x 0.9%.
    expect(bill({ wages: [300000, 0] }).payroll).toBeCloseTo(11922.6 + 4350 + 450, 6);
  });

  it("grows every bracket with inflation but not the amounts fixed in law", () => {
    expect(bill({ ordinary: 200000 }, 1).income).toBeCloseTo(bill({ ordinary: 400000 }, 2).income / 2, 6);
    expect(taxableSocialSecurity(30000, 60000, "single")).toBeCloseTo(25500, 6);
  });
});

describe("taxableSocialSecurity", () => {
  it("matches Example 1 in IRS Publication 915", () => {
    expect(taxableSocialSecurity(5980, 28990, "single")).toBeCloseTo(2990, 6);
  });

  it("taxes nothing below the base amount and at most 85% above it", () => {
    expect(taxableSocialSecurity(24000, 0, "single")).toBe(0);
    // Joint: 60,000 + 15,000 - 32,000 = 43,000 over. 6,000 + 85% of 31,000 = 32,350, capped at 25,500.
    expect(taxableSocialSecurity(30000, 60000, "marriedFilingJointly")).toBeCloseTo(25500, 6);
    // Joint: 25,000 + 15,000 - 32,000 = 8,000 over, half of it counts.
    expect(taxableSocialSecurity(30000, 25000, "marriedFilingJointly")).toBeCloseTo(4000, 6);
  });
});
