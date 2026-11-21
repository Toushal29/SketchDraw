import type { Theme } from "../model";

export const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Black" },
];

const STORAGE_KEY = "sketchdraw-theme";

export function readThemePreference(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "system" || stored === "light" || stored === "dark") return stored;
  return "system";
}

export function writeThemePreference(theme: Theme) {
  localStorage.setItem(STORAGE_KEY, theme);
}

export function applyTheme(theme: Theme, system: "light" | "dark" = "dark") {
  const el = document.documentElement;
  if (resolvedColorScheme(theme, system) === "light") {
    el.setAttribute("data-theme", "light");
  } else {
    el.removeAttribute("data-theme");
  }
}

export function resolvedColorScheme(theme: Theme, system: "light" | "dark" = "dark"): "light" | "dark" {
  return theme === "system" ? system : theme === "light" ? "light" : "dark";
}

