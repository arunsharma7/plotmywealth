import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDefaultPlan, isExamplePlan, runProjection, snapshotsToday } from "../../engine";
import { planInsights } from "../home/insights";
import { futuresPhrase, outOf100 } from "../home/phrases";
import { crumbsOf, NAV_GROUPS, pageFromPath, PAGES, phoneSectionOf } from "../pages";
import { planEvents } from "../planEvents";

// The example plan starts in the current year, and these cases were written for 2026.
beforeAll(() => { vi.setSystemTime(new Date(2026, 5, 15)); });
afterAll(() => { vi.useRealTimers(); });

const text = (rate: number) => Object.values(futuresPhrase(rate)).join("");

describe("futuresPhrase", () => {
  it.each([
    [100, "in almost every scenario"], [96, "in about 19 of 20 scenarios"], [76.1, "in about 3 of 4 scenarios"],
    [71, "in about 7 of 10 scenarios"], [52, "in about half of all scenarios"], [4, "in about 1 of 20 scenarios"], [0, "in almost no scenario"],
  ])("%d reads as %s", (rate, phrase) => expect(text(rate)).toBe(phrase));
});

describe("outOf100", () => {
  it("only says 100 or 0 when every run agrees", () => {
    expect([100, 99.9, 99.4, 50.5, 0.1, 0].map(outOf100)).toEqual([100, 99, 99, 51, 1, 0]);
  });
});

describe("planInsights", () => {
  const read = (change: (plan: ReturnType<typeof getDefaultPlan>) => void, thisYear = 2026) => {
    const plan = getDefaultPlan();
    plan.settings.currentYear = 2026;
    change(plan);
    return planInsights(plan, snapshotsToday(runProjection(plan), plan.settings), thisYear);
  };

  it("compares 401(k) saving with the limit for the person's age", () => {
    const save = (share: number, age: number) => read((plan) => {
      plan.cashFlowPriorities[0].contributionAmount = share;
      plan.settings.currentAge = age;
    }).find((item) => item.id === "limit-cfp-401k");
    expect(save(23, 35)?.body).toContain("$25,500");
    expect(save(23, 52)).toBeUndefined();
  });

  it("has nothing to criticise in the example's own saving", () => {
    expect(read(() => {}).map((item) => item.id)).toEqual(["state-tax", "social-security"]);
  });

  it("puts an old plan first and drops the state tax note once a rate is set", () => {
    expect(read(() => {}, 2027)[0].id).toBe("old-year");
    expect(read((plan) => { plan.settings.stateTaxRate = 0.05; }).some((item) => item.id === "state-tax")).toBe(false);
  });
});

describe("the example plan", () => {
  it("is recognised until someone changes a figure", () => {
    const plan = getDefaultPlan();
    expect(isExamplePlan(plan)).toBe(true);
    plan.settings.name = "My Plan";
    plan.cashFlowPriorities = [];
    expect(isExamplePlan(plan)).toBe(true);
    expect(isExamplePlan({ ...plan, settings: { ...plan.settings, retirementAge: 62 } })).toBe(false);
    plan.expenses[0].amount += 1;
    expect(isExamplePlan(plan)).toBe(false);
  });
});

describe("pages", () => {
  it("opens Home for an unknown address", () => {
    expect(pageFromPath("cash-flow")).toBe("cash-flow");
    expect(pageFromPath("nothing-here")).toBe("home");
  });

  it("gives every page breadcrumbs and a place in the phone's bar", () => {
    expect(crumbsOf("assumptions").map((item) => item.title)).toEqual(["Plan", "Assumptions"]);
    expect(phoneSectionOf("assumptions")).toBe("plan");
    expect(phoneSectionOf("account")).toBe("more");
    for (const id of NAV_GROUPS.flatMap((group) => group.pages)) expect(PAGES[id].icon).toBeDefined();
  });
});

describe("planEvents", () => {
  it("lists what is still ahead, by age", () => {
    const plan = getDefaultPlan();
    expect(planEvents(plan).map((event) => [event.label, event.age])).toEqual([
      ["Retire", 60], ["Medicare", 65], ["Social Security", 67], ["Required withdrawals", 75],
    ]);
    plan.settings.currentAge = 70;
    plan.settings.currentYear = 2026;
    expect(planEvents(plan).map((event) => event.label)).toEqual(["Required withdrawals"]);
  });
});
