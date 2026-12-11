import { coverageId, unionCoverage, COVERAGE_RANGE_LIMIT } from './coverageMath.js';

const MAX_AGE = 90 * 86400000;
const MAX_RECORDS = 1000;
const MAX_BYTES = 64 * 1024;
const encoder = new TextEncoder();
const observers = new Set();
let channel;

function publish(event, share = true) {
  for (const observe of observers) observe(event);
  if (!share || typeof window === 'undefined' || !window.BroadcastChannel) return;
  let sender;
  try {
    sender = channel ?? new window.BroadcastChannel('canto-playback-coverage');
    sender.postMessage(event);
  } catch { }
  finally {
    if (sender !== channel) sender?.close();
  }
}

export function subscribeCoverage(observer) {
  if (!observers.size && typeof window !== 'undefined' && window.BroadcastChannel) {
    try {
      channel = new window.BroadcastChannel('canto-playback-coverage');
      channel.onmessage = ({ data }) => {
        if (data?.owner && typeof data.cleared === 'boolean') publish(data, false);
      };
    } catch { }
  }
  observers.add(observer);
  return () => {
    observers.delete(observer);
    if (!observers.size) { channel?.close(); channel = undefined; }
  };
}

function requestValue(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function transact(db, mode, run) {
  const tx = db.transaction(['ranges', 'owners'], mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Coverage transaction stopped'));
  });
  done.catch(() => {});
  try {
    const value = await run(tx.objectStore('ranges'), tx.objectStore('owners'));
    await done;
    return value;
  } catch (error) {
    try { tx.abort(); } catch { }
    throw error;
  }
}

function keysFor(scope) {
  const key = [scope?.userId, scope?.playlistId, scope?.videoId].map(coverageId);
  if (key.includes(null)) throw new Error('Invalid playback coverage scope');
  return key;
}

function legacyKey(owner) {
  return 'canto-playback-coverage:v1:' + JSON.stringify(owner);
}

function legacyRecords(owner, at) {
  try {
    const raw = globalThis.localStorage?.getItem(legacyKey(owner));
    if (!raw || raw.length > MAX_BYTES || encoder.encode(raw).length > MAX_BYTES) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.slice(0, 40).flatMap(entry => {
      try {
        const id = JSON.parse(entry.id);
        const [playlist, video] = id.map(coverageId);
        if (id.length !== 2 || !playlist || !video || !Number.isFinite(entry.at) ||
          entry.at > at || entry.at <= at - MAX_AGE || !Array.isArray(entry.ranges) || entry.ranges.length > COVERAGE_RANGE_LIMIT) return [];
        const ranges = unionCoverage(entry.ranges);
        return ranges.length ? [{ key: [owner, playlist, video], owner, playlist, video, at: entry.at, ranges }] : [];
      } catch { return []; }
    });
  } catch { return []; }
}

function cleanRanges(record, now) {
  return Number.isFinite(record?.at) && record.at <= now && now - record.at < MAX_AGE &&
    Array.isArray(record.ranges) && record.ranges.length <= COVERAGE_RANGE_LIMIT ? unionCoverage(record.ranges) : [];
}

export function createCoverageStorage({ name = 'canto-playback-coverage', now = Date.now } = {}) {
  let connection;
  const prepared = new Map();

  function open() {
    if (!connection) connection = new Promise((resolve, reject) => {
      const req = globalThis.indexedDB.open(name, 1);
      let abandoned = false;
      req.onupgradeneeded = () => {
        const records = req.result.createObjectStore('ranges', { keyPath: 'key' });
        records.createIndex('owner', 'owner');
        records.createIndex('playlist', ['owner', 'playlist']);
        records.createIndex('recency', ['owner', 'at']);
        req.result.createObjectStore('owners');
      };
      req.onsuccess = () => {
        const db = req.result;
        if (abandoned) { db.close(); return; }
        db.onversionchange = () => { db.close(); connection = undefined; prepared.clear(); };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => { abandoned = true; reject(new Error('Playback storage is blocked')); };
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }

  async function ready(owner) {
    const db = await open();
    if (!prepared.has(owner)) {
      const result = transact(db, 'readwrite', async (records, owners) => {
        if (await requestValue(owners.get(owner)) !== undefined) return;
        for (const entry of legacyRecords(owner, now())) records.put(entry);
        owners.put(0, owner);
      }).then(() => {
        try { globalThis.localStorage?.removeItem(legacyKey(owner)); } catch { }
      }).catch(error => { prepared.delete(owner); throw error; });
      prepared.set(owner, result);
    }
    await prepared.get(owner);
    return db;
  }

  async function load(scope) {
    const key = keysFor(scope);
    const owner = key[0];
    return transact(await ready(owner), 'readonly', async (records, owners) => {
      const epoch = await requestValue(owners.get(owner));
      const item = await requestValue(records.get(key));
      return { epoch, ranges: cleanRanges(item, now()) };
    });
  }

  async function merge(scope, epoch, incoming) {
    const key = keysFor(scope);
    const [owner, playlist, video] = key;
    const value = await transact(await ready(owner), 'readwrite', async (records, owners) => {
      if (await requestValue(owners.get(owner)) !== epoch) return null;
      const at = now();
      const saved = await requestValue(records.get(key));
      const ranges = unionCoverage([...cleanRanges(saved, at), ...incoming]);
      if (!ranges.length) return ranges;
      const entry = { key, owner, playlist, video, at, ranges };
      if (encoder.encode(JSON.stringify(entry)).length > MAX_BYTES) throw new Error('Playback entry exceeds storage budget');
      records.put(entry);
      const index = records.index('recency');
      if (at >= MAX_AGE) {
        const expired = await requestValue(index.getAllKeys(IDBKeyRange.bound([owner, 0], [owner, at - MAX_AGE])));
        for (const item of expired) records.delete(item);
      }
      const live = IDBKeyRange.bound([owner, Math.max(0, at - MAX_AGE)], [owner, at]);
      const excess = await requestValue(index.count(live)) - MAX_RECORDS;
      if (excess > 0) {
        for (const oldest of await requestValue(index.getAllKeys(live, excess))) records.delete(oldest);
      }
      return ranges;
    });
    if (value) publish({ owner, playlist, cleared: false });
    return value;
  }

  async function playlist(ownerId, playlistId) {
    const owner = coverageId(ownerId), id = coverageId(playlistId);
    if (!owner || !id) throw new Error('Invalid playlist scope');
    return transact(await ready(owner), 'readonly', async records => {
      const rows = await requestValue(records.index('playlist').getAll([owner, id]));
      const at = now();
      return new Map(rows.map(row => [row.video, cleanRanges(row, at)]));
    });
  }

  async function clear(ownerId) {
    const owner = coverageId(ownerId);
    if (!owner) throw new Error('Invalid owner');
    await transact(await ready(owner), 'readwrite', async (records, owners) => {
      const epoch = await requestValue(owners.get(owner));
      for (const key of await requestValue(records.index('owner').getAllKeys(owner))) records.delete(key);
      owners.put(epoch + 1, owner);
    });
    publish({ owner, cleared: true });
    try {
      globalThis.localStorage?.removeItem(legacyKey(owner));
      return true;
    } catch { return false; }
  }

  return { load, merge, playlist, clear };
}

export const coverageStorage = createCoverageStorage();
