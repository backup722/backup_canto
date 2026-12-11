import { createStore } from 'zustand/vanilla';
import { createPomodoroCoordinator, pomodoroKey } from '../utils/pomodoroCoordination.js';

export const TEMPO_DEFAULTS = { focus: 25, short: 5, long: 15 };
const modes = Object.keys(TEMPO_DEFAULTS);
const ambients = ['lamp', 'dawn', 'cinema', 'paper', 'moss'];
const focusNotice = 'Focus complete. Your break is ready when you are.';
const restNotice = 'Rest complete. Ready for another focus session?';
const completionNotice = mode => mode === 'focus' ? focusNotice : restNotice;
const initial = () => ({
  minutes: { ...TEMPO_DEFAULTS }, mode: 'focus', status: 'idle', remainingMs: 25 * 60000,
  deadline: null, sessions: 0, ambient: 'lamp', sound: false, notifications: false, generation: 0, notice: ''
});
const validMinutes = value => Number.isInteger(value) && value >= 1 && value <= 90;
export const remainingTime = (state, now = Date.now()) => state.status === 'running' ? Math.max(0, state.deadline - now) : state.remainingMs;

function parseSaved(raw, at) {
  try {
    const saved = JSON.parse(raw || 'null');
    if (![1, 2].includes(saved?.version) || !modes.every(mode => validMinutes(saved.minutes?.[mode])) ||
        !modes.includes(saved.mode) || !['idle', 'running', 'paused', 'complete'].includes(saved.status) ||
        !Number.isFinite(saved.remainingMs) || saved.remainingMs < 0 || saved.remainingMs > saved.minutes[saved.mode] * 60000 ||
        !Number.isSafeInteger(saved.sessions) || saved.sessions < 0 || !ambients.includes(saved.ambient) ||
        (saved.version === 2 && (!Number.isSafeInteger(saved.generation) || saved.generation < 0)) ||
        (saved.status === 'running' && (!Number.isFinite(saved.deadline) || saved.deadline > at + saved.minutes[saved.mode] * 60000))) return null;
    return {
      minutes: saved.minutes, mode: saved.mode, status: saved.status, remainingMs: saved.remainingMs,
      deadline: saved.status === 'running' ? saved.deadline : null, sessions: saved.sessions, ambient: saved.ambient,
      sound: saved.sound === true, notifications: saved.version === 2 && saved.notifications === true,
      generation: saved.version === 2 ? saved.generation : 0,
      notice: saved.status === 'complete' ? completionNotice(saved.mode) : ''
    };
  } catch { return null; }
}

function transition(state, command, value, at, expected) {
  if (command === 'sound' || command === 'notifications') return state[command] === value ? null : { [command]: value };
  if (command === 'ambient') return ambients.includes(value) && state.ambient !== value ? { ambient: value } : null;
  if (state.generation !== expected.generation) return null;

  const expired = state.status === 'running' && remainingTime(state, at) === 0;
  const complete = expired ? {
    status: 'complete', deadline: null, remainingMs: 0,
    sessions: state.sessions + (state.mode === 'focus' ? 1 : 0), notice: completionNotice(state.mode)
  } : null;
  if (command === 'tick') return complete;
  if (command === 'pause') return complete ?? (state.status === 'running' ? {
    status: 'paused', remainingMs: remainingTime(state, at), deadline: null
  } : null);
  if (command === 'start') {
    if (expired && expected.status === 'running') return complete;
    if (expected.status !== state.status || state.status === 'running') return null;
    const remainingMs = state.status === 'paused' ? state.remainingMs : state.minutes[state.mode] * 60000;
    return {
      status: 'running', remainingMs, deadline: at + remainingMs, notice: '',
      generation: state.generation + (state.status === 'paused' ? 0 : 1)
    };
  }
  if (command === 'reset' || command === 'mode') {
    if (command === 'mode' && !modes.includes(value)) return null;
    const mode = command === 'mode' ? value : state.mode;
    return {
      ...(command === 'mode' ? complete : null), mode, status: 'idle', remainingMs: state.minutes[mode] * 60000,
      deadline: null, notice: '', generation: state.generation + 1
    };
  }
  if (state.status === 'running' || state.status === 'paused') return null;
  const minutes = { ...state.minutes };
  for (const mode of modes) if (validMinutes(value[mode])) minutes[mode] = value[mode];
  return { minutes, status: 'idle', remainingMs: minutes[state.mode] * 60000, notice: '' };
}

export function createPomodoroStore({ userId, storage, locks, now = Date.now, onComplete } = {}) {
  const key = pomodoroKey(userId);
  const coordinator = createPomodoroCoordinator(locks, key);
  let storageBlocked = Boolean(key && !storage);
  let pendingTick;
  let pendingChanges = 0;
  let epoch = 0;

  function readSaved() {
    if (!key || storageBlocked) return null;
    try { return parseSaved(storage.getItem(key) ?? storage.getItem(pomodoroKey(userId, 1)), now()); }
    catch { storageBlocked = true; return null; }
  }

  function persist(state) {
    if (!key || storageBlocked) return false;
    const { minutes, mode, status, remainingMs, deadline, sessions, ambient, sound, notifications, generation } = state;
    try {
      storage.setItem(key, JSON.stringify({ version: 2, minutes, mode, status, remainingMs, deadline, sessions, ambient, sound, notifications, generation }));
      return true;
    } catch { storageBlocked = true; return false; }
  }

  function dispatch(command, value, silent = false) {
    const expected = store.getState();
    if (command === 'tick' && (expected.status !== 'running' || remainingTime(expected, now()) > 0 || pendingTick)) return;
    const coordinated = Boolean(coordinator && !storageBlocked);
    const version = epoch;
    function apply(locked) {
      if (version !== epoch) return;
      const saved = locked ? readSaved() : null;
      const base = saved ?? store.getState();
      const patch = transition(base, command, value, now(), expected);
      const next = patch && { ...base, ...patch };
      const canonical = Boolean(next && persist(next) && locked);
      if (next || saved || storageBlocked !== store.getState().storageBlocked) {
        store.setState({ ...(next ?? saved), storageBlocked, coordinated: Boolean(coordinator && !storageBlocked) });
      }
      if (!silent && next?.status === 'complete' && base.status === 'running') {
        onComplete?.({ mode: next.mode, sound: next.sound, notifications: next.notifications, canonical });
      }
    }
    if (!coordinated) return apply(false);
    if (command !== 'tick' && ++pendingChanges === 1) store.setState({ pending: true });
    const task = coordinator.run(() => apply(true), () => { storageBlocked = true; apply(false); })
      .finally(() => {
        if (version !== epoch) return;
        if (command === 'tick') pendingTick = null;
        else if (--pendingChanges === 0) store.setState({ pending: false });
      });
    if (command === 'tick') pendingTick = task;
    return task;
  }

  const restored = readSaved() ?? initial();
  const store = createStore((set, get) => ({
    ...restored, storageBlocked, coordinated: Boolean(coordinator && !storageBlocked), pending: false,
    refreshFromStorage: () => {
      if (storageBlocked) return;
      const saved = readSaved();
      if (storageBlocked) set({ storageBlocked: true, coordinated: false });
      if (saved) set(saved);
    },
    cancelPending: () => {
      epoch++;
      coordinator?.cancel();
      pendingTick = null;
      pendingChanges = 0;
      if (get().pending) set({ pending: false });
    },
    tick: ({ silent = false } = {}) => dispatch('tick', undefined, silent),
    start: () => dispatch('start'),
    pause: () => dispatch('pause'),
    reset: () => dispatch('reset'),
    selectMode: mode => dispatch('mode', mode),
    setMinutes: minutes => dispatch('minutes', minutes),
    setAmbient: ambient => dispatch('ambient', ambient),
    setSound: enabled => dispatch('sound', enabled === true),
    setNotifications: enabled => dispatch('notifications', enabled === true)
  }));
  if (!coordinator) store.getState().tick({ silent: true });
  return store;
}
