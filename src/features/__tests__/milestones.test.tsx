import { cloneElement, isValidElement, type FormEvent, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { getDefaultPlan, runProjection, snapshotsToday } from "../../engine";
import type { CashFlowPriority, Expense, IncomeSource, PlanData, PlanSettings } from "../../types";
import { Button, Field, NumberInput, Section, Segmented, SettingRow, Switch } from "../../ui/components";
import { HealthView } from "../taxes/HealthView";
import { IncomeEditor, RuleEditor, SpendingEditor } from "../inspector/editors";
import { MilestonesView } from "../milestones/MilestonesView";
import { whenLabel } from "../plan/labels";
import { YouView } from "../plan/YouView";

type El = ReactElement<Record<string, unknown>>;

const LEAVES = new Set<unknown>([Field, NumberInput, Segmented, Switch, SettingRow]);

/** Calls the plain function components in an editor's tree, keeping UI components as elements to inspect. */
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

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node as El).props.children as ReactNode);
  return "";
}

function field(tree: ReactNode, label: string): El {
  const found = nodes(tree).find((el) => el.type === Field && (el.props as { label?: string }).label === label);
  if (!found) throw new Error(`No field labelled ${label}`);
  return found;
}

function childOfType(parent: El, type: unknown): El {
  const children = (parent.props as { children?: ReactNode }).children;
  const found = nodes(children).find((el) => el.type === type);
  if (!found) throw new Error(`No child of type ${String((type as { name?: string }).name ?? type)}`);
  return found;
}

function select(tree: ReactNode, label: string): El {
  return childOfType(field(tree, label), "select");
}

function optionLabels(selectEl: El): string[] {
  return nodes((selectEl.props as { children?: ReactNode }).children)
    .filter((el) => el.type === "option")
    .map((el) => String((el.props as { children?: ReactNode }).children));
}

const planWith = (overrides: Partial<PlanSettings> = {}): PlanData => {
  const plan = getDefaultPlan();
  plan.settings = { ...plan.settings, currentYear: 2027, currentAge: 40, maxAge: 95, retirementAge: 60, ...overrides };
  return plan;
};

const expense = (changes: Partial<Expense> = {}): Expense => ({
  id: "e1", name: "Health", category: "healthcare", amount: 12_000,
  currencyMode: "todaysCurrency", startYear: 2027, changeMode: "none", isEssential: true,
  ...changes,
});

const income = (changes: Partial<IncomeSource> = {}): IncomeSource => ({
  id: "i1", incomeType: "salary", name: "Pay", owner: "me", amount: 100_000,
  currencyMode: "todaysCurrency", startYear: 2027, changeMode: "none", isTaxable: true,
  ...changes,
});

const rule = (changes: Partial<CashFlowPriority> = {}): CashFlowPriority => ({
  id: "r1", name: "401(k)", priority: 1, action: "saveToAccount",
  contributionType: "percentOfEarnings", contributionAmount: 10, startYear: 2027,
  contributionsAreFixed: true, reduceEmployerContributionIfShort: false,
  ...changes,
});

const MILESTONES = [
  { id: "travel", name: "Travel", age: 60 },
  { id: "sabbatical", name: "Sabbatical", age: 55 },
];

describe("YouView partner retirement", () => {
  const settings = (overrides: Partial<PlanSettings> = {}): PlanSettings => planWith({
    partnerAge: 38, filingStatus: "marriedFilingJointly", ...overrides,
  }).settings;

  it("sets the partner's retirement age and shows the live year and your age then", () => {
    const onChange = vi.fn();
    const view = YouView({ settings: settings({ partnerRetirementAge: 55 }), onChange, onGo: vi.fn() });
    const row = nodes(view).find((el) => el.type === SettingRow && el.props.title === "Age your partner stops work");
    if (!row) throw new Error("No partner retirement age row");
    // Partner is 38 and retires at 55, when the owner is 57, in 2044.
    expect(row.props.note).toBe("In 2044 (when you're 57)");
    const input = childOfType(row, NumberInput);
    expect(input.props.value).toBe(55);
    (input.props.onChange as (value: number) => void)(62);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ partnerRetirementAge: 62 }));
  });

  it("defaults the partner's retirement age to the owner's retirement year", () => {
    const view = YouView({ settings: settings(), onChange: vi.fn(), onGo: vi.fn() });
    const row = nodes(view).find((el) => el.type === SettingRow && el.props.title === "Age your partner stops work");
    if (!row) throw new Error("No partner retirement age row");
    // Owner retires at 60 in 2047; partner is 38 then, so 58. The year is still 2047.
    expect(row.props.note).toBe("In 2047 (when you're 60)");
    expect(childOfType(row, NumberInput).props.value).toBe(58);
  });

  it("clears partnerRetirementAge when turning the partner off", () => {
    const onChange = vi.fn();
    const view = YouView({ settings: settings({ partnerRetirementAge: 55, health: { premium: 9_000 } }), onChange, onGo: vi.fn() });
    const partnerSwitch = nodes(view).find((el) => el.type === Switch && el.props.label === "Plan with a partner");
    if (!partnerSwitch) throw new Error("No partner switch");
    expect(partnerSwitch.props.checked).toBe(true);
    (partnerSwitch.props.onChange as (on: boolean) => void)(false);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ partnerAge: undefined, partnerRetirementAge: undefined }));
  });

  it("clears the cover-until-both flag with the partner, keeping the rest of the health cover", () => {
    const onChange = vi.fn();
    const view = YouView({
      settings: settings({ partnerRetirementAge: 55, health: { premium: 9_000, medicare: true, coverUntilBothRetire: true } }),
      onChange, onGo: vi.fn(),
    });
    const partnerSwitch = nodes(view).find((el) => el.type === Switch && el.props.label === "Plan with a partner");
    (partnerSwitch?.props.onChange as (on: boolean) => void)(false);
    const next = onChange.mock.calls.at(-1)?.[0] as PlanSettings;
    expect(next.partnerAge).toBeUndefined();
    expect(next.health).toEqual({ premium: 9_000, medicare: true, coverUntilBothRetire: undefined });
  });

  it("hides the cover-until-both switch when filing single, where it would do nothing", () => {
    const single = YouView({
      settings: settings({ filingStatus: "single", partnerRetirementAge: 55, health: { premium: 9_000 } }),
      onChange: vi.fn(), onGo: vi.fn(),
    });
    expect(nodes(single).some((el) => el.type === Switch && el.props.label === "Job health cover until both stop")).toBe(false);
  });

  it("toggles job health cover until both stop, only for a couple", () => {
    const onChange = vi.fn();
    const couple = settings({ partnerAge: 38, partnerRetirementAge: 55, health: { premium: 9_000 } });
    const view = YouView({ settings: couple, onChange, onGo: vi.fn() });
    const cover = nodes(view).find((el) => el.type === Switch && el.props.label === "Job health cover until both stop");
    if (!cover) throw new Error("No cover-until-both switch");
    expect(cover.props.checked).toBe(false);
    (cover.props.onChange as (on: boolean) => void)(true);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      health: { premium: 9_000, coverUntilBothRetire: true },
    }));

    const on = YouView({ settings: { ...couple, health: { premium: 9_000, coverUntilBothRetire: true } }, onChange, onGo: vi.fn() });
    const checked = nodes(on).find((el) => el.type === Switch && el.props.label === "Job health cover until both stop");
    expect(checked?.props.checked).toBe(true);
    (checked?.props.onChange as (on: boolean) => void)(false);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      health: { premium: 9_000, coverUntilBothRetire: undefined },
    }));

    const single = YouView({ settings: planWith().settings, onChange, onGo: vi.fn() });
    expect(nodes(single).some((el) => el.type === Switch && el.props.label === "Job health cover until both stop")).toBe(false);
  });
});

describe("MilestonesView editable life milestones", () => {
  const rowFor = (view: ReactNode, name: string): El => {
    const found = nodes(view).find((el) => el.type === "div" && el.props.role === "group" && el.props["aria-label"] === name);
    if (!found) throw new Error(`No milestone row named ${name}`);
    return found;
  };

  const plan = (): PlanData => {
    const base = planWith({ milestones: MILESTONES });
    return {
      ...base,
      income: [income({ id: "i1", startMilestoneId: "travel" })],
      expenses: [expense({ id: "e1", endMilestoneId: "sabbatical" })],
      cashFlowPriorities: [rule({ id: "r1", startMilestoneId: "sabbatical" })],
    };
  };

  it("sits above 'What you own passes' and lists milestones by age with linked item counts", () => {
    const view = MilestonesView({ snapshots: [], settings: plan().settings, plan: plan(), onSelectYear: vi.fn(), onChange: vi.fn() });
    const sections = nodes(view).filter((el) => el.type === Section);
    expect(sections.map((el) => el.props.title)).toEqual(["Life milestones", "What you own passes"]);
    // Sorted by age even though settings had Travel first.
    expect(rowFor(view, "Sabbatical")).toBeTruthy();
    const text = nodes(view).map((el) => textOf(el.props.children as ReactNode)).join(" ");
    expect(text).toContain("2 items follow it");
    expect(text).toContain("1 item follows it");
  });

  it("adds a milestone, clamped into the plan, and resets the form", () => {
    const onChange = vi.fn();
    const base = plan();
    const view = MilestonesView({ snapshots: [], settings: base.settings, plan: base, onSelectYear: vi.fn(), onChange });
    const form = nodes(view).find((el) => el.type === "form" && el.props["aria-label"] === "Add a milestone");
    if (!form) throw new Error("No add milestone form");

    const reset = vi.fn();
    const submit = (name: string, age: string) => {
      const event = {
        preventDefault: vi.fn(),
        currentTarget: {
          elements: {
            namedItem: (key: string) => ({ value: key === "milestone-name" ? name : age }),
          },
          reset,
        },
      } as unknown as FormEvent<HTMLFormElement>;
      (form.props.onSubmit as (event: FormEvent<HTMLFormElement>) => void)(event);
    };

    submit("  Career break  ", "50");
    const added = onChange.mock.calls.at(-1)?.[0] as PlanSettings;
    expect(added.milestones).toHaveLength(3);
    expect(added.milestones?.[2]).toMatchObject({ name: "Career break", age: 50 });
    expect(added.milestones?.[2].id).toBeTruthy();
    expect(added.milestones?.[0]).toEqual(MILESTONES[0]);
    expect(reset).toHaveBeenCalled();

    submit("Too late", "500");
    expect((onChange.mock.calls.at(-1)?.[0] as PlanSettings).milestones?.[2]).toMatchObject({ name: "Too late", age: 95 });

    const before = onChange.mock.calls.length;
    submit("   ", "50");
    expect(onChange).toHaveBeenCalledTimes(before);
  });

  it("renames, re-ages and deletes a milestone", () => {
    const onChange = vi.fn();
    const base = plan();
    const view = MilestonesView({ snapshots: [], settings: base.settings, plan: base, onSelectYear: vi.fn(), onChange });
    const row = rowFor(view, "Sabbatical");

    const nameInput = nodes(row).find((el) => el.type === "input" && el.props.type === "text");
    if (!nameInput) throw new Error("No milestone name input");
    expect(nameInput.props.value).toBe("Sabbatical");
    (nameInput.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "Gap year" } });
    const renamed = onChange.mock.calls.at(-1)?.[0] as PlanSettings;
    expect(renamed.milestones?.find((milestone) => milestone.id === "sabbatical")?.name).toBe("Gap year");
    expect(renamed.milestones?.find((milestone) => milestone.id === "travel")?.name).toBe("Travel");

    const ageInput = childOfType(row, NumberInput);
    expect(ageInput.props.value).toBe(55);
    (ageInput.props.onChange as (value: number) => void)(57);
    const moved = onChange.mock.calls.at(-1)?.[0] as PlanSettings;
    expect(moved.milestones?.find((milestone) => milestone.id === "sabbatical")?.age).toBe(57);

    const remove = nodes(row).find((el) => el.type === Button && textOf(el.props.children as ReactNode) === "Remove");
    if (!remove) throw new Error("No remove button");
    expect(remove.props.variant).toBe("danger");
    (remove.props.onClick as () => void)();
    const removed = onChange.mock.calls.at(-1)?.[0] as PlanSettings;
    expect(removed.milestones).toEqual([MILESTONES[0]]);
  });

  it("refuses an empty rename and a duplicate add", () => {
    const onChange = vi.fn();
    const base = plan();
    const view = MilestonesView({ snapshots: [], settings: base.settings, plan: base, onSelectYear: vi.fn(), onChange });
    const row = rowFor(view, "Sabbatical");
    const nameInput = nodes(row).find((el) => el.type === "input" && el.props.type === "text");
    (nameInput?.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "   " } });
    expect(onChange).not.toHaveBeenCalled();

    const form = nodes(view).find((el) => el.type === "form" && el.props["aria-label"] === "Add a milestone");
    const submit = (name: string, age: string) => {
      (form?.props.onSubmit as (event: FormEvent<HTMLFormElement>) => void)({
        preventDefault: vi.fn(),
        currentTarget: {
          elements: { namedItem: (key: string) => ({ value: key === "milestone-name" ? name : age }) },
          reset: vi.fn(),
        },
      } as unknown as FormEvent<HTMLFormElement>);
    };
    submit("sabbatical", "55");
    expect(onChange).not.toHaveBeenCalled();
    submit("Sabbatical", "56");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("deleting through onUpdatePlan unbinds items into the years the milestone had", () => {
    const onChange = vi.fn();
    const onUpdatePlan = vi.fn();
    const base = plan();
    const view = MilestonesView({
      snapshots: [], settings: base.settings, plan: base, onSelectYear: vi.fn(), onChange, onUpdatePlan,
    });
    const row = rowFor(view, "Sabbatical");
    const remove = nodes(row).find((el) => el.type === Button && textOf(el.props.children as ReactNode) === "Remove");
    (remove?.props.onClick as () => void)();
    expect(onChange).not.toHaveBeenCalled();
    const updater = onUpdatePlan.mock.calls.at(-1)?.[0] as (current: PlanData) => PlanData;
    const next = updater(base);
    expect(next.settings.milestones).toEqual([MILESTONES[0]]);
    // Sabbatical was age 55: the expense ended the year before it, the saving rule started in its year.
    expect(next.expenses[0]).toMatchObject({ endYear: 2041, endMilestoneId: undefined });
    expect(next.cashFlowPriorities[0]).toMatchObject({ startYear: 2042, startMilestoneId: undefined });
    expect(next.income[0].startMilestoneId).toBe("travel");
  });

  it("is read-only without onChange, and hides the section without milestones or onChange", () => {
    const base = plan();
    const readonly = MilestonesView({ snapshots: [], settings: base.settings, plan: base, onSelectYear: vi.fn() });
    expect(nodes(readonly).some((el) => el.type === Button && textOf(el.props.children as ReactNode) === "Remove")).toBe(false);
    expect(nodes(readonly).some((el) => el.type === "form")).toBe(false);
    const empty = MilestonesView({ snapshots: [], settings: planWith().settings, onSelectYear: vi.fn() });
    expect(nodes(empty).some((el) => el.type === Section && el.props.title === "Life milestones")).toBe(false);
  });
});

describe("Dates and RuleEditor bind to partner retirement and custom milestones", () => {
  const couple = (): PlanData => planWith({
    partnerAge: 38, partnerRetirementAge: 55, filingStatus: "marriedFilingJointly", milestones: MILESTONES,
  });

  it("offers partner retirement and age-sorted milestones on income and spending dates", () => {
    const plan = couple();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2047, startEvent: "retirement" })} plan={plan} patch={vi.fn()} />);
    const starts = select(tree, "Starts");
    const ends = select(tree, "Ends");
    expect(optionLabels(starts)).toEqual([
      "Now", "When you retire", "When your partner retires", "At 65, with Medicare",
      "Sabbatical (age 55)", "Travel (age 60)", "At an age",
    ]);
    expect(optionLabels(ends)).toEqual([
      "Never", "When you retire", "When your partner retires", "At 65, with Medicare",
      "Sabbatical (age 55)", "Travel (age 60)", "Through an age",
    ]);
    const values = nodes(starts.props.children as ReactNode).filter((el) => el.type === "option").map((el) => el.props.value);
    expect(values).toContain("partnerRetirement");
    expect(values).toContain("milestone:sabbatical");
    expect(values).toContain("milestone:travel");
    expect(starts.props.value).toBe("retirement");

    const single = planWith({ filingStatus: "single", partnerAge: undefined });
    const singleTree = expand(<SpendingEditor item={expense()} plan={single} patch={vi.fn()} />);
    expect(optionLabels(select(singleTree, "Starts"))).not.toContain("When your partner retires");
    expect(optionLabels(select(singleTree, "Ends"))).not.toContain("When your partner retires");
  });

  it("binds a start to a milestone and to partnerRetirement, clearing stale fields", () => {
    const plan = couple();
    const patch = vi.fn();
    const fromEvent = expand(<SpendingEditor item={expense({ startYear: 2047, startEvent: "retirement" })} plan={plan} patch={patch} />);
    (select(fromEvent, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "milestone:sabbatical" } });
    expect(patch).toHaveBeenLastCalledWith({ startMilestoneId: "sabbatical", startEvent: undefined });
    (select(fromEvent, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partnerRetirement" } });
    expect(patch).toHaveBeenLastCalledWith({ startEvent: "partnerRetirement" });

    const patchMilestone = vi.fn();
    const fromMilestone = expand(<SpendingEditor item={expense({ startYear: 2042, startMilestoneId: "sabbatical" })} plan={plan} patch={patchMilestone} />);
    expect(select(fromMilestone, "Starts").props.value).toBe("milestone:sabbatical");
    (select(fromMilestone, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partnerRetirement" } });
    expect(patchMilestone).toHaveBeenLastCalledWith({ startMilestoneId: undefined, startEvent: "partnerRetirement" });
    (select(fromMilestone, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "retirement" } });
    expect(patchMilestone).toHaveBeenLastCalledWith({ startMilestoneId: undefined, startEvent: "retirement" });
  });

  it("binds an end to a milestone and to partnerRetirement, clearing stale fields", () => {
    const plan = couple();
    const patch = vi.fn();
    const fromEvent = expand(<SpendingEditor item={expense({ startYear: 2027, endEvent: "medicare" })} plan={plan} patch={patch} />);
    (select(fromEvent, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "milestone:travel" } });
    expect(patch).toHaveBeenLastCalledWith({ endMilestoneId: "travel", endEvent: undefined });
    (select(fromEvent, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partnerRetirement" } });
    expect(patch).toHaveBeenLastCalledWith({ endEvent: "partnerRetirement" });

    const patchMilestone = vi.fn();
    const fromMilestone = expand(<SpendingEditor item={expense({ startYear: 2027, endMilestoneId: "travel" })} plan={plan} patch={patchMilestone} />);
    expect(select(fromMilestone, "Ends").props.value).toBe("milestone:travel");
    (select(fromMilestone, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partnerRetirement" } });
    expect(patchMilestone).toHaveBeenLastCalledWith({ endMilestoneId: undefined, endEvent: "partnerRetirement" });
    (select(fromMilestone, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "never" } });
    expect(patchMilestone).toHaveBeenLastCalledWith({ endMilestoneId: undefined, endEvent: undefined, endYear: undefined });
  });

  it("clears an end milestone when the new start passes it, and clears both when switching to Just once", () => {
    const plan = couple();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2027, endMilestoneId: "sabbatical" })} plan={plan} patch={patch} />);
    (select(tree, "Starts").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "milestone:travel" } });
    // Travel is age 60 (2047), past Sabbatical at 55 (2042), so the end moves to 2047 and unbinds.
    expect(patch).toHaveBeenLastCalledWith({
      startMilestoneId: "travel", startEvent: undefined, endEvent: undefined, endMilestoneId: undefined, endYear: 2047,
    });

    const onceTree = expand(<SpendingEditor item={expense({ startYear: 2042, endYear: 2047, startMilestoneId: "sabbatical", endMilestoneId: "travel" })} plan={plan} patch={patch} />);
    (childOfType(field(onceTree, "How often"), Segmented).props.onChange as (mode: string) => void)("once");
    expect(patch).toHaveBeenLastCalledWith({
      startEvent: undefined, endEvent: undefined, startMilestoneId: undefined, endMilestoneId: undefined,
      startYear: 2042, endYear: 2042, changeMode: "none", changeRate: undefined,
    });
  });

  it("clamps an end milestone that falls before the start, and falls back when a milestone is gone", () => {
    const plan = couple();
    const patch = vi.fn();
    const tree = expand(<SpendingEditor item={expense({ startYear: 2047 })} plan={plan} patch={patch} />);
    (select(tree, "Ends").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "milestone:sabbatical" } });
    // Sabbatical ends in 2041, before the 2047 start, so the end clamps to the start year, unbound.
    expect(patch).toHaveBeenLastCalledWith({ endEvent: undefined, endMilestoneId: undefined, endYear: 2047 });

    const goneTree = expand(<SpendingEditor item={expense({ startYear: 2042, startMilestoneId: "gone" })} plan={plan} patch={patch} />);
    expect(select(goneTree, "Starts").props.value).toBe("year");
    expect(optionLabels(select(goneTree, "Starts"))).not.toContain("gone");
  });

  it("treats a milestone-bound item as recurring and a deleted-milestone one-year item as once", () => {
    const plan = couple();
    const patch = vi.fn();
    const bound = expand(<SpendingEditor item={expense({ startYear: 2042, endYear: 2042, startMilestoneId: "sabbatical" })} plan={plan} patch={patch} />);
    expect(childOfType(field(bound, "How often"), Segmented).props.value).toBe("recurring");
    expect(select(bound, "Starts").props.value).toBe("milestone:sabbatical");

    const gone = expand(<SpendingEditor item={expense({ startYear: 2031, endYear: 2031, startMilestoneId: "gone" })} plan={plan} patch={patch} />);
    expect(childOfType(field(gone, "How often"), Segmented).props.value).toBe("once");
    (childOfType(field(gone, "How often"), Segmented).props.onChange as (mode: string) => void)("recurring");
    expect(patch).toHaveBeenLastCalledWith({ endEvent: undefined, startMilestoneId: undefined, endYear: undefined });
  });

  it("switches a salary's end event between retirement and partnerRetirement when its owner changes", () => {
    const plan = couple();
    const patch = vi.fn();
    const mine = expand(<IncomeEditor item={income({ owner: "me", endEvent: "retirement" })} plan={plan} patch={patch} />);
    const owner = select(mine, "Whose it is");
    expect(owner.props.value).toBe("me");
    (owner.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partner" } });
    expect(patch).toHaveBeenLastCalledWith({ owner: "partner", endEvent: "partnerRetirement" });

    const theirs = expand(<IncomeEditor item={income({ owner: "partner", endEvent: "partnerRetirement" })} plan={plan} patch={patch} />);
    (select(theirs, "Whose it is").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "me" } });
    expect(patch).toHaveBeenLastCalledWith({ owner: "me", endEvent: "retirement" });

    const fixedPension = expand(<IncomeEditor item={income({ incomeType: "pension", owner: "me", endEvent: "partnerRetirement" })} plan={plan} patch={patch} />);
    (select(fixedPension, "Whose it is").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partner" } });
    expect(patch).toHaveBeenLastCalledWith({ owner: "partner" });

    const partnerSalary = expand(<IncomeEditor item={income({ incomeType: "other", owner: "partner" })} plan={plan} patch={patch} />);
    (select(partnerSalary, "Kind").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "salary" } });
    expect(patch).toHaveBeenLastCalledWith({ incomeType: "salary", endEvent: "partnerRetirement" });
  });

  it("also switches a salary's start event when its owner changes", () => {
    const plan = couple();
    const patch = vi.fn();
    const mine = expand(<IncomeEditor item={income({ owner: "me", startEvent: "retirement", endEvent: "retirement" })} plan={plan} patch={patch} />);
    (select(mine, "Whose it is").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partner" } });
    expect(patch).toHaveBeenLastCalledWith({ owner: "partner", endEvent: "partnerRetirement", startEvent: "partnerRetirement" });

    const theirs = expand(<IncomeEditor item={income({ owner: "partner", startEvent: "partnerRetirement" })} plan={plan} patch={patch} />);
    (select(theirs, "Whose it is").props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "me" } });
    expect(patch).toHaveBeenLastCalledWith({ owner: "me", startEvent: "retirement" });
  });

  it("binds saving rules to events and milestones and clears stale fields when ages are edited", () => {
    const plan = couple();
    const patch = vi.fn();
    const tree = expand(<RuleEditor item={rule({ startMilestoneId: "sabbatical", endMilestoneId: "travel" })} plan={plan} patch={patch} />);
    const starts = select(tree, "Starts");
    const ends = select(tree, "Ends");
    expect(starts.props.value).toBe("milestone:sabbatical");
    expect(ends.props.value).toBe("milestone:travel");
    expect(optionLabels(starts)).toContain("When your partner retires");
    expect(optionLabels(ends)).toContain("Travel (age 60)");
    // The resolved years show in the age fields, not the stale startYear.
    expect(field(tree, "Start age").props.hint).toBe("In 2042");
    expect(field(tree, "Last age").props.hint).toBe("In 2046");
    expect(childOfType(field(tree, "Start age"), NumberInput).props.value).toBe(55);
    expect(childOfType(field(tree, "Last age"), NumberInput).props.value).toBe(59);

    (starts.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "partnerRetirement" } });
    expect(patch).toHaveBeenLastCalledWith({ startMilestoneId: undefined, startEvent: "partnerRetirement" });
    (ends.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "retirement" } });
    expect(patch).toHaveBeenLastCalledWith({ endMilestoneId: undefined, endEvent: "retirement" });

    const bound = expand(<RuleEditor item={rule({ startMilestoneId: "sabbatical", endMilestoneId: "travel" })} plan={plan} patch={patch} />);
    (childOfType(field(bound, "Start age"), NumberInput).props.onChange as (value: number) => void)(56);
    expect(patch).toHaveBeenLastCalledWith({ startEvent: undefined, startMilestoneId: undefined, startYear: 2043 });
    (childOfType(field(bound, "Last age"), NumberInput).props.onChange as (value: number) => void)(62);
    expect(patch).toHaveBeenLastCalledWith({ endEvent: undefined, endMilestoneId: undefined, endYear: 2049 });
  });
});

describe("whenLabel with partner retirement and custom milestones", () => {
  const settings = planWith({ partnerAge: 38, partnerRetirementAge: 55, milestones: MILESTONES }).settings;

  it("formats partnerRetirement at the start and end", () => {
    expect(whenLabel({ startYear: 2044, startEvent: "partnerRetirement" }, settings)).toBe("From when your partner retires");
    expect(whenLabel({ startYear: 2027, endEvent: "partnerRetirement" }, settings)).toBe("Now until your partner retires");
    expect(whenLabel({ startYear: 2047, startEvent: "retirement", endEvent: "partnerRetirement" }, settings))
      .toBe("From when you retire until your partner retires");
  });

  it("uses custom milestone names at the start and end", () => {
    expect(whenLabel({ startYear: 2042, startMilestoneId: "sabbatical" }, settings)).toBe("From Sabbatical");
    expect(whenLabel({ startYear: 2027, endMilestoneId: "travel" }, settings)).toBe("Now until Travel");
    expect(whenLabel({ startYear: 2042, startMilestoneId: "sabbatical", endYear: 2031, endMilestoneId: "travel" }, settings))
      .toBe("From Sabbatical until Travel");
    expect(whenLabel({ startYear: 2027, startEvent: "retirement", endMilestoneId: "sabbatical" }, settings))
      .toBe("From when you retire until Sabbatical");
  });

  it("keeps the existing wording and ignores a milestone id that no longer exists", () => {
    expect(whenLabel({ startYear: 2027 }, settings)).toBe("Now to the end");
    expect(whenLabel({ startYear: 2020, endEvent: "retirement" }, settings)).toBe("Now until you retire");
    expect(whenLabel({ startYear: 2031, endYear: 2034 }, settings)).toBe("2031 to 2034");
    expect(whenLabel({ startYear: 2031, endYear: 2031, startEvent: "retirement" }, settings)).toBe("From when you retire until 2031");
    expect(whenLabel({ startYear: 2031, endYear: 2031, endEvent: "retirement" }, settings)).toBe("From 2031 until you retire");
    expect(whenLabel({ startYear: 2031, endYear: 2031 }, settings)).toBe("Once at age 44 (2031)");
    const gone = whenLabel({ startYear: 2047, startMilestoneId: "gone" }, settings);
    expect(gone).toBe("From 2047");
    expect(whenLabel({ startYear: 2031, endYear: 2031, startMilestoneId: "gone" }, settings)).toBe("Once at age 44 (2031)");
  });
});

describe("HealthView with job cover until both stop", () => {
  const render = (overrides: Partial<PlanSettings>) => {
    const plan = planWith({ partnerAge: 38, partnerRetirementAge: 55, filingStatus: "marriedFilingJointly", health: { premium: 12_000 }, ...overrides });
    const snaps = snapshotsToday(runProjection(plan), plan.settings);
    return HealthView({ plan, snapshots: snaps, onChange: vi.fn(), onGo: vi.fn() });
  };

  it("shows the switch only when a couple has a partner retirement age", () => {
    const view = render({});
    const coverSwitch = nodes(view).find((el) => el.type === Switch && el.props.label === "Job health cover until both stop");
    expect(coverSwitch).toBeTruthy();
    expect(coverSwitch?.props.checked).toBe(false);

    const withoutPartnerAge = render({ partnerRetirementAge: undefined });
    expect(nodes(withoutPartnerAge).some((el) => el.type === Switch && el.props.label === "Job health cover until both stop")).toBe(false);
  });

  it("moves the cover start to the later retirement when the switch is on", () => {
    const fullPriceTitle = (overrides: Partial<PlanSettings>) => nodes(render({
      retirementAge: 50, partnerAge: 34, partnerRetirementAge: 52, ...overrides,
    }))
      .filter((el) => el.type === SettingRow)
      .map((el) => el.props.title)
      .find((title) => typeof title === "string" && title.startsWith("Full price a year at"));
    // Partner retires at 52 when the owner is 58.
    expect(fullPriceTitle({ health: { premium: 12_000 } })).toBe("Full price a year at 50, each");
    expect(fullPriceTitle({ health: { premium: 12_000, coverUntilBothRetire: true } })).toBe("Full price a year at 58, each");
    // If the partner retires before the owner, the switch does not move cover later.
    // Partner is 44 and stops at 46, when the owner is 42, before the owner's 50.
    expect(fullPriceTitle({ partnerAge: 44, partnerRetirementAge: 46, health: { premium: 12_000, coverUntilBothRetire: true } }))
      .toBe("Full price a year at 50, each");
  });
});
