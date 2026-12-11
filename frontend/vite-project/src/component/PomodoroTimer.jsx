import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from 'zustand';
import { createPomodoroStore, remainingTime } from '../store/createPomodoroStore.js';
import { pomodoroKey } from '../utils/pomodoroCoordination.js';
import lampImage from '../assets/tempo/hero-desk.jpg';
import dawnImage from '../assets/tempo/dawn-break.jpg';
import cinemaImage from '../assets/tempo/cinema.jpg';
import paperImage from '../assets/tempo/notes-still.jpg';
import mossImage from '../assets/tempo/keys.jpg';

const ambients = [
  { id: 'lamp', name: 'Lamp', image: lampImage },
  { id: 'dawn', name: 'Dawn', image: dawnImage },
  { id: 'cinema', name: 'Cinema', image: cinemaImage },
  { id: 'paper', name: 'Paper', image: paperImage },
  { id: 'moss', name: 'Moss', image: mossImage },
];
const labels = { focus: 'Focus', short: 'Short rest', long: 'Long rest' };
const formatClock = (ms) => { const seconds = Math.ceil(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; };
function browserStorage() { try { return window.localStorage; } catch { return undefined; } }

export default function PomodoroTimer({ userId, target }) {
  return userId ? <UserTimer key={String(userId)} userId={userId} target={target} /> : null;
}

function UserTimer({ userId, target }) {
  const audio = useRef(null);
  const notificationSignal = useRef(null);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [notificationProblem, setNotificationProblem] = useState(null);
  const [store] = useState(() => createPomodoroStore({
    userId, storage: browserStorage(), locks: window.navigator.locks,
    onComplete({ mode, sound, notifications, canonical }) {
      if (sound) playBell(audio.current);
      if (canonical && notifications && window.Notification?.permission === 'granted') {
        try { new window.Notification(mode === 'focus' ? 'Canto: focus complete' : 'Canto: rest complete', { silent: true }); }
        catch { setNotificationProblem('Browser alerts are unavailable. In-app completion still works.'); }
      }
    }
  }));
  const state = useStore(store);
  const [now, setNow] = useState(() => Date.now());
  const [showArtwork, setShowArtwork] = useState(false);
  const dialog = useRef(null);
  const headingId = useId();
  useEffect(() => {
    const lifetime = new AbortController();
    notificationSignal.current = lifetime.signal;
    const refresh = (silent = false) => {
      if (store.getState().status !== 'running') return;
      void store.getState().tick({ silent });
      if (store.getState().status === 'running') setNow(Date.now());
    };
    const wake = () => refresh();
    let interval;
    const schedule = () => {
      window.clearInterval(interval);
      interval = undefined;
      if (store.getState().status === 'running') interval = window.setInterval(wake, 1000);
    };
    schedule();
    refresh(true);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    const onStorage = (event) => {
      if (event.key === pomodoroKey(userId)) {
        store.getState().refreshFromStorage();
        refresh(true);
      }
    };
    window.addEventListener('storage', onStorage);
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.status !== previous.status || next.deadline !== previous.deadline) {
        schedule();
        if (next.status === 'running') setNow(Date.now());
      }
    });
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('storage', onStorage);
      unsubscribe();
      store.getState().cancelPending();
      lifetime.abort();
    };
  }, [store, userId]);
  useEffect(() => () => { audio.current?.close().catch(() => {}); audio.current = null; }, []);
  const remaining = remainingTime(state, now);
  const fraction = Math.min(1, remaining / (state.minutes[state.mode] * 60000));
  const circumference = 2 * Math.PI * 102;
  const resting = state.mode !== 'focus';
  const ambient = ambients.find((item) => item.id === (resting && state.ambient === 'lamp' ? 'dawn' : state.ambient));
  const locked = state.status === 'running' || state.status === 'paused';
  const nextMode = state.mode === 'focus' ? (state.sessions % 4 === 0 && state.sessions > 0 ? 'long' : 'short') : 'focus';
  const open = () => {
    dialog.current?.showModal();
    setShowArtwork(true);
  };
  const close = () => dialog.current?.close();
  const resumeAudio = () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audio.current ||= new AudioContext();
      audio.current.resume().catch(() => {});
    } catch { }
  };
  const alertsSupported = typeof window.Notification?.requestPermission === 'function';
  const alertLabel = notificationProblem ?? (!alertsSupported || !state.coordinated
    ? 'Browser alerts are unavailable. In-app completion still works.'
    : window.Notification.permission === 'denied' ? 'Browser permission denied.'
      : state.notifications && window.Notification.permission === 'granted' ? 'Browser alerts enabled.' : 'Browser alerts off.');
  const toggleAlerts = async () => {
    setNotificationProblem(null);
    if (state.notifications) { await state.setNotifications(false); return; }
    const signal = notificationSignal.current;
    setPermissionBusy(true);
    try {
      const permission = window.Notification.permission === 'granted' ? 'granted' : await window.Notification.requestPermission();
      if (signal?.aborted) return;
      if (permission === 'granted' && store.getState().coordinated) await store.getState().setNotifications(true);
      else if (permission === 'denied') setNotificationProblem('Browser permission denied.');
      else if (permission !== 'granted') setNotificationProblem('Browser alerts remain off.');
    } catch {
      if (!signal?.aborted) setNotificationProblem('Browser alerts are unavailable. In-app completion still works.');
    } finally {
      if (!signal?.aborted) setPermissionBusy(false);
    }
  };

  useEffect(() => {
    if (target === null && dialog.current?.open) dialog.current.close();
  }, [target]);

  const trigger = <button type="button" className={`tempo-chip${resting ? ' tempo-chip-rest' : ''}`} onClick={open} aria-haspopup="dialog" aria-label={`Open Pomodoro timer, ${labels[state.mode]}, ${formatClock(remaining)}${state.status === 'paused' ? ', paused' : ''}`}>
      <span className={`tempo-indicator${state.status === 'running' ? ' is-running' : ''}`} aria-hidden="true" />
      <span className="tempo-chip-clock num">{formatClock(remaining)}</span>
      <span className="tempo-chip-label">{state.status === 'paused' ? 'Paused' : state.status === 'complete' ? 'Done' : resting ? 'Rest' : 'Tempo'}</span>
    </button>;

  return <>
    {target === undefined ? trigger : target ? createPortal(trigger, target) : null}
    <dialog ref={dialog} className="tempo-dialog" aria-labelledby={headingId} onClose={(event) => setShowArtwork(event.currentTarget.open)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="tempo-room">
        {showArtwork && <img className="tempo-background" src={ambient.image} alt="" />}
        <div className="tempo-content">
          <div className="tempo-clock-panel">
            <div className="tempo-ring">
              <svg viewBox="0 0 230 230" aria-hidden="true"><circle className="tempo-track" cx="115" cy="115" r="102" fill="none" strokeWidth="8" /><circle cx="115" cy="115" r="102" fill="none" stroke={resting ? 'var(--success)' : 'var(--accent)'} strokeWidth="8" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - fraction)} /></svg>
              <div className="tempo-clock-face"><p className="tempo-time num" role="timer" aria-label={`${labels[state.mode]} time remaining`} aria-live="off">{formatClock(remaining)}</p>{(state.status === 'paused' || state.status === 'complete') && <p className="tempo-state">{state.status === 'paused' ? 'Paused' : 'Session complete'}</p>}</div>
            </div>
            <div className="tempo-actions">
              <button type="button" className="tempo-primary" disabled={state.pending} onClick={() => { if (state.sound) resumeAudio(); if (state.status === 'running') state.pause(); else state.start(); }}>{state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : state.status === 'complete' ? 'Start again' : resting ? 'Begin rest' : 'Begin focus'}</button>
              <button type="button" disabled={state.pending} onClick={state.reset}>Reset</button>
            </div>
            <div className="tempo-modes" aria-label="Timer mode">{Object.entries(labels).map(([mode, label]) => <button type="button" key={mode} disabled={state.pending} aria-pressed={state.mode === mode} onClick={() => state.selectMode(mode)}>{label}</button>)}</div>
            <p className="tempo-mode-hint">Changing modes starts a fresh timer.</p>
          </div>
          <div className="tempo-settings">
            <div className="tempo-heading-row"><h2 id={headingId}>Pomodoro timer</h2><button type="button" className="tempo-close" onClick={close} aria-label="Close Pomodoro timer">Close</button></div>
            <p className="tempo-description">{state.sessions} focus {state.sessions === 1 ? 'session' : 'sessions'} kept. {state.status === 'complete' && state.mode === 'focus' && state.sessions > 0 && state.sessions % 4 === 0 ? 'A long rest is ready.' : `Long rest after ${4 - (state.sessions % 4)} more.`}</p>
            <p className="tempo-notice" role="status">{state.notice}{state.storageBlocked && <span> Timer changes are limited to this tab and won’t survive a reload.</span>}{state.pending && <span> Applying timer change…</span>}</p>
            {!state.coordinated && !state.storageBlocked && <p className="tempo-setting-hint">Multi-tab sync is best effort in this browser.</p>}
            {state.status === 'complete' && <button type="button" className="tempo-next" disabled={state.pending} onClick={() => state.selectMode(nextMode)}>Prepare {labels[nextMode].toLowerCase()}</button>}
            <fieldset disabled={locked || state.pending} className="tempo-duration-settings"><legend>Session durations</legend>
              <div className="tempo-presets">{[[25, 5, 15], [50, 10, 20], [15, 3, 10]].map(([focus, short, long]) => <button type="button" key={focus} onClick={() => state.setMinutes({ focus, short, long })}>{focus} / {short}</button>)}</div>
              <div className="tempo-minutes">{Object.entries(labels).map(([mode, label]) => <label key={mode}><span>{label}</span><input type="number" min="1" max="90" step="1" value={state.minutes[mode]} aria-label={`${label} minutes`} onChange={(event) => state.setMinutes({ [mode]: Number(event.target.value) })} /></label>)}</div>
            </fieldset>
            <p className="tempo-setting-hint">{locked ? 'Reset to change durations.' : 'Durations in minutes, from 1 to 90.'}</p>
            <div className="tempo-ambients" role="group" aria-label="Timer artwork">{ambients.map((item) => <button type="button" key={item.id} disabled={state.pending} aria-label={`${item.name} atmosphere`} aria-pressed={item.id === state.ambient} onClick={() => state.setAmbient(item.id)} title={item.name}>{showArtwork && <img src={item.image} alt="" />}</button>)}</div>
            <label className="tempo-sound"><input type="checkbox" checked={state.sound} disabled={state.pending} onChange={(event) => { if (event.target.checked) resumeAudio(); void state.setSound(event.target.checked); }} /> Play a bell at the end of a session</label>
            <div className="tempo-modes"><button type="button" aria-pressed={state.notifications} disabled={state.pending || permissionBusy || (!state.notifications && (!alertsSupported || !state.coordinated))} onClick={toggleAlerts}>Browser alerts</button></div>
            <p className="tempo-setting-hint" role="status">{alertLabel}</p>
            <p className="tempo-setting-hint">The timer keeps running when this dialog closes.</p>
          </div>
        </div>
      </div>
    </dialog>
  </>;
}


function playBell(context) {
  if (context?.state !== 'running') return;
  try {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 1.1);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + 1.2);
  } catch { }
}
