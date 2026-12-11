import { useId } from "react";
import { useTheme } from "../store/useTheme";
import { THEME_OPTIONS } from "../store/themeOptions";

export default function ThemePicker() {
  const id = useId();
  const { theme, resolved, setTheme } = useTheme();

  return <div className="relative min-w-0 max-w-full">
    <label htmlFor={id} className="sr-only">Theme</label>
    <select id={id} className="theme-picker" value={theme}
      onChange={(event) => setTheme(event.target.value)} title={`Current appearance: ${resolved === "light" ? "Paper" : "Darkroom Ink"}` }>
      {THEME_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="pointer-events-none absolute right-3 top-1/2 size-3 -translate-y-1/2 text-text-2"><path d="m4 6 4 4 4-4" /></svg>
  </div>;
}
