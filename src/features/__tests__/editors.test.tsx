import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../../engine";
import type { CashFlowPriority, Expense, IncomeSource, Liability, PlanData } from "../../types";
import { Field, NumberInput, Segmented } from "../../ui/components";
import { DebtEditor, IncomeEditor, RuleEditor, SpendingEditor } from "../inspector/editors";
import { whenLabel } from "../plan/labels";

type El = ReactElement<Record<string, unknown>>;

/** Components that hold hooks or have props worth reading directly. */
const LEAVES = new Set<unknown>([Field, NumberInput, Segmented]);

/** Calls the plain function components in an editor's tree, keeping leaf components as elements to inspect. */
function expand(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(expand);
  if (!isValidElement(node)) return node;
  const el = node as El;
  const children = (el.props as { children?: ReactNode }).children;
  const nextChildren = children === undefined ? undefined : expand(children);
  if (typeof el.type === "function" && !LEAVES.has(el.type)) {
    return expand((el.type as unknown as (props: unknown) => ReactNode)(el.props));
  }
  if (children !== undefined && nextChildren !== children) {
    return cloneElement(el as ReactElement<{ children?: ReactNode }>, undefined, nextChildren);
  }
  return el;
}

function nodes(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!isValidElement(node)) return [];
  const el = node as El;
  const children = (el.props as { children?: ReactNode }).children;
  return [el, ...(children === undefined ? [] : nodes(children))];
}

function field(tree: ReactNode, label: string): El {
  const found = nodes(tree).find((el) => el.type === Field && (el.props as { label?: string }).label === label);
  if (!found) throw new Error(`No field labelled ${label}`);
  return found;
}

function hasField(tree: ReactNode, label: string): boolean {
  return nodes(tree).some((el) => el.type === Field && (el.props as { label?: string }).label === label);
}

function childOfType(parent: El, type: unknown): El {
  const children = (parent.props as { children?: ReactNode }).children;
  const found = nodes(children).find((el) => el.type === type);
  if (!found) throw new Error(`No child of type ${String((type as { name?: string }).name ?? type)}`);
  return found;
}

function numberInput(tree: ReactNode, label: string): El {
  return childOfType(field(tree, label), NumberInput);
}

function segmented(tree: ReactNode, label: string): El {
  return childOfType(field(tree, label), Segmented);
}

function select(tree: ReactNode, label: string): El {
  return childOfType(field(tree, label), "select");
}

function optionLabels(selectEl: El): string[] {
  return nodes((selectEl.props as { children?: ReactNode }).children)
    .filter((el) => el.type === "option")
    .map((el) => String((el.props as { children?: ReactNode }).children));
}

const planWith = (): PlanData => {
  const plan = getDefaultPlan();
  plan.settings = { ...plan.settings, currentYear: 2027, currentAge: 40, retirementAge: 60 };
  return plan;
};

const expense = (changes: Partial<Expense> = {}): Expense => ({
  id: "e1", name: "Health", category: "healthcare", amount: 12_000,
  currencyMode: "todaysCurrency", startYear: 2027, changeMode: "none", isEssential: true,
  ...changes,
});

const income = (changes: Partial<IncomeSource> = {}): IncomeSource => ({
  id: "i1", incomeType: "pension", name: "Pension", owner: "me", amount: 30_000,
  currencyMode: "todaysCurrency", startYear: 2027, changeMode: "none", isTaxable: true,
  ...changes,
});

const rule = (changes: Partial<CashFlowPriority> = {}): CashFlowPriority => ({
  id: "r1", name: "401(k)", priority: 1, action: "saveToAccount",
  contributionType: "percentOfEarnings", contributionAmount: 10, startYear: 2027,
  contributionsAreFixed: true, reduceEmployerContributionIfShort: false,
  ...changes,
});

describe("whenLabel for one-time items", () => {
  const settings = planWith().settings;

  it("says once at an age and year when it has not ended", () => {
    expect(whenLabel({ startYear: 2031, endYear: 2031 }, settings)).toBe("Once at age 44 (2031)");
    expect(whenLabel({ startYear: 2027, endYear: 2027 }, settings)).toBe("Once at age 40 (2027)");
  });

  it("keeps saying it ended when the one year is in the past", () => {
    expect(whenLabel({ startYear: 2020, endYear: 2020 }, settings)).toBe("Ended in 2020");
  });

  it("keeps the existing wording for events and ranges", () => {
    expect(whenLabel({ startYear: 2031, endYear: 2034 }, settings)).toBe("2031 to 2034");
    expect(whenLabel({ startYear: 2031, endYear: 2031, startEvent: "retirement" }, settings)).toBe("From when you retire until 2031");
    expect(whenLabel({ startYear: 2031, endYear: 2031, endEvent: "retirement" }, settings)).toBe("From 2031 until you retire");
  });

  it("uses the partner's age for a partner-owned one-time item", () => {
    const couple = { ...settings, currentAge: 40, partnerAge: 50 };
    expect(whenLabel({ startYear: 2031, endYear: 2031, owner: "partner" }, couple)).toBe("Once at partner's age 54 (2031)");
    expect(whenLabel({ startYear: 2031, endYear: 2031, owner: "me" }, couple)).toBe("Once at age 44 (2031)");
    expect(whenLabel({ startYear: 2031, endYear: 2031, owner: "partner" }, settings)).toBe("Once at age 44 (2031)");
  });
});

describe("SpendingEditor", () => {
  it("offers Every year and Just once, and switching to Just once makes one year", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense()} plan={plan} patch={patch} />);
    const howOften = segmented(tree, "How often");
    expect(howOften.props.value).toBe("recurring");
    expect(howOften.props.options).toEqual([
      { value: "recurring", label: "Every year" },
      { value: "once", label: "Just once" },
    ]);

    (howOften.props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startYear: 2027, endYear: 2027, changeMode: "none", changeRate: undefined,
    });
  });

  it("uses a past start year as the current year when switching to Just once", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2019 })} plan={plan} patch={patch} />);
    (segmented(tree, "How often").props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startYear: 2027, endYear: 2027, changeMode: "none", changeRate: undefined,
    });
  });

  it("clears a stale growth rate when switching to Just once", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2031, changeMode: "fixedGrowth", changeRate: 0.03 })} plan={plan} patch={patch} />);
    (segmented(tree, "How often").props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startYear: 2031, endYear: 2031, changeMode: "none", changeRate: undefined,
    });
  });

  it("preserves the resolved event year when toggling from an event to Just once", () => {
    const plan = planWith();
    const patch = vi.fn();
    const fromMedicare = expense({ startYear: 2027, startEvent: "medicare" });
    const tree = expand(<SpendingEditor item={fromMedicare} plan={plan} patch={patch} />);
    (segmented(tree, "How often").props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startYear: 2052, endYear: 2052, changeMode: "none", changeRate: undefined,
    });
  });

  it("shows a Just once item at one age and moves both years together", () => {
    const plan = planWith();
    const patch = vi.fn();
    const item = expense({ startYear: 2031, endYear: 2031 });
    const tree = expand(<SpendingEditor item={item} plan={plan} patch={patch} />);
    expect(segmented(tree, "How often").props.value).toBe("once");
    expect(field(tree, "At age").props.hint).toBe("In 2031");
    expect(hasField(tree, "Change each year")).toBe(false);
    expect(hasField(tree, "Amount")).toBe(true);
    expect(hasField(tree, "Amount a year")).toBe(false);
    expect(field(tree, "Amount").props.hint).toBe("In today's dollars");

    const atAge = numberInput(tree, "At age");
    expect(atAge.props.value).toBe(44);
    expect(atAge.props.min).toBe(0);
    expect(atAge.props.max).toBe(120);
    (atAge.props.onChange as (value: number) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2037, endYear: 2037 });
  });

  it("does nothing when the tab that is already on is clicked again", () => {
    const plan = planWith();
    const patch = vi.fn();
    const recurring = expand(<SpendingEditor item={expense({ endEvent: "retirement" })} plan={plan} patch={patch} />);
    (segmented(recurring, "How often").props.onChange as (mode: string) => void)("recurring");
    expect(patch).not.toHaveBeenCalled();

    const endedOnce = expand(<SpendingEditor item={expense({ startYear: 2020, endYear: 2020 })} plan={plan} patch={patch} />);
    (segmented(endedOnce, "How often").props.onChange as (mode: string) => void)("once");
    expect(patch).not.toHaveBeenCalled();
  });

  it("pushes an event-based end along when the start moves past it", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2028, endYear: 2030, endEvent: "retirement" })} plan={plan} patch={patch} />);
    (numberInput(tree, "Start age").props.onChange as (value: number) => void)(70);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2057, endEvent: undefined, endYear: 2057 });
  });

  it("switching back to Every year clears the end event and end year", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2031, endYear: 2031 })} plan={plan} patch={patch} />);
    (segmented(tree, "How often").props.onChange as (mode: string) => void)("recurring");
    expect(patch).toHaveBeenLastCalledWith({ endEvent: undefined, endYear: undefined });
  });

  it("clamps end year up when start moves past it, and clamps end age to start", () => {
    const plan = planWith();
    const patch = vi.fn();
    const recurring = expand(<SpendingEditor item={expense({ startYear: 2028, endYear: 2030 })} plan={plan} patch={patch} />);
    const startAge = numberInput(recurring, "Start age");
    expect(startAge.props.value).toBe(41);
    (startAge.props.onChange as (value: number) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2037, endYear: 2037 });

    const lastAge = numberInput(recurring, "Last age");
    expect(lastAge.props.value).toBe(43);
    expect(lastAge.props.min).toBe(41);
    (lastAge.props.onChange as (value: number) => void)(0);
    expect(patch).toHaveBeenLastCalledWith({ endYear: 2028 });
  });

  it("exposes Change each year while recurring", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense()} plan={plan} patch={patch} />);
    const changeField = field(tree, "Change each year");
    expect(changeField.props.hint).toBe("On top of inflation. 0% keeps up with prices · try +2% for healthcare");
    const change = childOfType(changeField, NumberInput);
    expect(change.props.value).toBe(0);
    expect(change.props.min).toBe(-20);
    expect(change.props.max).toBe(20);

    (change.props.onChange as (value: number) => void)(0.02);
    expect(patch).toHaveBeenLastCalledWith({ changeMode: "fixedGrowth", changeRate: 0.02 });

    (change.props.onChange as (value: number) => void)(0);
    expect(patch).toHaveBeenLastCalledWith({ changeMode: "none", changeRate: undefined });
  });

  it("shows an existing yearly growth rate", () => {
    const plan = planWith();
    const tree = expand(<SpendingEditor item={expense({ changeMode: "fixedGrowth", changeRate: 0.03 })} plan={plan} patch={vi.fn()} />);
    expect(numberInput(tree, "Change each year").props.value).toBe(0.03);
  });
});

describe("IncomeEditor", () => {
  it("supports Just once and age-first recurring dates", () => {
    const plan = planWith();
    const patch = vi.fn();

    const recurring = expand(<IncomeEditor item={income()} plan={plan} patch={patch} />);
    expect(segmented(recurring, "How often").props.value).toBe("recurring");
    expect(optionLabels(select(recurring, "Starts"))).toContain("At an age");
    expect(optionLabels(select(recurring, "Ends"))).toContain("Through an age");

    (select(recurring, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "year" } });
    expect(patch).toHaveBeenLastCalledWith({ startEvent: undefined, startYear: 2028 });

    (select(recurring, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "year" } });
    expect(patch).toHaveBeenLastCalledWith({ endEvent: undefined, endYear: 2047 });

    const customStart = expand(<IncomeEditor item={income({ startYear: 2028 })} plan={plan} patch={patch} />);
    expect(field(customStart, "Start age").props.hint).toBe("In 2028");
    const startAge = numberInput(customStart, "Start age");
    expect(startAge.props.value).toBe(41);
    (startAge.props.onChange as (value: number) => void)(42);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2029 });

    const customEnd = expand(<IncomeEditor item={income({ startYear: 2027, endYear: 2030 })} plan={plan} patch={patch} />);
    expect(field(customEnd, "Last age").props.hint).toBe("In 2030");
    const lastAge = numberInput(customEnd, "Last age");
    expect(lastAge.props.value).toBe(43);
    (lastAge.props.onChange as (value: number) => void)(46);
    expect(patch).toHaveBeenLastCalledWith({ endYear: 2033 });

    const oneTime = expand(<IncomeEditor item={income({ startYear: 2030, endYear: 2030 })} plan={plan} patch={patch} />);
    expect(segmented(oneTime, "How often").props.value).toBe("once");
    expect(field(oneTime, "At age").props.hint).toBe("In 2030");
    expect(hasField(oneTime, "Amount")).toBe(true);
    expect(hasField(oneTime, "Amount a year")).toBe(false);
    expect(hasField(oneTime, "Raise a year")).toBe(false);
    expect(field(oneTime, "Amount").props.hint).toBe("Before tax, in today's dollars");
    const atAge = numberInput(oneTime, "At age");
    expect(atAge.props.value).toBe(43);
    (atAge.props.onChange as (value: number) => void)(45);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2032, endYear: 2032 });
  });

  it("converts a partner-owned income using the partner's age and labels its fields", () => {
    const plan = planWith();
    plan.settings = { ...plan.settings, partnerAge: 50 };
    const patch = vi.fn();
    const oneTime = expand(<IncomeEditor item={income({ owner: "partner", startYear: 2031, endYear: 2031 })} plan={plan} patch={patch} />);
    expect(field(oneTime, "At partner's age").props.hint).toBe("In 2031");
    const atPartnerAge = numberInput(oneTime, "At partner's age");
    expect(atPartnerAge.props.value).toBe(54);
    (atPartnerAge.props.onChange as (value: number) => void)(60);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2037, endYear: 2037 });

    const recurring = expand(<IncomeEditor item={income({ owner: "partner", startYear: 2028, endYear: 2032 })} plan={plan} patch={patch} />);
    expect(field(recurring, "Partner's start age").props.hint).toBe("In 2028");
    const startAge = numberInput(recurring, "Partner's start age");
    expect(startAge.props.value).toBe(51);
    (startAge.props.onChange as (value: number) => void)(52);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2029 });

    expect(field(recurring, "Partner's last age").props.hint).toBe("In 2032");
    const lastAge = numberInput(recurring, "Partner's last age");
    expect(lastAge.props.value).toBe(55);
    (lastAge.props.onChange as (value: number) => void)(53);
    expect(patch).toHaveBeenLastCalledWith({ endYear: 2030 });
    expect(lastAge.props.min).toBe(51);
  });

  it("preserves the resolved event year when toggling to Just once", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<IncomeEditor item={income({ startEvent: "medicare", changeMode: "fixedGrowth", changeRate: 0.02 })} plan={plan} patch={patch} />);
    (segmented(tree, "How often").props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startYear: 2052, endYear: 2052, changeMode: "none", changeRate: undefined,
    });
  });
});

describe("RuleEditor", () => {
  it("updates startYear and optional endYear via age inputs for saving rules", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<RuleEditor item={rule()} plan={plan} patch={patch} />);

    const startField = field(tree, "Start age");
    expect(startField.props.hint).toBe("In 2027");
    const startAge = childOfType(startField, NumberInput);
    expect(startAge.props.value).toBe(40);
    (startAge.props.onChange as (value: number) => void)(42);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2029 });

    const lastField = field(tree, "Last age");
    expect(lastField.props.hint).toBe("Stops automatically when you retire");
    const lastAge = childOfType(lastField, NumberInput);
    expect(lastAge.props.value).toBeUndefined();
    expect(lastAge.props.placeholder).toBe("Until you retire");
    expect(lastAge.props.optional).toBe(true);
    (lastAge.props.onChange as (value: number | undefined) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ endYear: 2037 });

    const withEnd = expand(<RuleEditor item={rule({ endYear: 2030 })} plan={plan} patch={patch} />);
    const endField = field(withEnd, "Last age");
    expect(endField.props.hint).toBe("In 2030");
    const endAge = childOfType(endField, NumberInput);
    expect(endAge.props.value).toBe(43);
    expect(endAge.props.min).toBe(40);
    (endAge.props.onChange as (value: number | undefined) => void)(undefined);
    expect(patch).toHaveBeenLastCalledWith({ endYear: undefined });
  });

  it("keeps endYear from falling before startYear", () => {
    const plan = planWith();
    const patch = vi.fn();
    const tree = expand(<RuleEditor item={rule({ startYear: 2027, endYear: 2030 })} plan={plan} patch={patch} />);
    const startAge = childOfType(field(tree, "Start age"), NumberInput);
    (startAge.props.onChange as (value: number) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2037, endYear: 2037 });

    const endAge = childOfType(field(tree, "Last age"), NumberInput);
    expect(endAge.props.min).toBe(40);
    (endAge.props.onChange as (value: number) => void)(0);
    expect(patch).toHaveBeenLastCalledWith({ endYear: 2027 });

    const openEnded = expand(<RuleEditor item={rule()} plan={plan} patch={patch} />);
    const openStart = childOfType(field(openEnded, "Start age"), NumberInput);
    (openStart.props.onChange as (value: number) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ startYear: 2037 });
  });
});

describe("DebtEditor payoff hint", () => {
  const loan = (changes: Partial<Liability> = {}): Liability => ({
    id: "home", name: "Home loan", liabilityType: "mortgage", currentBalance: 100_000,
    interestRate: 0.06, monthlyPayment: 500, isPaidOff: false, interestIsTaxDeductible: false,
    ...changes,
  });

  it("offers only things owned today, and keeps a tie that is already there", () => {
    const plan = planWith();
    const thing = { assetType: "house", purchasePrice: 1, currentValue: 1, growthRate: 0 } as const;
    plan.realAssets = [{ ...thing, id: "now", name: "Home", purchaseYear: 2027 }, { ...thing, id: "later", name: "Later home", purchaseYear: 2035 }];
    const offered = (item: Liability) => optionLabels(select(expand(<DebtEditor item={item} plan={plan} patch={vi.fn()} />), "It paid for"));
    expect(offered(loan())).toEqual(["Nothing in particular", "Home"]);
    expect(offered(loan({ linkedAssetId: "later" }))).toEqual(["Nothing in particular", "Home", "Later home"]);
  });

  it("warns about interest only on the payment, unless a linked sale pays the loan off", () => {
    const plan = planWith();
    const insufficient = expand(<DebtEditor item={loan()} plan={plan} patch={vi.fn()} />);
    expect(field(insufficient, "Payment a month").props.hint).toContain("doesn't cover the interest");
    expect(field(insufficient, "Pay off the rest in").props.hint).toBe("When it runs out");

    const byPayoffYear = expand(<DebtEditor item={loan({ payoffYear: 2035 })} plan={plan} patch={vi.fn()} />);
    expect(field(byPayoffYear, "Pay off the rest in").props.hint).toBe("When it runs out");

    plan.realAssets = [{
      id: "house", assetType: "house", name: "Home", purchaseYear: 2015, purchasePrice: 300_000,
      currentValue: 500_000, growthRate: 0.03, sellYear: 2030,
    }];
    const linked = loan({ linkedAssetId: "house" });
    plan.liabilities = [linked];
    const bySale = expand(<DebtEditor item={linked} plan={plan} patch={vi.fn()} />);
    expect(field(bySale, "Pay off the rest in").props.hint).toBe("Paid off when sold at age 43 (2030)");
  });

  it("shows the payoff year on the hint when the payment covers interest", () => {
    const plan = planWith();
    plan.realAssets = [];
    const tree = expand(<DebtEditor item={loan({ currentBalance: 400_000, monthlyPayment: 2_398.21 })} plan={plan} patch={vi.fn()} />);
    expect(field(tree, "Pay off the rest in").props.hint).toBe("Paid off at age 69 (2056)");
  });
});
