import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ThemeContext } from "./useTheme";
import { isValidTheme, readThemePreference, themeCanvas, SYSTEM_THEME_QUERY, THEME_STORAGE_KEY } from "./themeOptions";

function getStoredTheme() {
  try {
    return readThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

export function ThemeProvider({ children }) {
  const [theme, setSelectedTheme] = useState(getStoredTheme);
  const media = useMemo(() => theme === "system" ? window.matchMedia?.(SYSTEM_THEME_QUERY) : null, [theme]);
  const getSnapshot = useCallback(() => Boolean(media?.matches), [media]);
  const subscribe = useCallback(notify => {
    media?.addEventListener?.("change", notify);
    return () => media?.removeEventListener?.("change", notify);
  }, [media]);
  const prefersLight = useSyncExternalStore(subscribe, getSnapshot);
  const resolved = theme === "system" ? (prefersLight ? "light" : "dark") : theme;

  useLayoutEffect(() => {
    const root = document.documentElement;
    const canvas = themeCanvas(resolved);
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    root.style.backgroundColor = canvas;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", canvas);
  }, [resolved]);

  const setTheme = useCallback((next) => {
    if (!isValidTheme(next)) return;
    setSelectedTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The current tab still keeps the chosen preference in memory.
    }
  }, []);

  const toggle = useCallback(() => setTheme(resolved === "dark" ? "light" : "dark"), [resolved, setTheme]);
  const value = useMemo(() => ({ theme, resolved, toggle, setTheme }), [theme, resolved, toggle, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
