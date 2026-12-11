import { coverageSeconds } from '../utils/coverageMath';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

function seekBy(session, snapshot, delta) {
  if (!snapshot?.canSeek) return null;
  const target = Math.min(snapshot.duration, Math.max(0, Number((snapshot.seconds + delta).toFixed(3))));
  return target !== snapshot.seconds && session.seekTo(target) ? target : null;
}

function CoverageStatus({ coverage, duration }) {
  const { ranges, status } = useSyncExternalStore(coverage.subscribe, coverage.snapshot);
  if (status === 'loading') return <p>Loading playback coverage on this browser…</p>;
  if (status === 'cleared') return <p>Playback coverage cleared. Reopen the video to start again.</p>;
  const label = Number.isFinite(duration) && duration > 0
    ? `${Math.floor(coverageSeconds(ranges, duration))}s` : 'Duration unavailable';
  return <p>Approximate unique playback · {status === 'ready' ? 'This browser' : 'Not saved'}: {label}</p>;
}

export default function PlaylistPlayerControls({ sessionRef, snapshot, coverage }) {
  const hint = useId();
  const timer = useRef(null);
  const [stepResult, setStepResult] = useState('');
  const [pending, setPending] = useState(false);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const run = (key) => {
    const session = sessionRef.current;
    const current = session?.readControls();
    if (!current) return false;
    if (key === ' ') return current.canToggle && (current.state === 1 ? session.pause() : session.play());
    if (timer.current !== null) return false;
    return seekBy(session, current, key === 'ArrowLeft' ? -5 : 5) !== null;
  };

  const step = (delta) => {
    if (timer.current !== null) return;
    const session = sessionRef.current;
    const current = session?.readControls();
    if (current?.state !== 2) return;
    const target = seekBy(session, current, delta);
    if (target === null) return;
    setPending(true);
    setStepResult('');
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setPending(false);
      const after = session.readControls();
      if (!after || sessionRef.current !== session) return;
      const reported = after.state === 2 ? after.seconds : null;
      const label = `Requested ${target.toFixed(1)}s.`;
      setStepResult(reported === null ? `${label} Position not confirmed.` :
        `${label} Player reports ${reported.toFixed(1)}s${Math.abs(reported - current.seconds) < 0.001 ? ' (unchanged)' : ''}.`);
    }, 350);
  };

  const keyDown = (event) => {
    const node = event.currentTarget;
    const doc = node.ownerDocument;
    if (event.target !== node || doc.activeElement !== node || event.defaultPrevented ||
        event.repeat || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        ![' ', 'ArrowLeft', 'ArrowRight'].includes(event.key) ||
        doc.querySelector('dialog[open], [aria-modal="true"]:not([data-state="closed"])')) return;
    if (run(event.key)) event.preventDefault();
  };

  return <div className="playlist-player-controls" role="group" aria-label="Playlist playback controls"
    aria-describedby={hint} tabIndex={0} onKeyDown={keyDown}>
    <p id={hint} className="keyboard-hint">With these controls focused: Space plays or pauses; ← and → seek 5 seconds.</p>
    <div className="playlist-player-buttons">
      <button type="button" className="control" disabled={!snapshot?.canToggle} onClick={() => run(' ')}>{snapshot?.state === 1 ? 'Pause' : 'Play'} video</button>
      <button type="button" className="control" disabled={!snapshot?.canSeek || pending} onClick={() => run('ArrowLeft')}>Back 5s</button>
      <button type="button" className="control" disabled={!snapshot?.canSeek || pending} onClick={() => run('ArrowRight')}>Forward 5s</button>
    </div>
    <div className="playlist-player-buttons">
      <span>Approximate step (paused)</span>
      <button type="button" className="control" aria-label="Approximate step backward" disabled={!snapshot?.canSeek || snapshot.state !== 2} aria-disabled={pending || undefined} onClick={() => step(-0.1)}>−0.1s</button>
      <button type="button" className="control" aria-label="Approximate step forward" disabled={!snapshot?.canSeek || snapshot.state !== 2} aria-disabled={pending || undefined} onClick={() => step(0.1)}>+0.1s</button>
    </div>
    <p className="playlist-player-step-status" role="status">{stepResult}</p>
    {coverage && snapshot && <CoverageStatus coverage={coverage} duration={snapshot.duration} />}
  </div>;
}
