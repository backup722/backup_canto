import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import Icon from "../component/Icon";
import { clerkTransport } from "../auth/clerkTransport";
import { useAuth } from "../store/useAuth";
import { usePlaylistStore } from "../store/usePlaylist";
import { importYoutube } from "../api/importYoutube";
import { MAX_IMPORT_DRAFT, MAX_IMPORT_LINKS, classifyImportLink, stageImport } from "../utils/youtubeImport";
import "./ImportPage.css";

const queueTokens = value => value.match(/[^\s,]+/gu) ?? [];
const reduceMotion = "(prefers-reduced-motion: reduce)";
const named = { video: "Video", playlist: "Playlist" };
const count = (value, word) => `${value} ${word}${value === 1 ? "" : "s"}`;

const ImportRow = memo(function ImportRow({ raw, kind, id, choiceId, duplicate, result, running, choose, leaving, delay, discard }) {
  const type = kind ? named[kind] : "Unsupported link";
  const message = duplicate ? "Already staged" : result?.message ?? "Queued";
  const caution = !kind || result?.warning || (result && !["done", "active"].includes(result.state));
  return <li className="import-slot" data-leaving={leaving || undefined} data-arrival={!leaving && delay !== undefined || undefined}
    style={delay === undefined ? undefined : { "--queue-delay": `${delay}ms` }} aria-hidden={leaving || undefined} inert={leaving || undefined}
    onTransitionEnd={event => { if (leaving && event.target === event.currentTarget && event.propertyName === "grid-template-rows") discard(raw); }}>
    <div className="import-slot-body"><div className="import-row">
    <div className="import-row-copy">
      <strong className={kind ? undefined : "import-invalid"}>{type}</strong>
      <span className={kind ? "import-id import-selected-id" : "import-id"} title={id}>{id ?? raw}</span>
      {kind && <span className="import-row-status">
        <span key={message} className={caution ? "import-status-message import-problem" : "import-status-message import-detail"}>
          {result?.playlistSaved && result.state !== "done" ? "Playlist saved. " : ""}{message}
        </span>
      </span>}
    </div>
    <div className="import-row-actions">
      {choiceId && <select aria-label={`Import target for ${choiceId}`} className="import-choice" data-choice={kind}
        value={kind} disabled={running} onChange={event => choose(raw, event.target.value)}>
        <option value="video">Just this video</option>
        <option value="playlist">Full playlist</option>
      </select>}
      <button type="button" className="import-remove" aria-label={`Remove ${kind ? `${type.toLowerCase()} ${id}` : raw}`}
        disabled={running} data-remove-import={raw}><Icon name="close" className="size-5" /></button>
    </div>
  </div></div></li>;
});

function ImportWorkspace({ owner }) {
  const [text, setText] = useState("");
  const [overrides, setOverrides] = useState({});
  const [attempts, setResults] = useState({});
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [quota, setQuota] = useState(false);
  const [arrivals, setArrivals] = useState({});
  const [exits, setExits] = useState([]);
  const textarea = useRef(null);
  const fieldMotion = useRef(null);
  const active = useRef(null);
  const pasted = useRef(0);
  const exitTimers = useRef(new Map());
  const refresh = usePlaylistStore(state => state.fetchPlaylists);
  const savedVideos = useOutletContext();
  const tooLong = text.length > MAX_IMPORT_DRAFT;
  const stage = useMemo(() => stageImport(tooLong ? "" : text, overrides), [text, overrides, tooLong]);
  const videoStates = usePlaylistStore(state => state.videoStates);
  const begin = usePlaylistStore(state => state.beginPlaylistImport);
  const beginPlaylistImport = import.meta.env?.VITE_PLAYLIST_SYNC_RECEIPTS_ENABLED === "true" ? begin : undefined;
  const results = { ...attempts };
  for (const entry of stage.entries) {
    const result = attempts[entry.key];
    const job = videoStates[entry.selected?.id];
    if (!result?.playlistJob || result.state !== "pending" || !job?.importing) continue;
    if (job.status === "success") {
      results[entry.key] = { state: "done", playlistSaved: true, message: "Imported" };
    } else if (job.status === "error") {
      results[entry.key] = { state: "failed", playlistSaved: true, retry: true, message: job.message };
    } else if (job.status === "retrying" && job.retryAt) {
      results[entry.key] = { ...result, message: `Importing… Will retry after ${new Date(job.retryAt).toLocaleString()}.` };
    }
  }
  const visible = stage.entries.map(entry => ({ entry, leaving: false }));
  for (const exit of exits) {
    if (!visible.some(row => row.entry.raw === exit.entry.raw)) visible.splice(exit.index, 0, exit);
  }
  const eligible = stage.entries.filter(entry => entry.selected && !entry.duplicate);
  const ready = eligible.filter(entry => !results[entry.key]);
  const retryable = eligible.filter(entry => results[entry.key]?.retry);
  const pending = retryable.find(entry => results[entry.key].receipt);
  const imported = eligible.filter(entry => results[entry.key]?.state === "done").length;
  const importingCount = eligible.filter(entry => results[entry.key]?.state === "pending").length;
  const attention = eligible.filter(entry => results[entry.key] && !["active", "pending", "done"].includes(results[entry.key].state)).length;
  const playlistCount = ready.filter(entry => entry.selected.kind === "playlist").length;
  const videoCount = ready.length - playlistCount;

  useLayoutEffect(() => {
    const input = textarea.current;
    const before = input.getBoundingClientRect().height;
    fieldMotion.current?.cancel();
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
    const after = input.getBoundingClientRect().height;
    if (exits.length && after < before && !window.matchMedia(reduceMotion).matches) {
      fieldMotion.current = input.animate([{ height: `${before}px` }, { height: `${after}px` }],
        { duration: 190, easing: "cubic-bezier(.23, 1, .32, 1)" });
    }
  }, [text, exits.length]);

  useEffect(() => {
    const timers = exitTimers.current;
    const media = window.matchMedia(reduceMotion);
    const stopFieldMotion = () => fieldMotion.current?.cancel();
    media.addEventListener("change", stopFieldMotion);
    return () => {
      media.removeEventListener("change", stopFieldMotion);
      stopFieldMotion();
      active.current?.controller.abort();
      for (const timeout of timers.values()) clearTimeout(timeout);
      timers.clear();
    };
  }, []);

  const discard = useCallback(raw => {
    clearTimeout(exitTimers.current.get(raw));
    exitTimers.current.delete(raw);
    setExits(previous => previous.filter(exit => exit.entry.raw !== raw));
  }, []);
  const choose = useCallback((raw, type) => setOverrides(previous => ({ ...previous, [raw]: type })), []);
  const edit = useCallback((value, pastedCount, collapse = false) => {
    const previousKeys = new Set(stage.entries.map(entry => entry.raw));
    const next = stageImport(value.length > MAX_IMPORT_DRAFT ? "" : value, overrides).entries;
    const nextKeys = new Set(next.map(entry => entry.raw));
    const entering = next.filter(entry => !previousKeys.has(entry.raw));
    const oldTokens = new Set(queueTokens(text));
    const isLargePaste = (pastedCount ?? queueTokens(value).filter(token => !oldTokens.has(token)).length) > 6;
    setArrivals(Object.fromEntries(entering.filter(entry => entry.selected).map((entry, i) => [entry.raw, isLargePaste ? 0 : Math.min(120, i * 20)])));

    if ((collapse || !entering.length) && !window.matchMedia(reduceMotion).matches) {
      const leaving = stage.entries.flatMap((entry, index) => nextKeys.has(entry.raw) ? [] : [{ entry, index, leaving: true }]);
      if (leaving.length) {
        setExits(previous => [...previous.filter(exit => !leaving.some(row => row.entry.raw === exit.entry.raw)), ...leaving]);
        for (const { entry } of leaving) {
          clearTimeout(exitTimers.current.get(entry.raw));
          exitTimers.current.set(entry.raw, setTimeout(() => discard(entry.raw), 220));
        }
      }
    }
    if (!value.trim()) {
      setResults({});
      setOverrides({});
      setQuota(false);
    }
    setText(value);
  }, [stage, text, overrides, discard]);
  const remove = useCallback(raw => {
    const field = textarea.current;
    edit(queueTokens(field.value).filter(token => token !== raw).join("\n"), undefined, true);
    field.focus();
  }, [edit]);

  function clearInvalid() {
    const field = textarea.current;
    edit(queueTokens(field.value).filter(raw => classifyImportLink(raw).length > 0).join("\n"), undefined, true);
    field.focus();
  }

  async function execute(items) {
    if (active.current || !owner || !items.length || tooLong || stage.overflow || quota) return;
    const run = { controller: new AbortController(), stop: false };
    active.current = run;
    const { signal } = run.controller;
    const epoch = clerkTransport.sessionEpoch();
    let refreshNeeded = false;
    setRunning(true);
    setStopping(false);
    try {
      for (const entry of items) {
        if (run.stop || signal.aborted) break;
        const previous = results[entry.key];
        const result = await importYoutube(entry.selected, previous, {
          owner, signal, epoch, beginPlaylistImport,
          onPhase: message => setResults(current => ({ ...current, [entry.key]: { ...previous, state: "active", message } })),
        });
        if (signal.aborted) break;
        refreshNeeded ||= Boolean(result.playlistSaved && !result.playlistJob);
        if (entry.selected.kind === "video" && result.state === "done") savedVideos?.refresh();
        setResults(current => ({ ...current, [entry.key]: result }));
        if (result.state === "quota") { setQuota(true); break; }
        if (result.state === "pending" || result.receipt || result.pause) break;
      }
    } catch (error) {
      if (!signal.aborted && error?.code !== "ERR_CANCELED") throw error;
    } finally {
      active.current = null;
      if (!signal.aborted) {
        setRunning(false);
        setStopping(false);
        if (refreshNeeded && epoch === clerkTransport.sessionEpoch()) void refresh();
      }
    }
  }

  function stop() {
    if (!active.current) return;
    active.current.stop = true;
    setStopping(true);
  }

  function tryAfterReset() {
    setResults(previous => Object.fromEntries(Object.entries(previous).map(([key, value]) => [key,
      value.state === "quota" ? { ...value, state: "failed", retry: true } : value])));
    setQuota(false);
  }

  const limits = tooLong || stage.overflow;
  const hasProgress = running || imported + importingCount + attention > 0;
  const summary = hasProgress ? `${imported} of ${eligible.length} imported${importingCount ? ` · ${importingCount} importing` : ""}${attention ? ` · ${attention} need attention` : ""}`
    : [playlistCount && count(playlistCount, "playlist"), videoCount && count(videoCount, "video")].filter(Boolean).join(", ") + (ready.length ? " ready" : "");

  return <div className="import-page studio-home">
    <header className="import-heading">
      <h1>Import from YouTube</h1>
      <p>Paste video or playlist links. Review the queue before importing.</p>
    </header>
    <form className="import-form" onSubmit={event => { event.preventDefault(); void execute(ready); }}>
      <label htmlFor="youtube-import-input" className="sr-only">YouTube links</label>
      <textarea id="youtube-import-input" ref={textarea} value={text}
        onPaste={event => { pasted.current = queueTokens(event.clipboardData.getData("text/plain")).length; }}
        onChange={event => {
          const pasteCount = event.nativeEvent.inputType === "insertFromPaste" ? pasted.current : undefined;
          pasted.current = 0;
          edit(event.target.value, pasteCount);
        }}
        placeholder="https://www.youtube.com/…" rows={2} disabled={running} spellCheck={false} autoCapitalize="off"
        aria-invalid={limits || undefined} aria-describedby={limits ? "import-limit" : undefined} />
      {limits && <p id="import-limit" role="alert" className="import-problem">Keep each batch to {MAX_IMPORT_LINKS} links. Shorten this paste before importing.</p>}

      {visible.length > 0 && <section className="import-stage" aria-labelledby="import-stage-title">
        <div className="import-stage-heading">
          <h2 id="import-stage-title">Staging queue</h2>
          <div className="import-stage-tools">
            {stage.duplicates > 0 && <p className="import-detail">{count(stage.duplicates, "duplicate")} ignored</p>}
            {stage.entries.some(entry => !entry.selected) && <button type="button" className="control import-secondary" disabled={running}
              onClick={clearInvalid}>Clear invalid</button>}
          </div>
        </div>
        <ul className="import-list" onClick={event => {
          const button = event.target.closest("button[data-remove-import]");
          if (button && !button.disabled) remove(button.dataset.removeImport);
        }}>
          {visible.map(({ entry, leaving }) => <ImportRow key={entry.raw} raw={entry.raw}
            kind={entry.selected?.kind} id={entry.selected?.id} choiceId={entry.options.length === 2 ? entry.options[0].id : undefined}
            duplicate={entry.duplicate} result={results[entry.key]} running={running}
            choose={choose} leaving={leaving} delay={arrivals[entry.raw]} discard={discard} />)}
        </ul>
      </section>}

      {hasProgress && eligible.length > 0 && <div className="import-progress" role="progressbar" aria-label="Import progress"
        aria-valuemin={0} aria-valuemax={eligible.length} aria-valuenow={imported} aria-valuetext={summary}>
        <span aria-hidden="true" style={{ transform: `scaleX(${imported / eligible.length})` }} />
      </div>}
      {quota && <p role="alert" className="import-problem">YouTube quota exhausted. Remaining links were not sent.</p>}
      <div className="import-footer">
        <p role="status">{summary}</p>
        <div className="import-controls">
          {running ? <button type="button" className="control import-secondary" onClick={stop} disabled={stopping}>
            {stopping ? "Stopping after current item…" : "Cancel remaining"}
          </button> : <>
            {quota ? <button type="button" className="control import-secondary" onClick={tryAfterReset}>Enable manual retry</button>
              : retryable.length > 0 && <button type="button" className="control import-secondary" disabled={limits}
                onClick={() => void execute(pending ? [pending] : retryable)}>{pending ? "Check import status" : "Retry failed items"}</button>}
            <button type="submit" className="control import-submit" disabled={quota || limits || ready.length === 0 || Boolean(pending)}>
              {ready.length ? `Import ${count(ready.length, "link")}` : "Import links"}
            </button>
          </>}
        </div>
      </div>
    </form>
  </div>;
}

export default function ImportPage() {
  const { user } = useAuth();
  const owner = user?.id || user?._id;
  return <ImportWorkspace key={owner} owner={owner} />;
}
