import { createContext, useContext } from "react";
import type { ActiveThemeId, Appearance, ThemeId, ThemePalette } from "./tokens";

export interface ThemeContextValue {
  theme: ThemeId;
  appearance: Appearance;
  activeTheme: ActiveThemeId;
  palette: ThemePalette;
  setTheme: (theme: ThemeId) => void;
  setAppearance: (appearance: Appearance) => void;
  toggleAppearance: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside a ThemeProvider");
  }
  return ctx;
}
