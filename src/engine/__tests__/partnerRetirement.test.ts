import { describe, expect, it } from "vitest";
import type { CashFlowPriority, Expense, IncomeSource, PlanData, PlanSettings } from "../../types";
import { planEvents } from "../../features/planEvents";
import { getDefaultPlan } from "../defaults";
import { planFromAnswers } from "../firstPlan";
import { agePrice, coverNeeds, healthCoverStartAge } from "../health";
import { rulesFor } from "../rules";
import { datedYears, eventYear, milestoneYear, partnerRetirementYear, preparePlan } from "../prepare";
import { runProjection } from "../projection";

/** A plan with cash, no growth, no inflation and no tax, so every figure can be checked by hand. */
function plain(settings: Partial<PlanSettings> = {}, rest: Partial<PlanData> = {}): PlanData {
  const base = getDefaultPlan();
  const cash = planFromAnswers({
    age: 50, yearlyPay: 0, monthlySpending: 0, savings: 1_000_000, savingsKind: "cash", retirementAge: 60,
  }, 2027).accounts[0];
  return {
    ...base,
    settings: {
      ...base.settings,
      name: "Test plan",
      currentYear: 2027,
      currentAge: 50,
      retirementAge: 62,
      maxAge: 70,
      inflationRate: 0,
      expectedReturn: 0,
      stockAllocation: 1,
      bondAllocation: 0,
      socialSecurityAmount: 0,
      socialSecurityStartAge: undefined,
      filingStatus: "marriedFilingJointly",
      surplus: undefined,
      ...settings,
    },
    accounts: [{ ...cash, id: "cash" }],
    income: [],
    expenses: [],
    liabilities: [],
    realAssets: [],
    cashFlowPriorities: [],
    ...rest,
  };
}

const salary = (owner: "me" | "partner", amount: number, more: Partial<IncomeSource> = {}): IncomeSource => ({
  id: `salary-${owner}`,
  incomeType: "salary",
  name: owner === "me" ? "Your pay" : "Partner's pay",
  owner,
  amount,
  currencyMode: "todaysCurrency",
  changeMode: "none",
  isTaxable: false,
  startYear: 2027,
  ...more,
});

describe("partner retirement age", () => {
  it("resolves partnerRetirementYear from the partner's own age, and falls back to your retirement year", () => {
    const settings = plain({ currentAge: 50, partnerAge: 48, retirementAge: 62 }).settings;
    expect(partnerRetirementYear({ ...settings, partnerRetirementAge: 55 })).toBe(2034);
    expect(partnerRetirementYear({ ...settings, partnerRetirementAge: 70 })).toBe(2049);
    expect(partnerRetirementYear(settings)).toBe(2039);
    expect(eventYear("retirement", settings)).toBe(2039);
    expect(eventYear("partnerRetirement", { ...settings, partnerRetirementAge: 55 })).toBe(2034);
    expect(eventYear("medicare", settings)).toBe(2042);
  });

  it("stops partner pay in an earlier partner retirement year while owner pay follows owner retirement", () => {
    const plan = plain({ partnerAge: 48, partnerRetirementAge: 55 }, {
      income: [
        salary("me", 100_000, { endEvent: "retirement" }),
        salary("partner", 30_000, { endEvent: "partnerRetirement" }),
      ],
    });
    const prepared = preparePlan(plan);
    const owner = prepared.income.find((item) => item.owner === "me")!;
    const partner = prepared.income.find((item) => item.owner === "partner")!;
    expect(owner.endYear).toBe(2038);
    expect(partner.endYear).toBe(2033);

    const years = runProjection({ ...plan, settings: { ...plan.settings, maxAge: 63 } });
    const incomeAt = (age: number): number => years[age - 50].income;
    expect(incomeAt(50)).toBe(130_000);
    expect(incomeAt(56)).toBe(130_000);
    // Partner retires in 2034, at your age 57.
    expect(incomeAt(57)).toBe(100_000);
    expect(incomeAt(61)).toBe(100_000);
    // Owner retires in 2039, at your age 62.
    expect(incomeAt(62)).toBe(0);
  });

  it("keeps partner pay going after owner retirement when the partner retires later", () => {
    const plan = plain({ partnerAge: 48, partnerRetirementAge: 70, maxAge: 74 }, {
      income: [
        salary("me", 100_000, { endEvent: "retirement" }),
        salary("partner", 30_000, { endEvent: "partnerRetirement" }),
      ],
    });
    const prepared = preparePlan(plan);
    expect(prepared.income.find((item) => item.owner === "me")!.endYear).toBe(2038);
    expect(prepared.income.find((item) => item.owner === "partner")!.endYear).toBe(2048);

    const years = runProjection(plan);
    const incomeAt = (age: number): number => years[age - 50].income;
    expect(incomeAt(61)).toBe(130_000);
    expect(incomeAt(62)).toBe(30_000);
    expect(incomeAt(71)).toBe(30_000);
    expect(incomeAt(72)).toBe(0);
  });

  it("keeps saving for a partner who works on, with their employer's match", () => {
    const plan = getDefaultPlan();
    plan.settings = { ...plan.settings, currentYear: 2027, currentAge: 58, retirementAge: 60, partnerAge: 54, partnerRetirementAge: 64, inflationRate: 0 };
    plan.accounts = [...plan.accounts, { ...plan.accounts[0], id: "theirs", owner: "partner", startingBalance: 0, costBasis: 0 }];
    plan.income = [plan.income[0], {
      id: "pay", name: "Their pay", incomeType: "salary", owner: "partner", startYear: 2027, endEvent: "partnerRetirement", amount: 100_000,
      currencyMode: "todaysCurrency", changeMode: "none", isTaxable: true, employerMatchPercent: 50, employerMatchLimit: 6,
    }];
    const rule = { ...plan.cashFlowPriorities[0], startYear: 2027, contributionType: "amountInTodaysCurrency", contributionAmount: 10_000 } as const;
    plan.cashFlowPriorities = [{ ...rule, id: "a", targetAccountId: "401k" }, { ...rule, id: "b", targetAccountId: "theirs" }];
    const years = runProjection(plan);
    const saved = (age: number) => { const year = years.find((item) => item.age === age)!; return [year.contributions, year.employerMatch]; };
    expect(saved(59)[0]).toBeCloseTo(20_000, 6);
    expect(saved(60)).toEqual([10_000, 3000]);
    expect(saved(67)).toEqual([10_000, 3000]);
    expect(saved(68)).toEqual([0, 0]);
  });

  it("omitting partnerRetirementAge keeps partner pay ending in the owner's retirement year", () => {
    const plan = plain({ partnerAge: 48 }, {
      income: [
        salary("me", 100_000, { endEvent: "retirement" }),
        salary("partner", 30_000, { endEvent: "partnerRetirement" }),
      ],
    });
    const prepared = preparePlan(plan);
    expect(prepared.income.find((item) => item.owner === "partner")!.endYear).toBe(2038);
    const years = runProjection({ ...plan, settings: { ...plan.settings, maxAge: 63 } });
    expect(years[61 - 50].income).toBe(130_000);
    expect(years[62 - 50].income).toBe(0);
  });

  it("binds the partner's starting salary to partnerRetirement in a couple's first plan", () => {
    const plan = planFromAnswers({
      age: 50, partnerAge: 48, yearlyPay: 140_000, monthlySpending: 6_500, savings: 180_000, savingsKind: "401k", retirementAge: 62,
    }, 2027);
    expect(plan.income.find((item) => item.id === "pay-me")!.endEvent).toBe("retirement");
    expect(plan.income.find((item) => item.id === "pay-partner")!.endEvent).toBe("partnerRetirement");
    // Until a separate partner age is given, both resolve to the same last working year.
    const prepared = preparePlan(plan);
    expect(prepared.income.find((item) => item.id === "pay-me")!.endYear).toBe(2038);
    expect(prepared.income.find((item) => item.id === "pay-partner")!.endYear).toBe(2038);
  });
});

describe("custom life milestones", () => {
  const milestones = [
    { id: "sabbatical", name: "Sabbatical", age: 55 },
    { id: "travel", name: "Travel", age: 60 },
  ];
  const income: IncomeSource = salary("me", 100_000, { startMilestoneId: "travel", endMilestoneId: "sabbatical" });
  const expense: Expense = {
    id: "living", name: "Travel spending", category: "discretionary", amount: 2_000,
    currencyMode: "todaysCurrency", changeMode: "none", startYear: 2027, isEssential: false,
    startMilestoneId: "sabbatical", endMilestoneId: "travel",
  };
  const savingRule: CashFlowPriority = {
    id: "save", name: "Save extra", priority: 1, action: "saveToAccount", targetAccountId: "cash",
    contributionType: "amountInTodaysCurrency", contributionAmount: 5_000, startYear: 2027,
    startMilestoneId: "sabbatical", endMilestoneId: "travel",
    contributionsAreFixed: true, reduceEmployerContributionIfShort: false,
  };

  it("resolves milestone years, and keeps unrelated items untouched", () => {
    const plan = plain({ milestones }, { income: [], expenses: [], cashFlowPriorities: [] });
    expect(milestoneYear("sabbatical", plan.settings)).toBe(2032);
    expect(milestoneYear("travel", plan.settings)).toBe(2037);
    expect(milestoneYear("missing", plan.settings)).toBeUndefined();
    expect(datedYears({ startYear: 2028, endYear: 2030 }, plan.settings)).toEqual({ startYear: 2028, endYear: 2030 });
  });

  it("resolves startMilestoneId and endMilestoneId on income, expenses and saving rules", () => {
    const prepared = preparePlan(plain({ milestones }, {
      income: [income], expenses: [expense], cashFlowPriorities: [savingRule],
    }));
    expect(prepared.income[0]).toMatchObject({ startYear: 2037, endYear: 2031 });
    expect(prepared.expenses[0]).toMatchObject({ startYear: 2032, endYear: 2036 });
    expect(prepared.cashFlowPriorities[0]).toMatchObject({ startYear: 2032, endYear: 2036 });
  });

  it("moves every linked item when a milestone's age changes", () => {
    const moved = [
      { id: "sabbatical", name: "Sabbatical", age: 57 },
      { id: "travel", name: "Travel", age: 61 },
    ];
    const prepared = preparePlan(plain({ milestones: moved }, {
      income: [income], expenses: [expense], cashFlowPriorities: [savingRule],
    }));
    expect(prepared.income[0]).toMatchObject({ startYear: 2038, endYear: 2033 });
    expect(prepared.expenses[0]).toMatchObject({ startYear: 2034, endYear: 2037 });
    expect(prepared.cashFlowPriorities[0]).toMatchObject({ startYear: 2034, endYear: 2037 });
  });

  it("applies a milestone-bound saving rule only in its resolved years", () => {
    const plan = plain({ milestones }, {
      income: [salary("me", 100_000, { endEvent: "retirement" })],
      cashFlowPriorities: [savingRule],
    });
    const years = runProjection({ ...plan, settings: { ...plan.settings, maxAge: 60 } });
    const contributions = Object.fromEntries(years.map((year) => [year.year, year.contributions]));
    expect(contributions[2031]).toBe(0);
    expect(contributions[2032]).toBe(5_000);
    expect(contributions[2036]).toBe(5_000);
    expect(contributions[2037]).toBe(0);
  });

  it("takes precedence over events and plain years", () => {
    const plan = plain({ milestones }, {});
    const item = {
      startYear: 2028, endYear: 2030,
      startEvent: "retirement" as const, endEvent: "medicare" as const,
      startMilestoneId: "travel", endMilestoneId: "sabbatical",
    };
    expect(datedYears(item, plan.settings)).toEqual({ startYear: 2037, endYear: 2031 });
  });

  it("falls back to startYear and endYear when a milestone id is missing", () => {
    const plan = plain({ milestones }, {
      income: [salary("me", 100_000, { startYear: 2028, endYear: 2030, startMilestoneId: "gone", endMilestoneId: "gone-too" })],
      expenses: [{ ...expense, startYear: 2028, endYear: 2030, startMilestoneId: "gone", endMilestoneId: undefined }],
      cashFlowPriorities: [{ ...savingRule, startYear: 2028, endYear: 2030, startMilestoneId: "gone", endMilestoneId: undefined }],
    });
    const prepared = preparePlan(plan);
    expect(prepared.income[0]).toMatchObject({ startYear: 2028, endYear: 2030 });
    expect(prepared.expenses[0]).toMatchObject({ startYear: 2028, endYear: 2030 });
    expect(prepared.cashFlowPriorities[0]).toMatchObject({ startYear: 2028, endYear: 2030 });
  });

  it("leaves an item whose start passes its end inactive, never NaN", () => {
    // The income fixture starts at Travel (60) and ends at Sabbatical (55): start after end.
    const plan = plain({ milestones, maxAge: 70 }, { income: [income] });
    const years = runProjection(plan);
    expect(years.every((year) => Number.isFinite(year.income) && Number.isFinite(year.savings))).toBe(true);
    expect(years.map((year) => year.income)).toEqual(years.map(() => 0));
  });

  it("falls back to a plain endYear when only the start milestone exists", () => {
    const plan = plain({ milestones }, {});
    expect(datedYears({ startYear: 2028, endYear: 2030, startMilestoneId: "sabbatical", endMilestoneId: "gone" }, plan.settings))
      .toEqual({ startYear: 2032, endYear: 2030 });
  });
});

describe("employer cover until both partners retire", () => {
  const couple = (more: Partial<PlanSettings> = {}): PlanSettings => plain({
    currentAge: 50, partnerAge: 48, retirementAge: 58, partnerRetirementAge: 61, ...more,
  }).settings;

  it("starts cover at the later retirement only when coverUntilBothRetire is on", () => {
    expect(healthCoverStartAge(couple())).toBe(58);
    expect(healthCoverStartAge(couple({ health: { premium: 10_000 } }))).toBe(58);
    expect(healthCoverStartAge(couple({ health: { premium: 10_000, coverUntilBothRetire: false } }))).toBe(58);
    // Partner retires when you are 50 + (61 - 48) = 63.
    expect(healthCoverStartAge(couple({ health: { premium: 10_000, coverUntilBothRetire: true } }))).toBe(63);
  });

  it("does not defer cover when the partner retires before you", () => {
    const settings = couple({ partnerRetirementAge: 55, health: { premium: 10_000, coverUntilBothRetire: true } });
    // Partner retires when you are 57, before your own age 58.
    expect(healthCoverStartAge(settings)).toBe(58);
  });

  it("ignores coverUntilBothRetire without both ages, or on a single return", () => {
    const noPartnerAge = couple({ partnerAge: undefined, health: { premium: 10_000, coverUntilBothRetire: true } });
    expect(healthCoverStartAge(noPartnerAge)).toBe(58);
    const noPartnerRetirement = couple({ partnerRetirementAge: undefined, health: { premium: 10_000, coverUntilBothRetire: true } });
    expect(healthCoverStartAge(noPartnerRetirement)).toBe(58);
    const single = couple({ filingStatus: "single", health: { premium: 10_000, coverUntilBothRetire: true } });
    expect(healthCoverStartAge(single)).toBe(58);
  });

  it("defers ACA Marketplace buying in coverNeeds until both have retired", () => {
    const health = { premium: 10_000, coverUntilBothRetire: true };
    const settings = couple({ health });
    // At your age 58 the partner is 56, still under employer cover.
    expect(coverNeeds(settings, 58, 56).buying).toEqual([]);
    // At your age 62 the partner is 60, still working.
    expect(coverNeeds(settings, 62, 60).buying).toEqual([]);
    // At your age 63 the partner is 61 and retires: both buy cover, both under 65.
    expect(coverNeeds(settings, 63, 61).buying).toEqual([63, 61]);
    // Before your own retirement the old rule also had nobody buying.
    expect(coverNeeds({ ...settings, health: { premium: 10_000 } }, 57, 55).buying).toEqual([]);
  });

  it("keeps exact prior cover buying when coverUntilBothRetire is false or omitted", () => {
    const omitted = couple({ health: { premium: 10_000 } });
    const off = couple({ health: { premium: 10_000, coverUntilBothRetire: false } });
    for (const [age, partnerAge] of [[57, 55], [58, 56], [62, 60], [63, 61], [65, 63], [66, 64]]) {
      expect(coverNeeds(off, age, partnerAge)).toEqual(coverNeeds(omitted, age, partnerAge));
    }
    expect(coverNeeds(omitted, 58, 56).buying).toEqual([58, 56]);
    expect(coverNeeds(omitted, 63, 61).buying).toEqual([63, 61]);
  });

  it("defers health premiums in the projection until both retire", () => {
    const plan = (more: { coverUntilBothRetire?: boolean }) => plain({
      currentAge: 50, partnerAge: 48, retirementAge: 58, partnerRetirementAge: 61, maxAge: 64,
      health: { premium: 10_000, ...more },
    });
    const withFlag = runProjection(plan({ coverUntilBothRetire: true }));
    const withoutFlag = runProjection(plan({}));
    const offFlag = runProjection(plan({ coverUntilBothRetire: false }));
    const premiumAt = (years: typeof withFlag, age: number): number => years[age - 50].health.premium;

    // Cover starts at your age 63.
    expect(premiumAt(withFlag, 58)).toBe(0);
    expect(premiumAt(withFlag, 62)).toBe(0);
    expect(premiumAt(withFlag, 63)).toBeGreaterThan(0);

    // Without the flag it starts at your retirement age, 58.
    expect(premiumAt(withoutFlag, 58)).toBeGreaterThan(0);
    expect(premiumAt(withoutFlag, 62)).toBeGreaterThan(0);
    expect(offFlag.map((year) => year.health)).toEqual(withoutFlag.map((year) => year.health));
  });

  it("prices the premium at the later retirement when cover waits for both", () => {
    const plan = plain({
      currentAge: 50, partnerAge: 48, retirementAge: 58, partnerRetirementAge: 61, maxAge: 64,
      health: { premium: 10_000, coverUntilBothRetire: true },
    });
    const years = runProjection(plan);
    // Not income, so no credit: the gross price is settled by the age curve against the cover start age, 63.
    const rules = rulesFor(2040);
    const expected = (agePrice(63, 63, rules) + agePrice(61, 63, rules)) * 10_000;
    expect(years[63 - 50].health.premium).toBeCloseTo(expected, 6);
    // Priced at your own retirement (58) instead, the same year would cost more.
    const atYours = (agePrice(63, 58, rules) + agePrice(61, 58, rules)) * 10_000;
    expect(years[63 - 50].health.premium).toBeLessThan(atYours);
  });
});

describe("plan events", () => {
  it("keeps the price of cover the same after a partner's death", () => {
    const plan = getDefaultPlan();
    plan.settings = {
      ...plan.settings, currentYear: 2027, currentAge: 55, retirementAge: 58, partnerAge: 55, partnerRetirementAge: 62, inflationRate: 0,
      health: { premium: 10_000, coverUntilBothRetire: true },
    };
    const premium = (settings: Partial<PlanData["settings"]>) =>
      runProjection({ ...plan, settings: { ...plan.settings, ...settings } }).find((year) => year.age === 63)!.health.premium;
    expect(premium({ alone: { age: 63, spendingShare: 1 } })).toBeCloseTo(premium({}) / 2, 6);
  });

  it("shows partner retirement when it falls in a different year after today", () => {
    const events = planEvents(plain({ currentAge: 50, partnerAge: 48, retirementAge: 58, partnerRetirementAge: 61 }));
    expect(events).toContainEqual({ age: 63, label: "Partner retires", short: "Partner" });
    expect(events).toContainEqual({ age: 58, label: "Retire" });
  });

  it("omits partner retirement when it matches your own or is already past", () => {
    // Partner age 48 retiring at 61 lands on your age 63, so retiring at 63 matches you.
    const same = planEvents(plain({ currentAge: 50, partnerAge: 48, retirementAge: 63, partnerRetirementAge: 61 }));
    expect(same.some((event) => event.label === "Partner retires")).toBe(false);

    const omitted = planEvents(plain({ currentAge: 50, partnerAge: 48, retirementAge: 58 }));
    expect(omitted.some((event) => event.label === "Partner retires")).toBe(false);

    const past = planEvents(plain({ currentAge: 50, partnerAge: 48, retirementAge: 58, partnerRetirementAge: 45 }));
    expect(past.some((event) => event.label === "Partner retires")).toBe(false);
  });

  it("shows custom milestones that fall between today and maxAge", () => {
    const events = planEvents(plain({
      currentAge: 50, maxAge: 70,
      milestones: [
        { id: "past", name: "Past", age: 40 },
        { id: "sabbatical", name: "Sabbatical", age: 55 },
        { id: "travel", name: "Travel", age: 70 },
        { id: "future", name: "Too far", age: 75 },
      ],
    }));
    expect(events).toContainEqual({ age: 55, label: "Sabbatical", short: "Sabbatical" });
    expect(events).toContainEqual({ age: 70, label: "Travel", short: "Travel" });
    expect(events.some((event) => event.label === "Past")).toBe(false);
    expect(events.some((event) => event.label === "Too far")).toBe(false);
  });

  it("omits milestones when none are set", () => {
    const events = planEvents(plain({ currentAge: 50 }));
    expect(events.map((event) => event.label)).toEqual(["Retire", "Medicare"]);
  });
});
