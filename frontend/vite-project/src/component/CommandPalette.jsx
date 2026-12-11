import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlaylistList } from '../store/usePlaylist';
import { playlistPath } from '../routes/workspacePaths';
import Icon from './Icon';
import './CommandPalette.css';

export default function CommandPalette({ onOpenTheme }) {
  const navigate = useNavigate();
  const location = useLocation();
  const playlists = usePlaylistList();
  const dialog = useRef(null);
  const input = useRef(null);
  const previousFocus = useRef(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const id = useId();

  const close = useCallback(() => {
    dialog.current?.close();
    if (previousFocus.current?.isConnected) previousFocus.current.focus();
  }, []);
  const open = useCallback(() => {
    if (dialog.current?.open) return;
    previousFocus.current = document.activeElement;
    setQuery('');
    setSelectedIndex(0);
    dialog.current?.showModal();
    input.current?.focus();
  }, []);
  const search = useCallback(() => {
    navigate('/search', { state: { focusSearch: true } });
    document.getElementById('library-search')?.focus();
  }, [navigate]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'k' && key !== '/') return;
      if (dialog.current?.open) {
        if (key === 'k') { event.preventDefault(); close(); }
        return;
      }
      if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]') ||
        document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      event.preventDefault();
      if (key === 'k') open();
      else search();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close, search]);

  useEffect(() => {
    const element = dialog.current;
    return () => { if (element?.open) element.close(); };
  }, [location.key]);

  const library = () => {
    navigate('/home');
    document.getElementById('main-content')?.focus();
  };
  const commands = [
    { id: 'library', label: 'Go to library', detail: 'Navigation', icon: 'library_books', run: library },
    { id: 'search', label: 'Search your library', detail: 'Video search', icon: 'search', run: search },
    ...playlists.map((playlist) => {
      const playlistId = playlist.id;
      return { id: `playlist:${playlistId}`, label: playlist.title, detail: 'Open playlist', icon: 'playlist_play', run: () => { navigate(playlistPath(playlistId)); document.getElementById('main-content')?.focus(); } };
    }),
    { id: 'theme', label: 'Theme…', detail: 'Appearance · System, Light or Dark', icon: 'light_mode', run: onOpenTheme },
  ];
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = commands.filter((command) => terms.every((term) => `${command.label} ${command.detail}`.toLowerCase().includes(term)));
  const activeIndex = Math.min(selectedIndex, matches.length - 1);
  const active = matches[activeIndex];
  const activeId = active?.id;
  const execute = (command) => {
    if (!command) return;
    close();
    command.run?.();
  };

  useEffect(() => {
    if (activeId) document.getElementById(`${id}-${activeId}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, activeId]);

  return <>
    <button type="button" className="control command-trigger" onClick={open} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" aria-label="Commands" title="Commands (Ctrl/⌘ + K)">
      <Icon name="search" className="size-4" /><kbd className="command-key" aria-hidden="true">⌘ K</kbd>
    </button>
    <dialog ref={dialog} className="command-dialog" aria-labelledby={`${id}-title`} onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="command-content">
        <div className="command-heading"><h2 id={`${id}-title`}>Commands</h2><button type="button" className="icon-button" aria-label="Close commands" onClick={close}><Icon name="close" /></button></div>
        <label className="sr-only" htmlFor={`${id}-input`}>Find a command</label>
        <input ref={input} id={`${id}-input`} type="text" role="combobox" autoComplete="off" spellCheck={false}
          aria-autocomplete="list" aria-expanded="true" aria-controls={`${id}-results`} aria-activedescendant={active ? `${id}-${active.id}` : undefined}
          aria-describedby={`${id}-help`} value={query} placeholder="Find a command…"
          onChange={(event) => { setQuery(event.target.value); setSelectedIndex(0); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (matches.length) setSelectedIndex((activeIndex + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length);
            } else if (event.key === 'Enter') { event.preventDefault(); execute(active); }
          }} />
        <ul id={`${id}-results`} role="listbox" aria-label="Commands" className="command-results">
          {matches.map((command, index) => <li key={command.id} id={`${id}-${command.id}`} role="option" aria-selected={index === activeIndex}
            onMouseDown={(event) => event.preventDefault()} onClick={() => execute(command)}>
            <Icon name={command.icon} /><span><span className="command-label">{command.label}</span><span className="command-detail">{command.detail}</span></span>
            {index === activeIndex && <span className="command-enter" aria-hidden="true">↵</span>}
          </li>)}
        </ul>
        {matches.length === 0 && <p className="command-empty" role="status">No matching commands. Try a playlist name or theme.</p>}
        <p id={`${id}-help`} className="command-help keyboard-hint">↑ ↓ to choose · Enter to run · Esc to close<br />Ctrl / ⌘ + K opens commands · Ctrl / ⌘ + / focuses search<br />Shortcuts pause while typing or another dialog is open.</p>
      </div>
    </dialog>
  </>;
}
