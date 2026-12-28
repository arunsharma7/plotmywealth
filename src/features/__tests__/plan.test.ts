import { describe, expect, it } from "vitest";
import { getDefaultPlan, planFromAnswers, runProjection, snapshotsToday } from "../../engine";
import { explainAuthError } from "../auth/authErrors";
import { moneyOf, yearsAsCsv } from "../cashflow/money";
import { guessLines } from "../home/guesses";
import { entryFromPath, pageFromPath, PAGES, PLAN_PAGES } from "../pages";
import { partValue, whenLabel } from "../plan/labels";
import { newItem, withNewItem } from "../inspector/newItems";
import { readSpending } from "../plan/spendingFile";

const { settings } = { settings: { ...getDefaultPlan().settings, currentYear: 2027, currentAge: 40, retirementAge: 60 } };

describe("when something runs, in words", () => {
  it.each([
    [{ startYear: 2027 }, "Now to the end"],
    [{ startYear: 2020, endEvent: "retirement" as const }, "Now until you retire"],
    [{ startYear: 2031, endYear: 2034 }, "2031 to 2034"],
    [{ startYear: 2031 }, "From 2031"],
    [{ startYear: 2027, startEvent: "retirement" as const, endEvent: "medicare" as const }, "From when you retire until 65"],
    [{ startYear: 2020, endYear: 2025 }, "Ended in 2025"],
  ])("%j", (item, text) => expect(whenLabel(item, settings)).toBe(text));
});

describe("one year's money", () => {
  it("adds up to the same on both sides, in every year", () => {
    const plan = getDefaultPlan();
    plan.realAssets = [{ id: "h", assetType: "house", name: "Home", purchaseYear: 2010, purchasePrice: 100_000, currentValue: 400_000, growthRate: 0.03, sellYear: plan.settings.currentYear + 30, saleCostPercent: 6 }];
    plan.expenses[0].amount *= 3;
    const years = snapshotsToday(runProjection(plan), plan.settings);
    expect(years.some((year) => year.shortfall > 0)).toBe(true);
    for (const year of years) {
      const { from, to } = moneyOf(year);
      const sum = (parts: typeof from) => parts.reduce((total, part) => total + part.value, 0);
      expect(Math.abs(sum(from) - sum(to))).toBeLessThan(3);
    }
  });

  it("goes into a file with a row for each year", () => {
    const rows = yearsAsCsv(runProjection(getDefaultPlan())).split("\r\n");
    expect(rows).toHaveLength(62);
    expect(new Set(rows.map((row) => row.split(",").length)).size).toBe(1);
  });
});

describe("spending from a spreadsheet", () => {
  it("reads names, amounts, years and nice-to-haves", () => {
    const { items, problem } = readSpending('\uFEFFName,Amount a year,First year,Last year,Nice to have\r\n"Food, home","$9,600",,,\r\nCollege,28000,2031,2034,yes\r\n', 2027);
    expect(problem).toBeUndefined();
    expect(items).toMatchObject([
      { name: "Food, home", amount: 9600, startYear: 2027, isEssential: true },
      { name: "College", amount: 28000, startYear: 2031, endYear: 2034, isEssential: false },
    ]);
  });
  it("adds nothing when a row can't be read", () => {
    expect(readSpending("name,amount\nFood,lots", 2027)).toEqual({ items: [], problem: "Row 2 has no name or no usable amount, so nothing was added" });
    expect(readSpending("a,b\n1,2", 2027).problem).toContain("name and amount");
    expect(readSpending("name;amount\nFood;100", 2027).items).toHaveLength(1);
  });
});

describe("sign-in problems", () => {
  it("say what to do", () => {
    expect(explainAuthError({ status: 400, message: "Failed to authenticate." }, "sign-in")).toContain("don't match");
    expect(explainAuthError({ status: 400, response: { data: { email: { code: "validation_not_unique" } } } }, "sign-up")).toContain("Sign in instead");
    expect(explainAuthError({ status: 403 }, "sign-up")).toContain("isn't taking new accounts");
    expect(explainAuthError({ status: 0 }, "sign-in")).toContain("can't reach the server");
    expect(explainAuthError(new Error("Odd"), "sign-in")).toBe("Odd");
  });
});

describe("pages of the plan", () => {
  it("each have a value for the menu", () => {
    const plan = planFromAnswers({ age: 46, partnerAge: 45, yearlyPay: 240_000, monthlySpending: 9_900, savings: 1_036_000, savingsKind: "401k", retirementAge: 58 }, 2027);
    expect(PLAN_PAGES.map((page) => partValue(page, plan, 0.04))).toEqual([
      "$1M today", "46 and 45, to 95", "$240,000 a year", "$119,000 a year", "$1M", "Nothing yet", "No rules yet", "2.8% after inflation", "Retire in 2039", "Not in the plan",
    ]);
    expect(guessLines(plan).map((line) => line.page)).toEqual(["income", "assumptions", "spending", "accounts"]);
    for (const page of PLAN_PAGES) expect(PAGES[page].parent ?? "plan").toBe("plan");
  });
  it("are kept apart from the pages before the app", () => {
    expect(entryFromPath("sign-in")).toBe("sign-in");
    expect(entryFromPath("plan")).toBeNull();
    expect(pageFromPath("income")).toBe("income");
  });
});

describe("a partner's Social Security", () => {
  it("joins the benefit that an older plan keeps in its settings", () => {
    const plan = getDefaultPlan();
    const benefit = { ...newItem("income", plan), incomeType: "socialSecurity" as const, owner: "partner" as const, amount: 12_000, endEvent: undefined, startYear: plan.settings.currentYear + 32 };
    const next = withNewItem(plan, "income", benefit);
    const at67 = (p: typeof plan) => snapshotsToday(runProjection(p), p.settings).find((year) => year.age === 67)?.socialSecurity;
    expect(at67(plan)).toBeCloseTo(30_000, 4);
    expect(at67(next)).toBeCloseTo(42_000, 4);
  });
});
