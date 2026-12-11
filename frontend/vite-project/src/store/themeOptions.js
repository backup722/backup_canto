export const THEME_STORAGE_KEY = "canto-theme";
export const SYSTEM_THEME_QUERY = "(prefers-color-scheme: light)";
export const THEME_OPTIONS = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function isValidTheme(theme) {
  return THEME_OPTIONS.some(option => option.id === theme);
}

export function readThemePreference(stored) {
  if (isValidTheme(stored)) return stored;
  if (stored === "light-blue" || stored === "neo-brutalist-light") return "light";
  return "dark";
}

export function themeCanvas(resolved) {
  return resolved === "light" ? "#f8f7f4" : "#0d0e10";
}
