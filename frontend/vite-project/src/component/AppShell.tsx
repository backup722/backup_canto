import type { ReactNode } from "react";
import { Link, useMatch, useSearchParams } from "react-router-dom";
import { useTheme } from "../store/useTheme";
import Icon from "./Icon";
import CommandPalette from "./CommandPalette";

type AppShellProps = {
  children: ReactNode;
  tempo: ReactNode;
  account: ReactNode;
  commandKey?: string;
  onOpenTheme: () => void;
  focusMode: boolean;
  tactileControls: boolean;
};

export default function AppShell({ children, tempo, account, commandKey, onOpenTheme, focusMode, tactileControls }: AppShellProps) {
  const { theme, resolved, toggle } = useTheme();
  const isDark = resolved === "dark";
  const homeMatch = useMatch("/home/*");
  const watchMatch = useMatch("/watch/:videoId");
  const [search] = useSearchParams();
  const playlistWatch = Boolean(watchMatch && search.get("playlist"));
  const libraryMatch = useMatch("/library");
  const importMatch = useMatch("/import");
  const savedMatch = useMatch("/saved-videos/*");
  const nextTheme = isDark ? "light" : "dark";
  const currentTheme = isDark ? "Darkroom Ink" : "Paper";
  const preference = theme === "system" ? "System preference" : "Manual preference";

  return <div className="studio-shell" data-focus-mode={focusMode} data-tactile-controls={tactileControls || undefined}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="app-topbar studio-header sticky top-0 z-40 h-[52px] border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
      <div className="app-topbar-inner">
        <Link to="/library" className="app-mark chrome-dimmable" aria-label="Canto home">
          <Icon name="play_circle" className="size-6 text-brand" />
          <span className="app-mark-word">Canto</span>
        </Link>
        <nav className="app-navigation chrome-dimmable" aria-label="Main">
          <Link to="/library" aria-current={homeMatch || libraryMatch || playlistWatch ? "page" : undefined}>Library</Link>
          <Link to="/import" aria-current={importMatch ? "page" : undefined}>Import</Link>
          <Link to="/saved-videos" aria-current={savedMatch || (watchMatch && !playlistWatch) ? "page" : undefined}>Saved</Link>
        </nav>
        <div className="app-topbar-actions">
          <CommandPalette key={commandKey} onOpenTheme={onOpenTheme} />
          {tempo}
          <button type="button" className="app-theme-toggle" onClick={toggle}
            aria-label={`Switch to ${nextTheme} theme`} title={`Current theme: ${currentTheme} (${preference}). Switch to ${nextTheme} theme.`}>
            <Icon name={isDark ? "dark_mode" : "light_mode"} className="size-5" />
          </button>
          {account}
        </div>
      </div>
    </header>
    <main className="studio-main" id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}
