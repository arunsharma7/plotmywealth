import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../../engine";
import { lookupUsdRate } from "../../lib/fxRates";
import type { PlanData, RealAsset } from "../../types";
import { Button, Field, NumberInput, Segmented } from "../../ui/components";
import { AssetEditor, applyRateLookup, localAmountChanges, localRateChanges } from "../inspector/editors";
import { newItem } from "../inspector/newItems";
import { PartView } from "../plan/PartView";
import type { EditableItemType, ItemPreset } from "../types";

vi.mock("../../lib/fxRates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/fxRates")>();
  return { ...actual, lookupUsdRate: vi.fn() };
});

type El = ReactElement<Record<string, unknown>>;

const LEAVES = new Set<unknown>([Field, NumberInput, Segmented]);

/** Calls plain function components in an editor tree, keeping leaf UI components as elements to inspect. */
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
    .map((el) => textOf((el.props as { children?: ReactNode }).children));
}

const planWith = (overrides: Partial<PlanData["settings"]> = {}): PlanData => {
  const plan = getDefaultPlan();
  plan.settings = { ...plan.settings, currentYear: 2027, currentAge: 40, maxAge: 95, retirementAge: 60, ...overrides };
  return plan;
};

const asset = (changes: Partial<RealAsset> = {}): RealAsset => ({
  id: "a1", assetType: "overseas", name: "Overseas property", purchaseYear: 2027, purchasePrice: 0, currentValue: 0,
  growthRate: 0.025, saleCostPercent: 0, ...changes,
});

describe("overseas and future-purchase presets", () => {
  const plan = planWith();

  it("overseas asset starts owned, in INR-friendly overseas shape, with no made-up value", () => {
    const item = newItem("asset", plan, "overseasAsset");
    expect(item).toMatchObject({
      assetType: "overseas",
      name: "Overseas property",
      purchaseYear: 2027,
      purchasePrice: 0,
      currentValue: 0,
      growthRate: plan.settings.inflationRate,
      saleCostPercent: 0,
    });
    expect(item.id).toBeTruthy();
  });

  it("future home waits for retirement, inside the plan's years, with no made-up price", () => {
    const item = newItem("asset", plan, "futurePurchase");
    expect(item).toMatchObject({
      assetType: "house",
      name: "Future home",
      purchaseYear: 2047,
      purchasePrice: 0,
      currentValue: 0,
      growthRate: plan.settings.inflationRate,
      saleCostPercent: 6,
    });
    expect(item.id).toBeTruthy();
  });

  it("future home starts the next year when retirement has passed, and never past the plan's end", () => {
    const retired = newItem("asset", planWith({ currentAge: 70, retirementAge: 65 }), "futurePurchase");
    expect(retired.purchaseYear).toBe(2028);
    const nearEnd = newItem("asset", planWith({ currentAge: 92, maxAge: 95, retirementAge: 94 }), "futurePurchase");
    expect(nearEnd.purchaseYear).toBe(2029);
    const atEnd = newItem("asset", planWith({ currentAge: 95, maxAge: 95 }), "futurePurchase");
    expect(atEnd.purchaseYear).toBe(2027);
  });
});

describe("AssetEditor timing and sale fields", () => {
  const plan = planWith();

  it("offers Overseas property / asset as a kind", () => {
    const patch = vi.fn();
    const tree = expand(<AssetEditor item={asset({ assetType: "house" })} plan={plan} patch={patch} />);
    const kind = select(tree, "Kind");
    expect(optionLabels(kind)).toEqual(["Home", "Overseas property / asset", "Car", "Something else"]);
    (kind.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "overseas" } });
    expect(patch).toHaveBeenLastCalledWith({ assetType: "overseas" });
  });

  it("switches Already own it to Buy later, copying the value into the price and advancing a too-early sale", () => {
    const patch = vi.fn();
    const tree = expand(<AssetEditor item={asset({ currentValue: 300_000, sellYear: 2030 })} plan={plan} patch={patch} />);
    const when = segmented(tree, "When you buy it");
    expect(when.props.value).toBe("own");
    expect(when.props.options).toEqual([
      { value: "own", label: "Already own it" },
      { value: "later", label: "Buy later" },
    ]);
    (when.props.onChange as (mode: string) => void)("later");
    expect(patch).toHaveBeenLastCalledWith({ purchaseYear: 2047, purchasePrice: 300_000, sellYear: 2047 });

    // Clicking the tab that is already on does nothing.
    patch.mockClear();
    (when.props.onChange as (mode: string) => void)("own");
    expect(patch).not.toHaveBeenCalled();
  });

  it("switches Buy later to Already own it and copies the price into today's value when empty", () => {
    const patch = vi.fn();
    const tree = expand(<AssetEditor item={asset({ purchaseYear: 2047, purchasePrice: 400_000, currentValue: 0 })} plan={plan} patch={patch} />);
    const when = segmented(tree, "When you buy it");
    expect(when.props.value).toBe("later");
    (when.props.onChange as (mode: string) => void)("own");
    expect(patch).toHaveBeenLastCalledWith({ purchaseYear: 2027, currentValue: 400_000 });
  });

  it("does nothing when the tab that is already on is clicked, in either direction", () => {
    const patch = vi.fn();
    const futureTree = expand(<AssetEditor item={asset({ purchaseYear: 2047, purchasePrice: 400_000 })} plan={plan} patch={patch} />);
    (segmented(futureTree, "When you buy it").props.onChange as (mode: string) => void)("later");
    expect(patch).not.toHaveBeenCalled();
  });

  it("cannot switch to Buy later when already at the plan's last age", () => {
    const patch = vi.fn();
    const atEnd = planWith({ currentAge: 95, maxAge: 95 });
    const tree = expand(<AssetEditor item={asset({ currentValue: 300_000 })} plan={atEnd} patch={patch} />);
    (segmented(tree, "When you buy it").props.onChange as (mode: string) => void)("later");
    expect(patch).not.toHaveBeenCalled();
  });

  it("shows Buy at age and Price for a future purchase and updates the purchase year by age", () => {
    const patch = vi.fn();
    const tree = expand(<AssetEditor item={asset({ assetType: "house", purchaseYear: 2047, purchasePrice: 400_000, currentValue: 0, sellYear: 2048 })} plan={plan} patch={patch} />);
    expect(field(tree, "Buy at age").props.hint).toBe("In 2047");
    const buyAge = numberInput(tree, "Buy at age");
    expect(buyAge.props.value).toBe(60);
    expect(buyAge.props.min).toBe(41);
    expect(buyAge.props.max).toBe(95);
    (buyAge.props.onChange as (value: number) => void)(70);
    expect(patch).toHaveBeenLastCalledWith({ purchaseYear: 2057, sellYear: 2057 });

    expect(hasField(tree, "Worth today")).toBe(false);
    const price = numberInput(tree, "Price (today's $)");
    // A future purchase that only has a current value still shows that figure as its price.
    const legacy = expand(<AssetEditor item={asset({ purchaseYear: 2047, purchasePrice: 0, currentValue: 400_000 })} plan={plan} patch={vi.fn()} />);
    expect(numberInput(legacy, "Price (today's $)").props.value).toBe(400_000);
    expect(price.props.value).toBe(400_000);
    (price.props.onChange as (value: number) => void)(500_000);
    expect(patch).toHaveBeenLastCalledWith({ purchasePrice: 500_000, currentValue: 500_000 });
    expect(hasField(tree, "Sell it in")).toBe(false);
  });

  it("uses age-first selling with a minimum at purchase age, and clears to Keep it", () => {
    const patch = vi.fn();
    const owned = expand(<AssetEditor item={asset({ sellYear: 2030, purchasePrice: 100_000 })} plan={plan} patch={patch} />);
    expect(field(owned, "Sell at age").props.hint).toBe("In 2030");
    const sellAge = numberInput(owned, "Sell at age");
    expect(sellAge.props.value).toBe(43);
    expect(sellAge.props.min).toBe(40);
    expect(sellAge.props.max).toBe(95);
    expect(sellAge.props.placeholder).toBe("Keep it");
    (sellAge.props.onChange as (value: number | undefined) => void)(50);
    expect(patch).toHaveBeenLastCalledWith({ sellYear: 2037 });
    (sellAge.props.onChange as (value: number | undefined) => void)(undefined);
    expect(patch).toHaveBeenLastCalledWith({ sellYear: undefined });

    const future = expand(<AssetEditor item={asset({ purchaseYear: 2047, purchasePrice: 400_000 })} plan={plan} patch={vi.fn()} />);
    expect(numberInput(future, "Sell at age").props.min).toBe(60);
  });
});

describe("AssetEditor overseas currency entry", () => {
  const plan = planWith();

  it("offers US dollars or local currency only for overseas assets or ones already converted", () => {
    const overseas = expand(<AssetEditor item={asset()} plan={plan} patch={vi.fn()} />);
    const mode = segmented(overseas, "Enter worth in");
    expect(mode.props.value).toBe("usd");
    expect(mode.props.options).toEqual([
      { value: "usd", label: "US dollars ($)" },
      { value: "local", label: "Local currency → USD" },
    ]);
    expect(hasField(overseas, "Worth today")).toBe(true);
    expect(hasField(overseas, "Price (today's $)")).toBe(false);

    const localMode = expand(<AssetEditor item={asset({ assetType: "house" })} plan={plan} patch={vi.fn()} />);
    expect(hasField(localMode, "Enter worth in")).toBe(false);

    const alreadyConverted = expand(<AssetEditor item={asset({ assetType: "house", sourceCurrency: "INR" })} plan={plan} patch={vi.fn()} />);
    expect(hasField(alreadyConverted, "Enter worth in")).toBe(true);

    const laterMode = expand(<AssetEditor item={asset({ purchaseYear: 2047, purchasePrice: 400_000 })} plan={plan} patch={vi.fn()} />);
    expect(hasField(laterMode, "Enter worth in")).toBe(true);
    expect(hasField(laterMode, "Price (today's $)")).toBe(true);
  });

  it("switches into local currency with INR and back to US dollars clearing the stored conversion", () => {
    const patch = vi.fn();
    const usd = expand(<AssetEditor item={asset()} plan={plan} patch={patch} />);
    (segmented(usd, "Enter worth in").props.onChange as (mode: string) => void)("local");
    expect(patch).toHaveBeenLastCalledWith({ sourceCurrency: "INR" });

    patch.mockClear();
    const local = expand(<AssetEditor item={asset({
      sourceCurrency: "INR", sourceAmount: 15_000_000, conversionRate: 0.0118, convertedOn: "2026-12-29", currentValue: 177_000,
    })} plan={plan} patch={patch} />);
    expect(segmented(local, "Enter worth in").props.value).toBe("local");
    (segmented(local, "Enter worth in").props.onChange as (mode: string) => void)("usd");
    expect(patch).toHaveBeenLastCalledWith({
      sourceCurrency: undefined, sourceAmount: undefined, conversionRate: undefined, convertedOn: undefined,
    });
  });

  it("renders local-currency fields, a calm lookup button and the stored-value confirmation", () => {
    const markup = renderToStaticMarkup(
      <AssetEditor
        item={asset({ sourceCurrency: "INR", sourceAmount: 15_000_000, conversionRate: 0.0118, convertedOn: "2026-12-29", currentValue: 177_000 })}
        plan={plan}
        patch={vi.fn()}
      />,
    );
    expect(markup).toContain("INR — Indian rupee");
    expect(markup).toContain("Amount in INR");
    expect(markup).toContain("Rate (USD per 1 INR)");
    expect(markup).toContain("Look up today&#x27;s rate");
    expect(markup).toContain(
      "Stored in plan as $177,000 USD (rate on 2026-12-29). No ongoing FX drift is tracked. Rate lookup fetches public exchange rates only; nothing personal is sent.",
    );
  });

  it("keeps small rates to six decimals and reveals a custom 3-letter currency field", () => {
    const markup = renderToStaticMarkup(
      <AssetEditor
        item={asset({ sourceCurrency: "VND", sourceAmount: 1_000_000, conversionRate: 0.000072, currentValue: 72 })}
        plan={plan}
        patch={vi.fn()}
      />,
    );
    expect(markup).toContain("Amount in VND");
    expect(markup).toContain("Rate (USD per 1 VND)");
    expect(markup).toContain('value="0.000072"');
    expect(markup).toContain("Currency code");
    expect(markup).toContain('value="VND"');
  });

  it("keeps rates far below one ten-thousandth visible instead of rounding them away", () => {
    const markup = renderToStaticMarkup(
      <AssetEditor
        item={asset({ sourceCurrency: "VND", sourceAmount: 1_000_000_000, conversionRate: 0.0000004, currentValue: 400 })}
        plan={plan}
        patch={vi.fn()}
      />,
    );
    expect(markup).toContain('value="0.0000004"');
  });

  it("keeps the rate editable and shows the USD value when no rate has been fetched yet", () => {
    const markup = renderToStaticMarkup(
      <AssetEditor item={asset({ sourceCurrency: "INR", sourceAmount: 15_000_000, currentValue: 177_000 })} plan={plan} patch={vi.fn()} />,
    );
    expect(markup).toContain("Rate (USD per 1 INR)");
    expect(markup).toContain('placeholder="0"');
    expect(markup).toContain("Stored in plan as $177,000 USD. No ongoing FX drift is tracked.");
  });
});

describe("overseas rate lookup and manual rate edits", () => {
  beforeEach(() => {
    vi.mocked(lookupUsdRate).mockReset();
  });

  it("updates conversionRate, convertedOn and USD currentValue for an owned asset", async () => {
    vi.mocked(lookupUsdRate).mockResolvedValue({ ok: true, usdPerUnit: 0.0118, date: "2026-12-29", source: "test" });
    const patch = vi.fn();
    const result = await applyRateLookup(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000 }), false, patch);
    expect(lookupUsdRate).toHaveBeenCalledWith("INR");
    expect(result).toEqual({ ok: true, usdPerUnit: 0.0118, date: "2026-12-29", source: "test" });
    expect(patch).toHaveBeenCalledWith({
      sourceCurrency: "INR", conversionRate: 0.0118, convertedOn: "2026-12-29", currentValue: 177_000,
    });
  });

  it("updates the purchase price for a future purchase", async () => {
    vi.mocked(lookupUsdRate).mockResolvedValue({ ok: true, usdPerUnit: 0.0118, date: "2026-12-29", source: "test" });
    const patch = vi.fn();
    await applyRateLookup(asset({ sourceCurrency: "INR", sourceAmount: 10_000_000, purchaseYear: 2047 }), true, patch);
    expect(patch).toHaveBeenCalledWith({
      sourceCurrency: "INR", conversionRate: 0.0118, convertedOn: "2026-12-29", purchasePrice: 118_000, currentValue: 118_000,
    });
  });

  it("keeps the existing USD value when no local amount was entered", async () => {
    vi.mocked(lookupUsdRate).mockResolvedValue({ ok: true, usdPerUnit: 0.0118, date: "2026-12-29", source: "test" });
    const patch = vi.fn();
    await applyRateLookup(asset({ sourceCurrency: "INR", currentValue: 177_000 }), false, patch);
    expect(patch).toHaveBeenCalledWith({ sourceCurrency: "INR", conversionRate: 0.0118, convertedOn: "2026-12-29" });
  });

  it("patches nothing and returns a calm error when the lookup is offline or fails", async () => {
    const patch = vi.fn();
    vi.mocked(lookupUsdRate).mockResolvedValue({ ok: false, error: "Could not look up today's rate — enter it manually" });
    const offline = await applyRateLookup(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000 }), false, patch);
    expect(offline).toEqual({ ok: false, error: "Could not look up today's rate — enter it manually" });
    expect(patch).not.toHaveBeenCalled();

    vi.mocked(lookupUsdRate).mockRejectedValue(new Error("network down"));
    const rejected = await applyRateLookup(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000 }), false, patch);
    expect(rejected.ok).toBe(false);
    expect(patch).not.toHaveBeenCalled();
  });

  it("does not apply a lookup that finished after the editor moved on", async () => {
    vi.mocked(lookupUsdRate).mockResolvedValue({ ok: true, usdPerUnit: 0.0118, date: "2026-12-29", source: "test" });
    const patch = vi.fn();
    const stale = await applyRateLookup(
      asset({ sourceCurrency: "INR", sourceAmount: 15_000_000 }), false, patch, () => false,
    );
    expect(stale.ok).toBe(true);
    expect(patch).not.toHaveBeenCalled();

    await applyRateLookup(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000 }), false, patch, () => true);
    expect(patch).toHaveBeenCalledWith({
      sourceCurrency: "INR", conversionRate: 0.0118, convertedOn: "2026-12-29", currentValue: 177_000,
    });
  });

  it("manual rate edits recalculate USD immediately and clear the fetched date", () => {
    expect(localRateChanges(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000, convertedOn: "2026-12-29" }), 0.012, false))
      .toEqual({ conversionRate: 0.012, convertedOn: undefined, currentValue: 180_000 });
    expect(localRateChanges(asset({ sourceCurrency: "INR", sourceAmount: 15_000_000, currentValue: 177_000 }), 0, false))
      .toEqual({ conversionRate: 0, convertedOn: undefined });
    expect(localRateChanges(asset({ sourceCurrency: "INR", sourceAmount: 10_000_000, purchaseYear: 2047 }), 0.012, true))
      .toEqual({ conversionRate: 0.012, convertedOn: undefined, purchasePrice: 120_000, currentValue: 120_000 });
  });

  it("changing the local amount updates USD only when a valid rate exists", () => {
    expect(localAmountChanges(asset({ conversionRate: 0.0118 }), 15_000_000, false))
      .toEqual({ sourceAmount: 15_000_000, currentValue: 177_000 });
    expect(localAmountChanges(asset({ conversionRate: 0.0118 }), 10_000_000, true))
      .toEqual({ sourceAmount: 10_000_000, purchasePrice: 118_000, currentValue: 118_000 });
    expect(localAmountChanges(asset({}), 5_000, false)).toEqual({ sourceAmount: 5_000 });
  });
});

function elements(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const el = node as El;
  return [el, ...elements(el.props.children as ReactNode)];
}

function button(root: ReactNode, label: string): El {
  const found = elements(root).find((el) => typeof el.props.onClick === "function" && textOf(el.props.children as ReactNode) === label);
  if (!found) throw new Error(`No button labelled ${label}`);
  return found;
}

function renderProperty(plan: PlanData, onAdd: (type: EditableItemType, preset?: ItemPreset) => void) {
  return PartView({
    part: "property", plan, onAdd, onEdit: () => undefined, onAddSpending: () => undefined, onProblem: () => undefined, onGo: () => undefined,
  });
}

describe("PartView property section", () => {
  const plan = planWith();
  plan.realAssets = [
    asset({
      id: "overseas", name: "Flat in Pune", purchaseYear: 2015, purchasePrice: 100_000, currentValue: 177_000,
      growthRate: 0.05, sourceCurrency: "INR", sourceAmount: 15_000_000,
    }),
    asset({
      id: "future", assetType: "house", name: "Future home", purchaseYear: 2047, purchasePrice: 400_000, currentValue: 0,
      growthRate: 0.025, saleCostPercent: 6, sellYear: 2047,
    }),
  ];

  it("shows overseas conversion, future purchase age, growth and sale wording with the right values", () => {
    const markup = renderToStaticMarkup(renderProperty(plan, vi.fn()));
    expect(markup).toContain("Overseas · INR 15,000,000 → USD");
    expect(markup).toContain("Grows 5.0% a year");
    expect(markup).toContain("You keep it");
    expect(markup).toContain("$177,000");
    expect(markup).toContain("Planned purchase at age 60 (2047)");
    expect(markup).toContain("Grows 2.5% a year");
    expect(markup).toContain("Sold at age 60 (2047)");
    expect(markup).toContain("$400,000");
  });

  it("offers calm Overseas asset and Future purchase preset buttons", () => {
    const onAdd = vi.fn();
    const view = renderProperty(plan, onAdd);
    for (const [label, preset] of [
      ["Overseas asset", "overseasAsset"],
      ["Future purchase", "futurePurchase"],
    ] as const) {
      const el = button(view, label);
      expect(el.type).toBe(Button);
      expect(el.props.size).toBe("sm");
      expect(el.props.variant ?? "secondary").toBe("secondary");
      (el.props.onClick as () => void)();
      expect(onAdd).toHaveBeenLastCalledWith("asset", preset);
    }
    const add = button(view, "Add something you own");
    (add.props.onClick as () => void)();
    expect(onAdd).toHaveBeenLastCalledWith("asset");
  });
});
