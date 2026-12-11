import { useEffect, useRef, useState } from 'react';
import AXIOS_INSTANCE from '../api/axiosInstance';
import { clerkTransport } from '../auth/clerkTransport';
import { Button } from './ui/Button';

const blank = { title: '', start: '', end: '' };
const RETRY_MS = 24 * 60 * 60 * 1000;
const isClip = value => typeof value?.id === 'string' && typeof value.title === 'string' &&
  Number.isSafeInteger(value.startMs) && Number.isSafeInteger(value.endMs) && value.startMs >= 0 && value.endMs > value.startMs &&
  Number.isSafeInteger(value.revision) && value.revision > 0;
const timecode = value => {
  const minutes = Math.floor(value / 60000), whole = Math.floor(value / 1000) % 60;
  const fraction = String(value % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${minutes}:${String(whole).padStart(2, '0')}${fraction ? `.${fraction}` : ''}`;
};
const milliseconds = value => {
  const input = value.trim();
  const match = /^(\d+):([0-5]\d(?:\.\d{1,3})?)$/.exec(input);
  if (match) return Math.round((Number(match[1]) * 60 + Number(match[2])) * 1000);
  return /^\d+(?:\.\d{1,3})?$/.test(input) ? Math.round(Number(input) * 1000) : NaN;
};

export default function VideoClipControls({ scope, duration, sessionRef, ready, segment, onPlayClip, inDesk = false }) {
  const [opened, setOpened] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [clips, setClips] = useState(null);
  const [entryId, setEntryId] = useState(null);
  const [draft, setDraft] = useState(blank);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(null);
  const [notice, setNotice] = useState('');
  const [requestSessionEpoch] = useState(() => clerkTransport.sessionEpoch());
  const lifetime = useRef(null), running = useRef(false), keepClip = useRef(null);
  const id = encodeURIComponent(scope.videoId);
  const endpoint = scope.playlistId === '@standalone' ? `/api/clips/standalone/${id}`
    : `/api/clips/playlist/${encodeURIComponent(scope.playlistId)}/video/${id}`;

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (deleting) keepClip.current?.focus();
  }, [deleting]);

  const run = async (request, apply, write) => {
    const signal = lifetime.current?.signal;
    if (running.current || !signal || signal.aborted) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      const response = await AXIOS_INSTANCE({ timeout: 15000, ...request, signal, requestSessionEpoch });
      if (!signal.aborted) {
        if (response.data?.success !== true) throw new Error('Unexpected clip response');
        apply(response.data.data, response.data.entryId);
        if (write) setUncertain(null);
        return true;
      }
    } catch (error) {
      if (signal.aborted) return;
      const status = error?.response?.status;
      if (write && (!status || status >= 500 || status === 408)) {
        setUncertain(request);
        setNotice('The clip change may have reached the server. Retry the same change before editing.');
      } else {
        if (write) setUncertain(null);
        if (error?.response?.data?.code === 'CLIP_ENTRY_CHANGED') {
          setEntryId(null);
          setClips(null);
          setDraft(blank);
          setNotice('This video was removed and re-added. Reload clips before creating a new clip.');
          return;
        }
        setNotice(status === 409 ? 'This clip changed in another session. Your inputs are still here. Reload and reopen the clip to edit the latest revision.'
          : error?.response?.data?.message || 'Could not load or save clips. Try again.');
      }
    } finally {
      running.current = false;
      if (!signal.aborted) setBusy(false);
    }
  };
  const reload = () => run({ method: 'GET', url: endpoint }, (rows, loadedEntryId) => {
    if (typeof loadedEntryId !== 'string' || !loadedEntryId || !Array.isArray(rows) || !rows.every(isClip)) throw new Error('Unexpected clip list');
    setEntryId(loadedEntryId);
    setClips(rows);
  });
  const applyWrite = request => data => {
    if (request.method === 'DELETE' ? typeof data?.id !== 'string' : !isClip(data)) throw new Error('Unexpected clip response');
    setClips(rows => {
      const other = (rows ?? []).filter(row => row.id !== data.id);
      const next = request.method === 'DELETE' ? other : [...other, data];
      return next.sort((a,b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
    });
    if (segment?.id === data.id) sessionRef.current?.stopSegment();
    setDraft(blank);
    setFormOpen(false);
    setDeleting(null);
  };
  const send = async input => {
    const request = { ...input, startedAt: input.startedAt ?? Date.now() };
    if (Date.now() - request.startedAt >= RETRY_MS) {
      setUncertain(null);
      setDraft(blank);
      setDeleting(null);
      setClips(null);
      setNotice('This retry expired. Reload and check whether the previous change was saved.');
      return;
    }
    if (!uncertain) return run(request, applyWrite(request), true);
    const resolved = await run(request, (data) => {
      if (request.method === 'DELETE' ? typeof data?.id !== 'string' : !isClip(data)) throw new Error('Unexpected clip response');
      if (segment?.id === data.id) sessionRef.current?.stopSegment();
      setDraft(blank);
      setDeleting(null);
      setClips(null);
    }, true);
    if (resolved) await reload();
    return resolved;
  };
  const save = event => {
    event.preventDefault();
    if (uncertain || busy || deleting || !entryId) return;
    const startMs = milliseconds(draft.start), endMs = milliseconds(draft.end);
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs ||
        !duration || endMs > duration * 1000) {
      setNotice('Enter a start and end within the known video duration, using mm:ss with optional milliseconds.');
      return;
    }
    const data = { title: draft.title.trim(), startMs, endMs, operationId: crypto.randomUUID() };
    if (draft.id) data.expectedRevision = draft.revision;
    else data.expectedEntryId = entryId;
    void send({ method: draft.id ? 'PATCH' : 'POST', url: draft.id ? `${endpoint}/${encodeURIComponent(draft.id)}` : endpoint, data });
  };
  const start = (clip, loop) => {
    setNotice('');
    if (!sessionRef.current?.playSegment(clip, loop)) setNotice('This clip could not play. Check that the player is ready and the range fits the video.');
    else onPlayClip?.();
  };
  const capture = field => {
    const position = sessionRef.current?.readPosition();
    if (!Number.isFinite(position?.seconds) || !position.duration) { setNotice('Start the player before using the current time.'); return; }
    setDraft(current => ({ ...current, [field]: timecode(Math.floor(position.seconds * 1000)) }));
  };

  return <section className="video-clips" aria-label="Video clips">
    <div className="video-clips-actions">
      <Button aria-expanded={opened} onClick={() => { setOpened(!opened); if (!opened && !clips) void reload(); }}>{opened ? 'Collapse clip list' : 'Saved clips'}</Button>
      {segment?.active && <Button onClick={() => sessionRef.current?.stopSegment()}>Stop clip mode</Button>}
    </div>
    {segment?.message && <p role="status">{segment.message}</p>}
    {opened && <>
      {!ready && <p>Open the video player before playing or capturing a clip.</p>}
      <div className="video-clips-actions">
        <Button onClick={() => void reload()} disabled={busy || Boolean(uncertain)}>Reload clips</Button>
        {uncertain && <Button onClick={() => void send(uncertain)} disabled={busy}>Retry same change</Button>}
      </div>
      {busy && <p role="status">Working on clips…</p>}
      {notice && <p role="alert">{notice}</p>}
      {!duration && <p>Clip edits need a known video duration.</p>}
      {clips?.length === 0 && <p>No clips saved for this video.</p>}
      {clips?.length > 0 && <ul className="video-clips-list">{clips.map(clip => {
        const playable = Boolean(duration && clip.endMs <= duration * 1000);
        return <li key={clip.id}>
          <strong>{clip.title || 'Untitled clip'}</strong>
          <p className="num">{timecode(clip.startMs)}–{timecode(clip.endMs)}</p>
          {!playable && <p>This range no longer fits the video. Edit it to play it.</p>}
          <div className="video-clips-actions">
            <Button onClick={() => start(clip, false)} disabled={busy || !ready || !playable}>Play clip</Button>
            <Button onClick={() => start(clip, true)} disabled={busy || !ready || !playable}>Loop clip</Button>
            <Button disabled={busy || Boolean(uncertain) || Boolean(deleting)} onClick={() => { setDraft({ ...clip, start: timecode(clip.startMs), end: timecode(clip.endMs) }); setFormOpen(true); }}>Edit clip</Button>
            <Button disabled={busy || Boolean(uncertain) || Boolean(deleting)} variant="danger" onClick={() => setDeleting(clip)}>Delete clip</Button>
          </div>
        </li>;
      })}</ul>}
      {deleting && <div role="group" aria-label="Confirm clip deletion">
        <p>Delete this saved clip?</p>
        <div className="video-clips-actions">
          <Button ref={keepClip} onClick={() => setDeleting(null)} disabled={busy || Boolean(uncertain)}>Keep clip</Button>
          <Button disabled={busy || Boolean(uncertain)} variant="danger" onClick={() => void send({
            method: 'DELETE', url: `${endpoint}/${encodeURIComponent(deleting.id)}`,
            data: { expectedRevision: deleting.revision, operationId: crypto.randomUUID() },
          })}>Yes, delete clip</Button>
        </div>
      </div>}
      {inDesk && clips && <Button aria-expanded={formOpen} disabled={busy || Boolean(uncertain) || Boolean(deleting)} onClick={() => { setDraft(blank); setFormOpen(!formOpen); }}>{formOpen ? "Close clip form" : "New clip"}</Button>}
      {clips && (!inDesk || formOpen) && <form aria-label={draft.id ? 'Edit saved clip' : 'Create saved clip'} className="video-clips-form" onSubmit={save}>
        <label>Clip title<input value={draft.title} maxLength={120} disabled={busy || Boolean(uncertain)} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
        {['start', 'end'].map(field => <div key={field}>
          <label>{field === 'start' ? 'Start (mm:ss)' : 'End (mm:ss)'}<input placeholder="0:00" required
            value={draft[field]} disabled={busy || Boolean(uncertain)} onChange={event => setDraft({ ...draft, [field]: event.target.value })} /></label>
          <Button onClick={() => capture(field)} disabled={busy || !ready || Boolean(uncertain)}>Use current time for {field}</Button>
        </div>)}
        <div className="video-clips-actions">
          <Button type="submit" disabled={busy || Boolean(deleting) || Boolean(uncertain) || !duration}>{draft.id ? 'Save clip changes' : 'Save clip'}</Button>
          {draft.id && !inDesk && <Button onClick={() => { setDraft(blank); setFormOpen(false); }} disabled={busy || Boolean(uncertain)}>Cancel edit</Button>}
        </div>
      </form>}
    </>}
  </section>;
}
