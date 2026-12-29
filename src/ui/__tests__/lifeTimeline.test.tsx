import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../../engine";
import type { Expense, IncomeSource, Liability, PlanData, RealAsset } from "../../types";
import { Icon, type IconName } from "../components";
import {
  buildLifeTimeline, LifeTimeline, LifeTimelinePlot, placeTimelineMarks, type TimelineMark,
} from "../charts";

type El = ReactElement<Record<string, unknown>>;

function nodes(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!isValidElement(node)) return [];
  const el = node as El;
  const children = el.props.children as ReactNode;
  return [el, ...(children === undefined ? [] : nodes(children))];
}

const basePlan = (): PlanData => {
  const plan = getDefaultPlan();
  plan.settings = {
    ...plan.settings,
    currentYear: 2027,
    currentAge: 40,
    maxAge: 95,
    retirementAge: 60,
    filingStatus: "single",
    partnerAge: undefined,
    partnerRetirementAge: undefined,
    milestones: undefined,
    health: undefined,
    abroad: undefined,
    socialSecurityAmount: 30_000,
    socialSecurityStartAge: 67,
  };
  plan.accounts = [];
  plan.income = [];
  plan.expenses = [];
  plan.realAssets = [];
  plan.liabilities = [];
  plan.cashFlowPriorities = [];
  return plan;
};

const salary = (changes: Partial<IncomeSource> = {}): IncomeSource => ({
  id: "salary",
  incomeType: "salary",
  name: "Pay",
  owner: "me",
  amount: 100_000,
  currencyMode: "todaysCurrency",
  changeMode: "none",
  startYear: 2027,
  endEvent: "retirement",
  isTaxable: true,
  ...changes,
});

const expense = (changes: Partial<Expense> = {}): Expense => ({
  id: "expense",
  name: "Living",
  category: "other",
  amount: 40_000,
  currencyMode: "todaysCurrency",
  changeMode: "none",
  startYear: 2027,
  isEssential: true,
  ...changes,
});

const asset = (changes: Partial<RealAsset> = {}): RealAsset => ({
  id: "asset",
  assetType: "house",
  name: "Home",
  purchaseYear: 2015,
  purchasePrice: 200_000,
  currentValue: 300_000,
  growthRate: 0.03,
  ...changes,
});

const loan = (changes: Partial<Liability> = {}): Liability => ({
  id: "loan",
  name: "Mortgage",
  liabilityType: "mortgage",
  currentBalance: 100_000,
  interestRate: 0.04,
  monthlyPayment: 300,
  payoffYear: 2047,
  isPaidOff: false,
  interestIsTaxDeductible: false,
  ...changes,
});

describe("buildLifeTimeline", () => {
  it("places retirement, a partner's retirement, milestones, Medicare and Social Security", () => {
    const plan = basePlan();
    plan.settings = {
      ...plan.settings,
      partnerAge: 38,
      partnerRetirementAge: 55,
      filingStatus: "marriedFilingJointly",
      milestones: [{ id: "sab", name: "Sabbatical", age: 50 }],
    };
    const data = buildLifeTimeline(plan);
    expect(data.minAge).toBe(40);
    expect(data.maxAge).toBe(95);

    const retire = data.marks.find((mark) => mark.id === "retire");
    expect(retire).toMatchObject({ age: 60, label: "Retire", tone: "accent", target: { page: "you" } });

    // The partner is 38 and retires at 55, when the owner is 57.
    expect(data.marks.find((mark) => mark.id === "partner-retire")).toMatchObject({
      age: 57, label: "Partner retires", tone: "cobalt", target: { page: "you" },
    });
    expect(data.marks.find((mark) => mark.id === "milestone-sab")).toMatchObject({
      age: 50, label: "Sabbatical", tone: "ink", target: { page: "milestones" },
    });
    expect(data.marks.find((mark) => mark.id === "medicare")).toMatchObject({
      age: 65, label: "Medicare", tone: "ink", target: { page: "health" },
    });
    expect(data.marks.find((mark) => mark.id === "social-security")).toMatchObject({
      age: 67, label: "Social Security", tone: "cobalt", target: { page: "income" },
    });
    // Sorted by age.
    expect(data.marks.map((mark) => mark.age)).toEqual([...data.marks.map((mark) => mark.age)].sort((a, b) => a - b));
  });

  it("omits a partner retirement that falls in the same year as your own", () => {
    const plan = basePlan();
    // Partner is 38 and stops at 58, the same year the owner is 60 and stops.
    plan.settings = { ...plan.settings, partnerAge: 38, partnerRetirementAge: 58 };
    expect(buildLifeTimeline(plan).marks.some((mark) => mark.id === "partner-retire")).toBe(false);
  });

  it("draws working pay, loan and care spans, plus one-time and property pins", () => {
    const plan = basePlan();
    plan.income = [
      salary(),
      {
        ...salary({ id: "bonus", incomeType: "other", name: "Inheritance", amount: 50_000, startYear: 2032, endYear: 2032, endEvent: undefined }),
      },
    ];
    plan.expenses = [
      expense({ id: "roof", name: "New roof", startYear: 2030, endYear: 2030 }),
      expense({ id: "care", name: "Care phase", category: "healthcare", startYear: 2072, endYear: 2077 }),
    ];
    plan.liabilities = [loan()];
    plan.realAssets = [
      asset({ id: "home", purchaseYear: 2015, sellYear: 2035 }),
      asset({ id: "cabin", assetType: "other", name: "Cabin", purchaseYear: 2037, purchasePrice: 150_000, currentValue: 0 }),
      asset({ id: "flat", assetType: "overseas", name: "Flat", purchaseYear: 2015, currentValue: 200_000, sellYear: 2040 }),
    ];
    plan.settings = {
      ...plan.settings,
      abroad: { country: "Portugal", fromAge: 62, livingCost: 0.8, extraTax: 0 },
    };

    const data = buildLifeTimeline(plan);

    expect(data.spans.find((span) => span.id === "work")).toMatchObject({ fromAge: 40, toAge: 59, tone: "work" });
    // The only house carries the mortgage, so selling it in 2035 (age 48) pays the loan off then.
    expect(data.spans.find((span) => span.id === "loans")).toMatchObject({ fromAge: 40, toAge: 48, tone: "terracotta" });
    expect(data.spans.find((span) => span.id === "care-care")).toMatchObject({ fromAge: 85, toAge: 90, tone: "amber" });

    expect(data.marks.find((mark) => mark.id === "loan-loan")).toMatchObject({
      age: 48, label: "Mortgage paid off on sale", tone: "ink",
      target: { page: "property", itemType: "liability", itemId: "loan" },
    });
    // One-time windfall (2032, age 45) and one-time cost (2030, age 43).
    expect(data.marks.find((mark) => mark.id === "income-bonus")).toMatchObject({
      age: 45, label: "Inheritance", tone: "amber", target: { page: "income", itemType: "income", itemId: "bonus" },
    });
    expect(data.marks.find((mark) => mark.id === "expense-roof")).toMatchObject({
      age: 43, label: "New roof", tone: "amber", target: { page: "spending", itemType: "expense", itemId: "roof" },
    });
    // Future purchase (2037, age 50) and overseas sale (2040, age 53).
    expect(data.marks.find((mark) => mark.id === "buy-cabin")).toMatchObject({
      age: 50, label: "Buy Cabin", tone: "amber", target: { page: "property", itemType: "asset", itemId: "cabin" },
    });
    expect(data.marks.find((mark) => mark.id === "sell-flat")).toMatchObject({
      age: 53, label: "Sell Flat", tone: "amber", target: { page: "property", itemType: "asset", itemId: "flat" },
    });
    expect(data.marks.find((mark) => mark.id === "sell-home")).toMatchObject({
      age: 48, label: "Sell Home", tone: "amber", target: { page: "property", itemType: "asset", itemId: "home" },
    });
    expect(data.marks.find((mark) => mark.id === "abroad")).toMatchObject({
      age: 62, label: "Move abroad", tone: "amber", target: { page: "abroad" },
    });
    // The recurring healthcare phase is a span, not a one-time cost.
    expect(data.marks.some((mark) => mark.id === "expense-care")).toBe(false);
    // The ordinary salary never becomes a one-time windfall.
    expect(data.marks.some((mark) => mark.id === "income-salary")).toBe(false);
  });

  it("pays a linked loan off on the sale of its asset and uses an explicit Social Security start", () => {
    const plan = basePlan();
    plan.realAssets = [asset({ id: "home", sellYear: 2035 })];
    plan.liabilities = [loan({ linkedAssetId: "home" })];
    plan.income = [
      {
        ...salary({ id: "ss", incomeType: "socialSecurity", name: "Social Security", amount: 24_000, startYear: 2034, endEvent: undefined }),
      },
    ];
    const data = buildLifeTimeline(plan);
    expect(data.marks.find((mark) => mark.id === "loan-loan")).toMatchObject({
      age: 48, label: "Mortgage paid off on sale", tone: "ink",
      target: { page: "property", itemType: "liability", itemId: "loan" },
    });
    expect(data.marks.find((mark) => mark.id === "social-security")).toMatchObject({ age: 47 });
  });

  it("clamps spans and filters out moments outside the plan's years", () => {
    const plan = basePlan();
    plan.settings = {
      ...plan.settings,
      retirementAge: 100,
      maxAge: 80,
      abroad: { country: "Portugal", fromAge: 75, livingCost: 1, extraTax: 0 },
      milestones: [{ id: "old", name: "Old", age: 30 }, { id: "future", name: "Future", age: 90 }],
    };
    plan.expenses = [
      expense({ id: "care", category: "healthcare", startYear: 2020, endYear: 2035 }),
    ];
    plan.liabilities = [loan({ payoffYear: 2080 })];
    const data = buildLifeTimeline(plan);
    expect(data.marks.some((mark) => mark.id === "retire")).toBe(false);
    expect(data.marks.some((mark) => mark.id === "milestone-old")).toBe(false);
    expect(data.marks.some((mark) => mark.id === "milestone-future")).toBe(false);
    expect(data.marks.find((mark) => mark.id === "abroad")).toMatchObject({ age: 75 });
    expect(data.marks.find((mark) => mark.id === "medicare")).toBeTruthy();
    // Spans are clamped to [40, 80].
    const care = data.spans.find((span) => span.id === "care-care");
    expect(care).toMatchObject({ fromAge: 40, toAge: 48 });
    expect(data.spans.find((span) => span.id === "loans")).toMatchObject({ fromAge: 40, toAge: 80 });
    for (const mark of data.marks) {
      expect(mark.age).toBeGreaterThanOrEqual(40);
      expect(mark.age).toBeLessThanOrEqual(80);
    }
  });

  it("runs the debt span to the last age for a loan that never pays off, with no payoff pin", () => {
    const plan = basePlan();
    // Payment exactly covers the monthly interest, so the balance never falls.
    plan.liabilities = [loan({ interestRate: 0.06, monthlyPayment: 500, payoffYear: undefined })];
    const data = buildLifeTimeline(plan);
    expect(data.spans.find((span) => span.id === "loans")).toMatchObject({ fromAge: 40, toAge: 95, tone: "terracotta", label: "Mortgage" });
    expect(data.marks.some((mark) => mark.id === "loan-loan")).toBe(false);
  });

  it("keeps the debt span running when one loan pays off and another never does", () => {
    const plan = basePlan();
    plan.liabilities = [
      loan(),
      loan({ id: "card", name: "Card", currentBalance: 20_000, interestRate: 0.24, monthlyPayment: 400, payoffYear: undefined }),
    ];
    const data = buildLifeTimeline(plan);
    expect(data.spans.find((span) => span.id === "loans")).toMatchObject({ fromAge: 40, toAge: 95, label: "Loans" });
    expect(data.marks.find((mark) => mark.id === "loan-loan")).toMatchObject({ age: 60, label: "Mortgage paid off" });
    expect(data.marks.some((mark) => mark.id === "loan-card")).toBe(false);
  });

  it("gives no pin or span to a zero-amount windfall, cost or care phase", () => {
    const plan = basePlan();
    plan.income = [{
      ...salary({ id: "windfall", incomeType: "other", name: "Windfall", amount: 0, startYear: 2032, endYear: 2032, endEvent: undefined }),
    }];
    plan.expenses = [
      expense({ id: "roof", name: "New roof", amount: 0, startYear: 2030, endYear: 2030 }),
      expense({ id: "free-care", name: "Free care", category: "healthcare", amount: 0, startYear: 2072, endYear: 2077 }),
    ];
    const data = buildLifeTimeline(plan);
    expect(data.marks.some((mark) => mark.id === "income-windfall")).toBe(false);
    expect(data.marks.some((mark) => mark.id === "expense-roof")).toBe(false);
    expect(data.spans.some((span) => span.id === "care-free-care")).toBe(false);
  });

  it("plots no sale mark for a past sale year or a sale year before the purchase year", () => {
    const plan = basePlan();
    plan.realAssets = [
      asset({ id: "gone", name: "Sold already", purchaseYear: 2015, sellYear: 2020 }),
      asset({ id: "backwards", name: "Backwards", purchaseYear: 2040, sellYear: 2035 }),
    ];
    plan.liabilities = [loan({ linkedAssetId: "backwards" })];
    const data = buildLifeTimeline(plan);
    expect(data.marks.some((mark) => mark.id === "sell-gone")).toBe(false);
    expect(data.marks.some((mark) => mark.id === "sell-backwards")).toBe(false);
    // The future buy is real, and its loan is not credited with a sale that precedes it.
    expect(data.marks.find((mark) => mark.id === "buy-backwards")).toMatchObject({ age: 53, label: "Buy Backwards" });
    expect(data.marks.find((mark) => mark.id === "loan-loan")).toMatchObject({ age: 60, label: "Mortgage paid off" });
  });

  it("shows no past turning points for someone already retired", () => {
    const plan = basePlan();
    plan.settings = {
      ...plan.settings, currentAge: 70, retirementAge: 60,
      socialSecurityAmount: 30_000, socialSecurityStartAge: 67,
    };
    plan.income = [salary()];
    const data = buildLifeTimeline(plan);
    expect(data.marks.some((mark) => ["retire", "social-security", "medicare"].includes(mark.id))).toBe(false);
    expect(data.spans.some((span) => span.id === "work")).toBe(false);
    for (const mark of data.marks) expect(mark.age).toBeGreaterThanOrEqual(70);
  });

  it("handles a plan that starts and ends at the same age", () => {
    const plan = basePlan();
    plan.settings = { ...plan.settings, currentAge: 70, maxAge: 70, retirementAge: 70, socialSecurityAmount: undefined };
    const data = buildLifeTimeline(plan);
    expect(data.spans).toEqual([]);
    expect(data.marks).toEqual([expect.objectContaining({ id: "retire", age: 70 })]);

    plan.settings = { ...plan.settings, retirementAge: 60 };
    const empty = buildLifeTimeline(plan);
    expect(empty.marks).toEqual([]);
    expect(empty.spans).toEqual([]);
  });

  it("starts Social Security at the earliest source and ignores the legacy amount beside sources", () => {
    const plan = basePlan();
    plan.settings = { ...plan.settings, socialSecurityAmount: 30_000, socialSecurityStartAge: 62 };
    plan.income = [
      { ...salary({ id: "ss-mine", incomeType: "socialSecurity", name: "Mine", amount: 20_000, startYear: 2034, endEvent: undefined }) },
      { ...salary({ id: "ss-partner", incomeType: "socialSecurity", name: "Partner", amount: 10_000, startYear: 2030, endEvent: undefined }) },
    ];
    const data = buildLifeTimeline(plan);
    expect(data.marks.filter((mark) => mark.id === "social-security")).toHaveLength(1);
    expect(data.marks.find((mark) => mark.id === "social-security")).toMatchObject({ age: 43 });
  });

  it("falls back to plain years for items tied to a deleted milestone", () => {
    const plan = basePlan();
    plan.income = [{
      ...salary({ id: "gift", incomeType: "other", name: "Gift", amount: 10_000, startYear: 2032, endYear: 2032, endEvent: undefined, startMilestoneId: "gone", endMilestoneId: "gone" }),
    }];
    const data = buildLifeTimeline(plan);
    expect(data.marks.find((mark) => mark.id === "income-gift")).toMatchObject({ age: 45, label: "Gift" });
  });
});

describe("placeTimelineMarks", () => {
  const mark = (id: string, age: number, label: string): TimelineMark => ({
    id, age, label, tone: "ink",
  });

  const overlaps = (a: { from: number; to: number }, b: { from: number; to: number }) =>
    a.from < b.to + 8 && b.from < a.to + 8;

  it("alternates nearby labels above and below the axis so none overlap", () => {
    const placed = placeTimelineMarks([
      mark("a", 60, "Retire"),
      mark("b", 60.4, "Partner retires"),
      mark("c", 60.8, "Social Security"),
      mark("d", 61.2, "Medicare"),
    ], 40, 95, 620);
    expect(placed).toHaveLength(4);
    expect(placed.filter((item) => item.showLabel).length).toBeGreaterThanOrEqual(3);
    // The first two close labels sit on opposite sides of the axis.
    expect(placed[0].side).not.toBe(placed[1].side);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        if (!a.showLabel || !b.showLabel || a.row !== b.row) continue;
        expect(overlaps(a, b)).toBe(false);
      }
    }
    for (let i = 1; i < placed.length; i++) expect(placed[i].x).toBeGreaterThanOrEqual(placed[i - 1].x);
  });

  it("drops the visible label rather than overlap when there is no room", () => {
    const marks = Array.from({ length: 8 }, (_, index) => mark(`m${index}`, 60 + index * 0.1, "Long milestone name"));
    const placed = placeTimelineMarks(marks, 40, 95, 150);
    expect(placed).toHaveLength(8);
    const visible = placed.filter((item) => item.showLabel);
    expect(visible.length).toBeLessThan(8);
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        if (visible[i].row !== visible[j].row) continue;
        expect(overlaps(visible[i], visible[j])).toBe(false);
      }
    }
  });

  it("keeps every pin inside the viewBox on a width narrower than two pads", () => {
    const placed = placeTimelineMarks([
      mark("first", 40, "First moment"),
      mark("last", 95, "Last moment"),
    ], 40, 95, 16);
    for (const item of placed) {
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.x).toBeLessThanOrEqual(16);
      if (!item.showLabel) continue;
      expect(item.from).toBeGreaterThanOrEqual(0);
      expect(item.to).toBeLessThanOrEqual(16);
    }
  });

  it("does not mutate the marks it is given", () => {
    const marks = [mark("b", 70, "Later"), mark("a", 60, "Earlier")];
    const before = marks.map((item) => item.id);
    const placed = placeTimelineMarks(marks, 40, 95, 600);
    expect(marks.map((item) => item.id)).toEqual(before);
    expect(placed.map((item) => item.id)).toEqual(["a", "b"]);
  });
});

describe("<LifeTimeline>", () => {
  const plan = (): PlanData => {
    const base = basePlan();
    base.settings = { ...base.settings, milestones: [{ id: "sab", name: "Sabbatical", age: 50 }] };
    base.liabilities = [loan()];
    return base;
  };

  it("renders accessible pins and a compact phone list", () => {
    const markup = renderToStaticMarkup(<LifeTimeline plan={plan()} onSelect={() => undefined} />);
    expect(markup).toContain('aria-label="Life timeline"');
    expect(markup).toContain('role="button"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain('aria-label="Retire, age 60"');
    expect(markup).toContain('aria-label="Sabbatical, age 50"');
    expect(markup).toContain("pmw-timeline-compact");
    expect(markup).toContain("pmw-timeline-pin");
    expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("draws no compact list when there are spans but no moments", () => {
    const markup = renderToStaticMarkup(
      <LifeTimelinePlot
        data={{
          minAge: 40, maxAge: 95, marks: [],
          spans: [{ id: "loans", label: "Loans", fromAge: 40, toAge: 95, tone: "terracotta" }],
        }}
        width={760}
        onSelect={() => undefined}
      />,
    );
    expect(markup).toContain("pmw-timeline-span-terracotta");
    expect(markup).not.toContain("<ol");
    expect(markup).not.toContain("pmw-timeline-compact-row");
  });

  it("invokes onSelect from pins, keyboard and the compact list", () => {
    const onSelect = vi.fn();
    const data = buildLifeTimeline(plan());
    const tree = LifeTimelinePlot({ data, width: 760, onSelect });
    const pins = nodes(tree).filter((el) => el.type === "g" && el.props.role === "button");
    expect(pins.length).toBeGreaterThan(0);

    const retire = pins.find((el) => el.props["aria-label"] === "Retire, age 60");
    expect(retire).toBeTruthy();
    expect(retire?.props.tabIndex).toBe(0);
    expect(nodes(retire?.props.children as ReactNode).some((el) => el.type === "title")).toBe(true);
    (retire?.props.onClick as () => void)();
    expect(onSelect).toHaveBeenLastCalledWith({ page: "you" });

    const key = retire?.props.onKeyDown as (event: { key: string; preventDefault: () => void }) => void;
    const preventDefault = vi.fn();
    key({ key: "Enter", preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(onSelect).toHaveBeenLastCalledWith({ page: "you" });

    const space = vi.fn();
    key({ key: " ", preventDefault: space });
    expect(space).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(3);

    const ignored = vi.fn();
    key({ key: "ArrowDown", preventDefault: ignored });
    expect(ignored).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(3);

    const compact = nodes(tree).filter((el) => el.type === "button" && el.props.className === "pmw-timeline-compact-row");
    const sabbatical = compact.find((el) => el.props["aria-label"] === "Sabbatical, age 50");
    expect(sabbatical).toBeTruthy();
    (sabbatical?.props.onClick as () => void)();
    expect(onSelect).toHaveBeenLastCalledWith({ page: "milestones" });

    const loanPin = pins.find((el) => typeof el.props["aria-label"] === "string" && (el.props["aria-label"] as string).startsWith("Mortgage paid off"));
    (loanPin?.props.onClick as () => void)();
    expect(onSelect).toHaveBeenLastCalledWith({ page: "property", itemType: "liability", itemId: "loan" });
  });
});

describe("the new line icons", () => {
  const names: IconName[] = ["windfall", "medical", "globe", "flag", "once", "couple"];

  it("draws each on a 24px grid with a 1.7px currentColor stroke", () => {
    for (const name of names) {
      const markup = renderToStaticMarkup(<Icon name={name} size={15} />);
      expect(markup, name).toContain('viewBox="0 0 24 24"');
      expect(markup, name).toContain('stroke="currentColor"');
      expect(markup, name).toContain('stroke-width="1.7"');
      expect(markup, name).toContain("<path");
      expect(markup, name).toContain('width="15"');
      expect(markup, name).toContain('aria-hidden="true"');
    }
  });
});
