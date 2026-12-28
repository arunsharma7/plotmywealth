import { describe, expect, it } from "vitest";
import page from "../../../index.html?raw";
import forms from "../../index.css?raw";
import frame from "../app.css?raw";

/** The rule for a selector, the last one that mentions a safe area. */
function rulesFor(css: string, selector: string): string {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, names]) => names.split(",").some((name) => name.trim().endsWith(selector)))
    .map(([, , body]) => body)
    .join("\n");
}

describe("the clock, camera and home bar of a phone", () => {
  it("reach the page, because it fills the whole screen", () => {
    expect(page).toContain("viewport-fit=cover");
    expect(frame).toContain("--safe-top: env(safe-area-inset-top, 0px)");
  });

  it.each([
    [frame, ".pmw-phone-top", ["top", "left", "right"]],
    [frame, ".pmw-phone-nav", ["left", "right"]],
    [frame, ".pmw-main", ["left", "right"]],
    [frame, ".pmw-top", ["top", "right"]],
    [frame, ".pmw-side", ["top", "bottom", "left"]],
    [forms, ".pmw-inspector", ["top", "left", "right"]],
    [forms, ".pmw-inspector-body", ["bottom"]],
    [frame, ".pmw-entry", ["top", "bottom", "left", "right"]],
    [forms, ".pmw-palette-backdrop", ["top", "bottom", "left", "right"]],
    [forms, ".pmw-toasts", ["bottom", "right"]],
  ])("never cover part %#", (css, selector, edges) => {
    const rules = rulesFor(css, selector);
    for (const edge of edges) expect(rules, `${selector} ${edge}`).toContain(`var(--safe-${edge})`);
  });

  it("stay clear while the page is pulled down, because only the inner part scrolls", () => {
    const body = rulesFor(frame, "body");
    expect(body).toContain("position: fixed");
    expect(body).toContain("overscroll-behavior: none");
    expect(rulesFor(frame, ".pmw-main")).toContain("overscroll-behavior: contain");
  });

  it("leave a gap under the floating menu, and let the last lines of a page scroll clear of it", () => {
    expect(frame).toContain("--menu-gap: max(14px, calc(var(--safe-bottom) - 10px))");
    const bar = rulesFor(frame, ".pmw-phone-nav");
    expect(bar).toContain("position: fixed");
    expect(bar).toContain("bottom: var(--menu-gap)");
    expect(rulesFor(frame, ".pmw-main")).toContain("calc(120px + var(--safe-bottom))");
  });
});

describe("the height of the app", () => {
  it("is what the browser gives and never more, so that the bottom menu can't be cut off", () => {
    expect(rulesFor(frame, "body")).toMatch(/height: 100%;/);
    expect(rulesFor(frame, "#root")).toMatch(/height: 100%;/);
    expect(frame + forms).not.toMatch(/--app-height|[^-]height: 100[ls]?vh/);
  });

  it("grows to the whole screen on an iPhone, because the page asks for it, and never past it", () => {
    expect(frame).toMatch(/@media \(display-mode: standalone\) \{\s*html \{ min-height: min\(100lvh, calc\(100% \+ env\(safe-area-inset-top, 0px\)\)\); \}/);
  });

  it("starts below the clock on an iPhone, where the other setting makes the app too short", () => {
    expect(page).toContain('name="apple-mobile-web-app-status-bar-style" content="default"');
  });
});
