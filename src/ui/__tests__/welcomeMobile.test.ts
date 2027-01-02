import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import frame from "../app.css?raw";
import { WorkbenchShell, type WorkbenchShellProps } from "../../features/shell/WorkbenchShell";
import { MoreView } from "../../features/shell/MoreView";
import { PlansView } from "../../features/plans/PlansView";
import { EntryFrame } from "../../features/start/EntryFrame";
import { WelcomeView } from "../../features/start/WelcomeView";

// The components are called directly so their handlers can be checked without a DOM.
// Only the hooks that would otherwise need a renderer are replaced.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useRef: <T,>(value: T) => ({ current: value }),
    useEffect: () => undefined,
    useState: <T,>(initial: T | (() => T)) => [typeof initial === "function" ? (initial as () => T)() : initial, () => undefined],
  };
});

type El = ReactElement<Record<string, unknown>>;

function nodes(node: ReactNode): El[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!isValidElement(node)) return [];
  const el = node as El;
  const children = el.props.children as ReactNode;
  const nested = nodes(children);
  const items = el.props.items;
  if (Array.isArray(items)) {
    for (const item of items) if (item && typeof item === "object" && "title" in item) nested.push(item as unknown as El);
  }
  return [el, ...nested];
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!isValidElement(node)) {
    if (node && typeof node === "object" && "title" in node) {
      const item = node as { title?: unknown; meta?: unknown };
      return `${typeof item.title === "string" ? item.title : ""} ${typeof item.meta === "string" ? item.meta : ""}`.trim();
    }
    return "";
  }
  const props = (node as El).props;
  return textOf(props.children as ReactNode) || (typeof props.title === "string" ? props.title : "");
}

function buttonsIn(node: ReactNode): El[] {
  return nodes(node).filter((el) => el.type === "button" || (el.props.title !== undefined && el.props.onClick !== undefined));
}

function cssBlock(css: string, marker: string): string {
  const start = css.indexOf(marker);
  if (start < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  return "";
}

/** Rem values that appear in font-size declarations, in px. */
function fontSizePx(block: string): number[] {
  return [...block.matchAll(/font-size:\s*([^;]+);/g)].flatMap(([, value]) => {
    const rem = value.match(/(\d*\.?\d+)rem/);
    if (rem) return [Number(rem[1]) * 16];
    const px = value.match(/(\d*\.?\d+)px/);
    if (px) return [Number(px[1])];
    // clamp(min, preferred, max): the minimum is what matters for the floor.
    const clampRem = value.match(/clamp\(\s*(\d*\.?\d+)rem/);
    return clampRem ? [Number(clampRem[1]) * 16] : [];
  });
}

const shellProps = (overrides: Partial<WorkbenchShellProps> = {}): WorkbenchShellProps => ({
  page: "home",
  onGo: vi.fn(),
  onWelcome: vi.fn(),
  planName: "My plan",
  syncStatus: "saved",
  place: "tab",
  canUndo: false,
  canRedo: false,
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  onSave: vi.fn(),
  onOpenSearch: vi.fn(),
  currentUser: null,
  onSignIn: null,
  onSignOut: vi.fn(),
  inspectorOpen: false,
  inspectorTitle: "",
  onCloseInspector: vi.fn(),
  inspectorContent: null,
  children: null,
  ...overrides,
});

const planProps = (overrides: Record<string, unknown> = {}) => ({
  currentUser: null,
  activePlanName: "My plan",
  activePlanId: null,
  savedPlans: [],
  onSelectPlan: vi.fn(),
  onRenamePlan: vi.fn(),
  onSaveAsNew: vi.fn(),
  onStart: vi.fn(),
  onWelcome: vi.fn(),
  place: "tab" as const,
  waiting: [],
  onDecide: vi.fn(),
  onErase: vi.fn(),
  versions: 0,
  onCompare: vi.fn(),
  onDeletePlan: vi.fn(),
  onExportJson: vi.fn(),
  onImportJson: vi.fn(),
  onSignIn: null,
  ...overrides,
});

describe("the welcome page on a phone", () => {
  const mobile = cssBlock(frame, "@media (max-width: 680px)");
  const compact = cssBlock(frame, "@media (max-width: 680px) and (max-height: 760px)");
  const short = cssBlock(frame, "@media (max-width: 680px) and (max-height: 592px)");

  it("keeps every text size at 12px or more in both phone layouts", () => {
    const sizes = [...fontSizePx(mobile), ...fontSizePx(compact)];
    expect(fontSizePx(mobile).length).toBeGreaterThan(0);
    expect(fontSizePx(compact).length).toBeGreaterThan(0);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(12);
    expect(mobile).toContain(".pmw-entry:has(.pmw-welcome) > .pmw-advice { padding-top: 12px; font-size: 0.78125rem; line-height: 1.4; }");
    expect(compact).toContain(".pmw-entry:has(.pmw-welcome) > .pmw-advice { padding-top: 8px; font-size: 0.75rem; line-height: 1.35; }");
  });

  it("keeps the full, generous welcome layout as the default on a phone", () => {
    expect(mobile).toContain(".pmw-entry:has(.pmw-welcome) { padding: calc(14px + var(--safe-top)) calc(20px + var(--safe-right)) max(18px, calc(12px + var(--safe-bottom))) calc(20px + var(--safe-left)); }");
    expect(mobile).toContain(".pmw-welcome { flex: 1 1 auto; min-height: 0; justify-content: space-evenly; gap: 22px; margin: 12px auto 16px; }");
    expect(mobile).toContain(".pmw-welcome-words { gap: 16px; }");
    expect(mobile).toContain(".pmw-welcome h1 { font-size: clamp(1.75rem, 8.4vw, 2.625rem); line-height: 1.12; }");
    expect(mobile).toContain(".pmw-welcome p { font-size: 1rem; line-height: 1.48; }");
    expect(mobile).toContain(".pmw-welcome .pmw-btn { min-height: 48px; }");
    expect(mobile).toContain(".pmw-welcome .pmw-example { flex: 1 1 auto; min-height: 0; justify-content: center; }");
    expect(mobile).toContain(".pmw-welcome .pmw-example-plot { flex: 1 1 140px; min-height: 88px; max-height: 260px; }");
    expect(mobile).toContain(".pmw-welcome .pmw-example-ages { padding-top: 8px; font-size: 0.9375rem; }");
    expect(mobile).toContain(".pmw-welcome .pmw-example figcaption { margin-top: 10px; font-size: 0.8125rem; line-height: 1.42; }");
  });

  it("compacts on a phone browser with toolbars so it fits without scrolling", () => {
    expect(compact).toContain(".pmw-entry:has(.pmw-welcome) { padding: calc(8px + var(--safe-top)) calc(18px + var(--safe-right)) max(10px, var(--safe-bottom)) calc(18px + var(--safe-left)); }");
    expect(compact).toContain(".pmw-entry:has(.pmw-welcome) .pmw-entry-top, .pmw-entry:has(.pmw-welcome) .pmw-entry-brand { min-height: 36px; }");
    expect(compact).toContain(".pmw-welcome { gap: 14px; margin: 6px auto 8px; justify-content: space-between; }");
    expect(compact).toContain(".pmw-welcome-words { gap: 10px; }");
    expect(compact).toContain(".pmw-welcome h1 { font-size: clamp(1.75rem, 8.2vw, 2.35rem); line-height: 1.1; }");
    expect(compact).toContain(".pmw-welcome p { font-size: 0.9375rem; line-height: 1.4; }");
    expect(compact).toContain(".pmw-welcome .pmw-btn { min-height: 44px; }");
    expect(compact).toContain(".pmw-welcome .pmw-example { flex: 1 1 auto; min-height: 0; }");
    expect(compact).toContain(".pmw-welcome .pmw-example-plot { flex: 1 1 68px; min-height: 64px; max-height: 148px; }");
    expect(compact).toContain(".pmw-welcome .pmw-example-ages { padding-top: 6px; font-size: 0.875rem; }");
    expect(compact).toContain(".pmw-welcome .pmw-example figcaption { margin-top: 6px; font-size: 0.8125rem; line-height: 1.35; }");
  });

  it("scrolls as a whole on a very short screen instead of overlapping the note", () => {
    expect(short).toContain(".pmw-entry:has(.pmw-welcome) .pmw-welcome { flex: 1 0 auto; }");
  });

  it("keeps the loan-line and sub-ledger fields at 16px so a phone does not zoom into them", () => {
    expect(mobile).toContain(".pmw-sentence-sub .pmw-blank-input { font-size: 1rem; }");
    expect(mobile).toContain(".pmw-sub-value .pmw-blank-input { font-size: 1rem; }");
    expect(mobile).toContain(".pmw-sub-ledger { margin-top: 10px; padding-left: 12px;");
    expect(mobile).toContain(".pmw-sub-row { padding: 7px 0;");
    expect(mobile).toContain(".pmw-sub-value { font-size: 1rem; max-width: 100%; }");
    expect(mobile).toContain(".pmw-sentence-action .pmw-link { min-height: 44px; }");
  });

  it("still leaves the safe areas on the entry frame and doesn't touch the start layout", () => {
    const entry = cssBlock(frame, ".pmw-entry {");
    for (const edge of ["top", "right", "bottom", "left"]) {
      expect(entry).toContain(`var(--safe-${edge})`);
      expect(mobile).toContain(`var(--safe-${edge})`);
      expect(compact).toContain(`var(--safe-${edge})`);
    }
    expect(mobile).not.toContain(".pmw-start {");
    expect(frame).not.toContain("pmw-start-footer");
  });
});

describe("the welcome page itself", () => {
  const actionOf = (signedIn?: boolean) => {
    const tree = WelcomeView({ hasPlan: true, signedIn, onOpen: vi.fn(), onLeave: vi.fn() }) as unknown as El;
    return tree.props.action as { label: string; run: () => void } | undefined;
  };

  it("offers Sign in at the top right while signed out", () => {
    expect(actionOf(false)?.label).toBe("Sign in");
    expect(actionOf(undefined)?.label).toBe("Sign in");
  });

  it("offers no Sign in when opened from inside the app by a signed-in person", () => {
    expect(actionOf(true)).toBeUndefined();
  });
});

describe("the name at the top left", () => {
  const frame = (onHome?: () => void) => buttonsIn(EntryFrame({ onHome, children: null })).find((el) => el.props.className === "pmw-entry-brand")!;

  it("is a button on the pages before the app", () => {
    const onHome = vi.fn();
    (frame(onHome).props.onClick as () => void)();
    expect(onHome).toHaveBeenCalledOnce();
    expect(frame(onHome).props["aria-label"]).toBe("Plot My Wealth. Go to the home page");
    // Nowhere to go yet: it stays, and says so.
    expect(() => (frame().props.onClick as () => void)()).not.toThrow();
    expect(frame().props["aria-label"]).toBe("Plot My Wealth. Back to the top");
  });

  it("goes Home from the phone's top bar, next to the button that changes the plan", () => {
    const props = shellProps({ page: "plan" });
    const buttons = buttonsIn(WorkbenchShell(props));
    const click = (name: string) => (buttons.find((el) => el.props.className === name)!.props.onClick as () => void)();
    click("pmw-phone-brand");
    expect(props.onGo).toHaveBeenLastCalledWith("home");
    click("pmw-phone-plan");
    expect(props.onGo).toHaveBeenLastCalledWith("plans");
  });
});

describe("reaching the welcome page from inside the app", () => {
  it("opens the welcome page when the brand is clicked on Home", () => {
    const props = shellProps({ page: "home" });
    const brand = buttonsIn(WorkbenchShell(props)).find((el) => el.props.className === "pmw-side-brand")!;
    expect(brand).toBeTruthy();
    (brand.props.onClick as () => void)();
    expect(props.onWelcome).toHaveBeenCalledOnce();
    expect(props.onGo).not.toHaveBeenCalled();
  });

  it("goes Home when the brand is clicked from another page", () => {
    const props = shellProps({ page: "plans" });
    const brand = buttonsIn(WorkbenchShell(props)).find((el) => el.props.className === "pmw-side-brand")!;
    (brand.props.onClick as () => void)();
    expect(props.onGo).toHaveBeenCalledWith("home");
    expect(props.onWelcome).not.toHaveBeenCalled();
  });

  it("has a sidebar Welcome page and leaves it out without a handler", () => {
    const props = shellProps();
    const welcome = buttonsIn(WorkbenchShell(props)).find((el) => el.type === "button" && textOf(el).includes("Welcome page"))!;
    expect(welcome).toBeTruthy();
    (welcome.props.onClick as () => void)();
    expect(props.onWelcome).toHaveBeenCalledOnce();

    const without = buttonsIn(WorkbenchShell(shellProps({ onWelcome: undefined }))).find((el) => textOf(el).includes("Welcome page"));
    expect(without).toBeUndefined();
  });

  it("shows Welcome page in More and calls the handler", () => {
    const onWelcome = vi.fn();
    const tree = MoreView({ onGo: vi.fn(), onWelcome, signedIn: false, onSignIn: null, onSignOut: vi.fn() });
    const button = buttonsIn(tree).find((el) => el.type === "button" && textOf(el).includes("Welcome page"));
    expect(button).toBeTruthy();
    (button!.props.onClick as () => void)();
    expect(onWelcome).toHaveBeenCalledOnce();

    const absent = buttonsIn(MoreView({ onGo: vi.fn(), signedIn: false, onSignIn: null, onSignOut: vi.fn() }));
    expect(absent.some((el) => textOf(el).includes("Welcome page"))).toBe(false);
  });

  it("shows Welcome page under Add a plan and calls the handler", () => {
    const onWelcome = vi.fn();
    const tree = PlansView(planProps({ onWelcome }) as unknown as Parameters<typeof PlansView>[0]);
    const row = nodes(tree).find((el) => textOf(el).includes("Welcome page"))!;
    expect(row).toBeTruthy();
    expect(textOf(row)).toContain("The start page, with the example and five questions");
    const handler = (row.props?.onClick ?? (row as unknown as { onClick?: () => void }).onClick) as () => void;
    handler();
    expect(onWelcome).toHaveBeenCalledOnce();

    const absent = PlansView(planProps({ onWelcome: undefined }) as unknown as Parameters<typeof PlansView>[0]);
    expect(nodes(absent).some((el) => textOf(el).includes("Welcome page"))).toBe(false);
  });
});
