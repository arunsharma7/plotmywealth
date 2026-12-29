import { afterEach, describe, expect, it, vi } from "vitest";
import page from "../../../index.html?raw";
import script from "../../../public/theme.js?raw";
import { resolveActiveTheme, THEMES, type Appearance, type ThemeId } from "../tokens";

/** Runs the script with these choices saved, and gives what it did to the page. */
function start(theme: string | null, appearance: string | null, prefersDark: boolean) {
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  let color = "";
  const saved: Record<string, string | null> = { plotmywealth_theme: theme, plotmywealth_appearance: appearance };
  vi.stubGlobal("localStorage", { getItem: (key: string) => saved[key] ?? null });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: prefersDark }) });
  vi.stubGlobal("document", { documentElement: root, querySelector: () => ({ setAttribute: (_: string, value: string) => { color = value; } }) });
  new Function(script)();
  return { theme: root.dataset.theme, scheme: root.style.colorScheme, color };
}

describe("the first paint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("already has the colors that the app picks, so nothing starts light and turns dark", () => {
    for (const theme of [null, "notebook", "chalk"]) {
      for (const appearance of [null, "system", "light", "dark"]) {
        for (const prefersDark of [true, false]) {
          const active = resolveActiveTheme((theme ?? "notebook") as ThemeId, (appearance ?? "system") as Appearance, prefersDark);
          expect(start(theme, appearance, prefersDark)).toEqual({
            theme: active, scheme: active.endsWith("_dark") ? "dark" : "light", color: THEMES[active].ground,
          });
        }
      }
    }
  });

  it("waits for the script, which stands after the color it changes and before the app", () => {
    expect(page).toMatch(/name="theme-color"[\s\S]*<script src="\/theme\.js"><\/script>[\s\S]*<\/head>/);
  });
});
