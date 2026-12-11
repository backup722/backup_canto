const KEY_PREFIX = 'playlist-video-resume:v1:';
const MAX_ENTRIES = 100;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_STORED_LENGTH = 100000;
const listeners = new Set();

function identifier(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  const text = String(value).trim();
  return text && text.length <= 256 ? text : null;
}

function scopeFor(scope) {
  const { userId, playlistId, videoId } = scope ?? {};
  const user = identifier(userId);
  const playlist = identifier(playlistId);
  const video = identifier(videoId);
  if (!user || !playlist || !video) return null;
  return { key: KEY_PREFIX + JSON.stringify(user), entry: JSON.stringify([playlist, video]) };
}

export function normalizeResumeSeconds(seconds, duration) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return 0;
  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
    if (seconds >= Math.max(0, duration - 1)) return 0;
    return Math.floor(Math.min(seconds, duration, Number.MAX_SAFE_INTEGER));
  }
  return Math.floor(Math.min(seconds, Number.MAX_SAFE_INTEGER));
}

function context(options = {}) {
  try {
    const storage = options.storage === undefined ? globalThis.localStorage : options.storage;
    const now = options.now ? options.now() : Date.now();
    if (!storage || !Number.isFinite(now)) return null;
    return { storage, now };
  } catch {
    return null;
  }
}

function loadEntries(storage, key, now) {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > MAX_STORED_LENGTH) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    return parsed.filter((entry) => {
      if (!entry || typeof entry.id !== 'string' || entry.id.length > 1100 ||
        !Number.isSafeInteger(entry.seconds) || entry.seconds <= 0 ||
        !Number.isFinite(entry.updatedAt) || entry.updatedAt > now ||
        now - entry.updatedAt >= MAX_AGE_MS || seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    }).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function writeEntries(storage, key, entries) {
  try {
    if (entries.length) storage.setItem(key, JSON.stringify(entries));
    else storage.removeItem(key);
    return true;
  } catch {
  }
}

export function getVideoResumeSnapshot(userId, options) {
  const user = identifier(userId);
  const ctx = context(options);
  if (!user || !ctx) return '[]';
  return JSON.stringify(loadEntries(ctx.storage, KEY_PREFIX + JSON.stringify(user), ctx.now)
    .map(({ id, seconds }) => ({ id, seconds })));
}

export function subscribeVideoResume(listener) {
  listeners.add(listener);
  const onStorage = (event) => {
    if (event.key === null || event.key?.startsWith(KEY_PREFIX)) listener();
  };
  globalThis.window?.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    globalThis.window?.removeEventListener('storage', onStorage);
  };
}

export function readVideoResume(scope, options) {
  const identity = scopeFor(scope);
  const ctx = context(options);
  if (!identity || !ctx) return 0;
  const entries = loadEntries(ctx.storage, identity.key, ctx.now);
  const entry = entries.find((item) => item.id === identity.entry);
  const seconds = normalizeResumeSeconds(entry?.seconds, scope.duration);
  writeEntries(ctx.storage, identity.key, seconds ? entries : entries.filter((item) => item.id !== identity.entry));
  return seconds;
}

export function saveVideoResume(scope, options) {
  const identity = scopeFor(scope);
  const ctx = context(options);
  const seconds = normalizeResumeSeconds(scope?.seconds, scope?.duration);
  if (!identity || !ctx) return 0;
  const entries = loadEntries(ctx.storage, identity.key, ctx.now)
    .filter((item) => item.id !== identity.entry);
  if (seconds) entries.unshift({ id: identity.entry, seconds, updatedAt: ctx.now });
  if (writeEntries(ctx.storage, identity.key, entries.slice(0, MAX_ENTRIES))) {
    listeners.forEach((listener) => listener());
  }
  return seconds;
}

export function clearVideoResume(scope, options) {
  const identity = scopeFor(scope);
  const ctx = context(options);
  if (!identity || !ctx) return;
  const entries = loadEntries(ctx.storage, identity.key, ctx.now)
    .filter((item) => item.id !== identity.entry);
  if (writeEntries(ctx.storage, identity.key, entries)) {
    listeners.forEach((listener) => listener());
  }
}
