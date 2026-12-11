import { waitForRetry } from './playlistSync.js';

const jobIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function createPlaylistReceiptSync({ storage, admit, get, wait = waitForRetry }) {
  const key = (owner, playlist) => `canto:playlist-sync:${encodeURIComponent(owner)}:${encodeURIComponent(playlist)}`;
  const storageAccess = (owner, playlist, access) => {
    try { return access(key(owner, playlist)); } catch { return null; }
  };
  const memory = new Map();
  const marker = 'import:';
  const record = (owner, playlist) => memory.get(key(owner, playlist)) ?? storageAccess(owner, playlist, name => storage?.getItem(name));
  function saved(owner, playlist) {
    const value = record(owner, playlist);
    const id = value?.startsWith(marker) ? value.slice(marker.length) : value;
    return id && jobIdPattern.test(id) ? id : null;
  }
  function isImport(owner, playlist) {
    return Boolean(saved(owner, playlist) && record(owner, playlist).startsWith(marker));
  }
  function clear(owner, playlist) {
    memory.delete(key(owner, playlist));
    storageAccess(owner, playlist, name => storage?.removeItem(name));
  }
  async function ensure(owner, playlist, options, importing = false) {
    const existing = saved(owner, playlist);
    const id = existing ?? await admit(playlist, options);
    options.signal.throwIfAborted();
    if (typeof id !== 'string' || !jobIdPattern.test(id)) throw new Error('The server did not return a valid sync receipt.');
    if (!existing || importing) {
      const value = importing ? marker + id : id;
      const persisted = storageAccess(owner, playlist, name => {
        storage?.setItem(name, value);
        return storage?.getItem(name) === value;
      });
      if (persisted) memory.delete(key(owner, playlist));
      else memory.set(key(owner, playlist), value);
    }
    return id;
  }
  return {
    saved, isImport, clear, ensure,
    async run(owner, playlist, id, options, onState) {
      id ??= await ensure(owner, playlist, options);
      let lastStatus, lastRetryAt;
      const announce = (status, retryAt) => {
        if (status === lastStatus && retryAt === lastRetryAt) return;
        lastStatus = status;
        lastRetryAt = retryAt;
        onState({ status, retryAt });
      };
      announce('queued');
      let delay = 2000;
      while (!options.signal.aborted) {
        let retryAt;
        try {
          const job = await get(playlist, id, options);
          options.signal.throwIfAborted();
          if (job.state === 'completed') return;
          if (job.state === 'failed') {
            clear(owner, playlist);
            throw new Error('Playlist sync failed. Your last saved playlist is still available. Try again.');
          }
          if (job.state !== 'queued' && job.state !== 'running') throw new Error('The server returned an invalid sync status.');
          retryAt = job.retryAt;
          announce(retryAt ? 'retrying' : job.state, retryAt);
        } catch (error) {
          options.signal.throwIfAborted();
          const status = error.response?.status;
          if (status === 404) clear(owner, playlist);
          if (!(status === 429 || status >= 500 || (error.isAxiosError && !error.response))) throw error;
          announce('retrying');
        }
        const remaining = retryAt ? Date.parse(retryAt) - Date.now() : 0;
        await wait(Math.max(delay, Number.isFinite(remaining) ? Math.min(60_000, remaining) : 0), options.signal);
        delay = Math.min(delay * 2, 15_000);
      }
      options.signal.throwIfAborted();
    },
  };
}
