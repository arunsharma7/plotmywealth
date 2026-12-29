import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../../engine";
import type { PlanData } from "../../types";
import { newItem } from "../inspector/newItems";
import { PartView } from "../plan/PartView";
import type { EditableItemType, ItemPreset } from "../types";

type El = ReactElement<{ children?: ReactNode; onClick?: () => void; size?: string; variant?: string }>;

const planWith = (overrides: Partial<PlanData["settings"]> = {}): PlanData => {
  const plan = getDefaultPlan();
  plan.settings = { ...plan.settings, currentYear: 2027, currentAge: 40, maxAge: 95, retirementAge: 60, ...overrides };
  return plan;
};

describe("quick-add presets make valid zero-amount drafts", () => {
  const plan = planWith();

  it("part-time work starts at retirement and lasts five years", () => {
    const item = newItem("income", plan, "partTime");
    expect(item).toMatchObject({
      incomeType: "salary",
      name: "Part-time work",
      startEvent: "retirement",
      endEvent: undefined,
      endYear: 2051,
      amount: 0,
      isTaxable: true,
      owner: "me",
    });
    expect(item.id).toBeTruthy();
  });

  it("one-time windfall is a single untaxed year at retirement", () => {
    const item = newItem("income", plan, "windfall");
    expect(item).toMatchObject({
      incomeType: "other",
      name: "One-time windfall",
      startYear: 2047,
      endYear: 2047,
      startEvent: undefined,
      endEvent: undefined,
      isTaxable: false,
      amount: 0,
    });
    // Near the end of the plan, the windfall stays inside the plan's years.
    const late = newItem("income", planWith({ currentAge: 92, maxAge: 95 }), "windfall");
    expect(late.startYear).toBe(2027 + 3);
    expect(late.endYear).toBe(late.startYear);
  });

  it("Social Security starts at 67 with COLA and no end date", () => {
    const item = newItem("income", plan, "socialSecurity");
    expect(item).toMatchObject({
      incomeType: "socialSecurity",
      name: "Social Security",
      startYear: 2054,
      endEvent: undefined,
      endYear: undefined,
      includeCOLA: true,
      isTaxable: true,
      amount: 0,
    });
  });

  it("medical phase runs from 85 to 90 as essential healthcare growing at 2%", () => {
    const item = newItem("expense", plan, "medicalPhase");
    expect(item).toMatchObject({
      name: "Long-term care or medical phase",
      category: "healthcare",
      startYear: 2072,
      endYear: 2077,
      changeMode: "fixedGrowth",
      changeRate: 0.02,
      isEssential: true,
      amount: 0,
    });
  });

  it("medical phase never runs backwards past the end of the plan", () => {
    const item = newItem("expense", planWith({ currentAge: 88, maxAge: 95 }), "medicalPhase");
    expect(item.startYear).toBe(2027);
    expect(item.endYear).toBe(2029);
  });

  it("one-time cost is a single flexible year five years out", () => {
    const item = newItem("expense", plan, "oneTimeCost");
    expect(item).toMatchObject({
      name: "One-time big cost",
      category: "other",
      startYear: 2032,
      endYear: 2032,
      isEssential: false,
      amount: 0,
    });
    const shorter = newItem("expense", planWith({ currentAge: 92, maxAge: 95 }), "oneTimeCost");
    expect(shorter.startYear).toBe(2027 + 3);
    expect(shorter.endYear).toBe(shorter.startYear);
  });

  it("part-time work for someone already retired starts now and stays inside the plan", () => {
    const retired = newItem("income", planWith({ currentAge: 70, retirementAge: 65 }), "partTime");
    expect(retired).toMatchObject({
      startEvent: undefined, startYear: 2027, endEvent: undefined, endYear: 2031, amount: 0,
    });
    const at88 = newItem("income", planWith({ currentAge: 88, retirementAge: 65 }), "partTime");
    expect(at88.startYear).toBe(2027);
    expect(at88.endYear).toBe(2031);
    // Retiring near the plan's end: the five years clamp to the last year.
    const late = newItem("income", planWith({ currentAge: 92, retirementAge: 94 }), "partTime");
    expect(late.startEvent).toBe("retirement");
    expect(late.endYear).toBe(2027 + 3);
  });

  it("Social Security never starts past the end of the plan", () => {
    const item = newItem("income", planWith({ currentAge: 40, maxAge: 60 }), "socialSecurity");
    expect(item.startYear).toBe(2027 + 20);
    const at88 = newItem("income", planWith({ currentAge: 88 }), "socialSecurity");
    expect(at88.startYear).toBe(2027);
  });

  it("keeps the old default draft when no preset is given", () => {
    const item = newItem("income", plan);
    expect(item).toMatchObject({ name: "", incomeType: "salary", amount: 0, startYear: 2027, endEvent: "retirement" });
    expect(newItem("expense", plan)).toMatchObject({ name: "", category: "other", amount: 0, isEssential: true });
  });
});

function elements(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const el = node as El;
  return [el, ...elements(el.props.children)];
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node as El).props.children);
  return "";
}

function renderPart(part: "income" | "spending", plan: PlanData, onAdd: (type: EditableItemType, preset?: ItemPreset) => void) {
  return PartView({
    part, plan, onAdd, onEdit: () => undefined, onAddSpending: () => undefined, onProblem: () => undefined, onGo: () => undefined,
  });
}

function button(root: ReactNode, label: string): El {
  const found = elements(root).find((el) => typeof el.props.onClick === "function" && textOf(el.props.children) === label);
  if (!found) throw new Error(`No button labelled ${label}`);
  return found;
}

describe("the calm preset buttons on the plan pages", () => {
  const plan = planWith();

  it("Income offers part-time work, a windfall and Social Security as small secondary buttons", () => {
    const onAdd = vi.fn();
    const view = renderPart("income", plan, onAdd);
    for (const [label, preset] of [
      ["Part-time work", "partTime"],
      ["One-time windfall", "windfall"],
      ["Social Security", "socialSecurity"],
    ] as const) {
      const el = button(view, label);
      expect(el.props.size).toBe("sm");
      expect(el.props.variant ?? "secondary").toBe("secondary");
      el.props.onClick?.();
      expect(onAdd).toHaveBeenLastCalledWith("income", preset);
    }
    // Adding a plain income item still works with no preset.
    const add = elements(view).find((el) => typeof el.props.onClick === "function" && textOf(el.props.children) === "Add income");
    add?.props.onClick?.();
    expect(onAdd).toHaveBeenLastCalledWith("income");
  });

  it("Spending offers a medical phase and a one-time cost as small secondary buttons", () => {
    const onAdd = vi.fn();
    const view = renderPart("spending", plan, onAdd);
    for (const [label, preset] of [
      ["Medical / care phase", "medicalPhase"],
      ["One-time cost", "oneTimeCost"],
    ] as const) {
      const el = button(view, label);
      expect(el.props.size).toBe("sm");
      expect(el.props.variant ?? "secondary").toBe("secondary");
      el.props.onClick?.();
      expect(onAdd).toHaveBeenLastCalledWith("expense", preset);
    }
    const add = elements(view).find((el) => typeof el.props.onClick === "function" && textOf(el.props.children) === "Add spending");
    add?.props.onClick?.();
    expect(onAdd).toHaveBeenLastCalledWith("expense");
  });
});
