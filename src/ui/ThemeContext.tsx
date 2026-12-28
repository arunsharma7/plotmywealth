import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ThemeContext } from "./theme";
import {
  THEMES,
  resolveActiveTheme,
  type Appearance,
  type ThemeId,
} from "./tokens";

const THEME_STORAGE_KEY = "plotmywealth_theme";
const APPEARANCE_STORAGE_KEY = "plotmywealth_appearance";

function readTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "chalk" || raw === "notebook") return raw;
  } catch {
    // Ignore storage errors
  }
  return "notebook";
}

function readAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw === "system" || raw === "light" || raw === "dark") return raw;
  } catch {
    // Ignore storage errors
  }
  return "system";
}

function readPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(readTheme);
  const [appearance, setAppearanceState] = useState<Appearance>(readAppearance);
  const [prefersDark, setPrefersDark] = useState<boolean>(readPrefersDark);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);

  const activeTheme = useMemo(
    () => resolveActiveTheme(theme, appearance, prefersDark),
    [theme, appearance, prefersDark],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = activeTheme;
    root.style.colorScheme = activeTheme.endsWith("_dark") ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEMES[activeTheme].ground);
  }, [activeTheme]);

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleAppearance = useCallback(() => {
    const isCurrentlyDark = activeTheme.endsWith("_dark");
    setAppearance(isCurrentlyDark ? "light" : "dark");
  }, [activeTheme, setAppearance]);

  const value = useMemo(
    () => ({
      theme,
      appearance,
      activeTheme,
      palette: THEMES[activeTheme],
      setTheme,
      setAppearance,
      toggleAppearance,
    }),
    [theme, appearance, activeTheme, setTheme, setAppearance, toggleAppearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
