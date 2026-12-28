export type ThemeId = "notebook" | "chalk";
export type Appearance = "system" | "light" | "dark";
export type ActiveThemeId = "notebook" | "notebook_dark" | "chalk" | "chalk_dark";

export interface ThemePalette {
  ground: string;
  panel: string;
  ink: string;
  details: string;
  rule: string;
  highlight: string;
  onHighlight: string;
  danger: string;
  series: {
    forest: string;
    cobalt: string;
    amber: string;
    terracotta: string;
  };
}

const LIGHT_SERIES = {
  forest: "#1F7A44",
  cobalt: "#2F5BD3",
  amber: "#B35400",
  terracotta: "#C8341C",
} as const;

const DARK_SERIES = {
  forest: "#6CC48E",
  cobalt: "#8FAAFF",
  amber: "#F0A35E",
  terracotta: "#FF8A70",
} as const;

export const THEMES: Record<ActiveThemeId, ThemePalette> = {
  notebook: {
    ground: "#F6F1E7",
    panel: "#FFFDF8",
    ink: "#1D1B16",
    details: "#676155",
    rule: "#DED6C5",
    highlight: "#FFE27A",
    onHighlight: "#1D1B16",
    danger: "#B92E17",
    series: LIGHT_SERIES,
  },
  notebook_dark: {
    ground: "#171511",
    panel: "#221F19",
    ink: "#F3EDE0",
    details: "#BDB5A5",
    rule: "#3A352B",
    highlight: "#FFE27A",
    onHighlight: "#1D1B16",
    danger: "#FF8A70",
    series: DARK_SERIES,
  },
  chalk: {
    ground: "#FFFFFF",
    panel: "#F6F6F4",
    ink: "#111214",
    details: "#6B6F76",
    rule: "#ECECE9",
    highlight: "#FFE27A",
    onHighlight: "#111214",
    danger: "#B92E17",
    series: LIGHT_SERIES,
  },
  chalk_dark: {
    ground: "#15211C",
    panel: "#1E2D26",
    ink: "#F4F6F2",
    details: "#AEBBB3",
    rule: "#33463C",
    highlight: "#FFE27A",
    onHighlight: "#111214",
    danger: "#FF9A82",
    series: DARK_SERIES,
  },
};

export function resolveActiveTheme(
  theme: ThemeId,
  appearance: Appearance,
  prefersDark: boolean,
): ActiveThemeId {
  const useDark = appearance === "dark" || (appearance === "system" && prefersDark);
  if (theme === "chalk") {
    return useDark ? "chalk_dark" : "chalk";
  }
  return useDark ? "notebook_dark" : "notebook";
}
