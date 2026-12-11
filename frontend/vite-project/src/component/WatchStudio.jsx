import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";
import "./WatchStudio.css";

const views = { watch: "Watch", notes: "Notes", revise: "Revise" };

function Tabs({ items, value, onChange, ids, variant }) {
  const choices = useRef([]);
  return <div role="tablist" aria-label={variant === "mobile" ? "Studio views" : "Study desk"}
    className={`watch-tabs watch-tabs-${variant}`}>
    {items.map((item, i) => <button key={item} ref={node => { choices.current[i] = node; }}
      id={`${ids}-${variant}-${item}`} aria-controls={`${ids}-${item}`}
      type="button" role="tab" tabIndex={value === item ? 0 : -1} aria-selected={value === item}
      onClick={() => onChange(item)} onKeyDown={event => {
        const key = event.key;
        let next;
        if (key === "Home") next = 0;
        else if (key === "End") next = items.length - 1;
        else if (key === "ArrowLeft") next = (i - 1 + items.length) % items.length;
        else if (key === "ArrowRight") next = (i + 1) % items.length;
        else return;
        event.preventDefault();
        onChange(items[next]);
        choices.current[next]?.focus();
      }}>{views[item]}</button>)}
  </div>;
}

function time(seconds) {
  if (!(seconds > 0)) return null;
  const n = Math.floor(seconds);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

export default function WatchStudio({ title, source, items, current, exitTo, player, notes }) {
  const ids = useId();
  const sheet = useRef(null);
  const button = useRef(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState("watch");
  const [desk, setDesk] = useState("notes");
  const [reviewTarget, setReviewTarget] = useState(null);
  const open = () => { if (!sheet.current?.open) { sheet.current?.showModal(); setSheetOpen(true); } };
  const changeView = next => { setView(next); if (next !== "watch") setDesk(next); };
  const showNotes = useCallback(() => { setView("notes"); setDesk("notes"); }, []);
  const showWatch = useCallback(() => setView("watch"), []);
  const playerPane = useMemo(() => player({ reviewTarget, showNotes, showWatch }), [player, reviewTarget, showNotes, showWatch]);
  const notesPane = useMemo(() => notes(showNotes), [notes, showNotes]);

  useEffect(() => {
    const listener = e => {
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing ||
        e.defaultPrevented || e.target?.closest?.('input,select,textarea,[contenteditable],dialog[open]') ||
        document.querySelector("dialog:modal,[role=alertdialog]")) return;
      e.preventDefault();
      button.current?.click();
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const completed = items.filter(item => item.completed).length;
  return <section className="watch-studio" aria-label="Watch Studio" data-pane={view} data-desk={desk}>
    <div className="watch-rail chrome-dimmable">
      <button ref={button} aria-label="Browse lessons" aria-haspopup="dialog" aria-expanded={sheetOpen} aria-controls={`${ids}-lessons`}
        aria-keyshortcuts="[" type="button" onClick={open} title="Browse lessons ([)">
        <Icon name="playlist_play" /><span aria-hidden="true">Queue</span>
      </button>
      <Link aria-label={`Back to ${source}`} title={`Back to ${source}`} to={exitTo}><Icon name="arrow_back" className="size-5" /><span aria-hidden="true">Back</span></Link>
    </div>
    <Tabs items={["watch","notes","revise"]} value={view} onChange={changeView} ids={ids} variant="mobile" />
    <div className="watch-theater" id={`${ids}-watch`} role="tabpanel" aria-label="Watch" tabIndex={0}>
      <div className="watch-context"><span>{source}</span><span>{title}</span><Link className="watch-exit" to={exitTo}>Exit Studio</Link></div>
      {playerPane}
    </div>
    <aside className="watch-desk" aria-label="Study desk">
      <Tabs items={["notes","revise"]} value={desk} onChange={changeView} ids={ids} variant="desktop" />
      <div className="watch-notes" id={`${ids}-notes`} role="tabpanel" aria-label="Notes" tabIndex={0}>
        {notesPane}
      </div>
      <div className="watch-review" id={`${ids}-revise`} role="tabpanel" aria-label="Revise" tabIndex={0}>
        <h2>Review clips</h2>
        <p>Revisit the moments you saved in this video.</p>
        <div ref={setReviewTarget} />
      </div>
    </aside>
    <dialog id={`${ids}-lessons`} ref={sheet} aria-labelledby={`${ids}-lesson-title`} className="watch-lesson-sheet"
      onClose={() => { setSheetOpen(false); button.current?.focus({ preventScroll:true }); }}
      onClick={e => { if (e.target === e.currentTarget) sheet.current?.close(); }}>
      <div className="watch-lesson-content">
        <header>
          <div><p>{source}</p><h2 id={`${ids}-lesson-title`}>{title}</h2></div>
          <button type="button" aria-label="Close lesson list" onClick={() => sheet.current?.close()}><Icon name="close" /></button>
        </header>
        <p className="watch-lesson-summary"><span className="num">{completed} / {items.length}</span> complete</p>
        <ol>
          {items.map((item,i) => <li key={item.id}>
            <Link to={item.path} aria-current={item.id === current ? "page" : undefined}
              onClick={() => { sheet.current?.close(); showWatch(); }}>
              <span className="num watch-lesson-number">{String(i+1).padStart(2,"0")}</span>
              <span className="watch-lesson-name">{item.title}</span>
              {item.completed && <Icon name="check" className="watch-lesson-done size-4" />}
              <span className="num watch-lesson-time">{time(item.duration)}</span>
            </Link>
          </li>)}
        </ol>
      </div>
    </dialog>
  </section>;
}
