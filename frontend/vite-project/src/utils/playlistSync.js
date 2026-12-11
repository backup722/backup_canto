const RETRYABLE_CODES = new Set(["PLAYLIST_SYNC_BUSY", "PLAYLIST_SYNC_LOST"]);

export function isPlaylistSyncActive(state) {
  return ["loading", "syncing", "waiting", "queued", "running", "retrying"].includes(state?.status);
}

export function playlistImportLabel(state) {
  if (!state?.importing) return '';
  return isPlaylistSyncActive(state) ? 'Importing…' : state.status === 'error' ? 'Import needs attention' : '';
}

function abortError() {
  return new DOMException("Playlist request cancelled", "AbortError");
}

export function waitForRetry(delay, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const cancel = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, delay);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

function retryDelay(error) {
  const data = error.response?.data;
  const headers = error.response?.headers;
  const hint = data?.retryAfterSeconds ?? headers?.get?.("retry-after") ?? headers?.["retry-after"];
  const seconds = Number(hint);
  return Math.max(3000, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 3000);
}

function requireVideos(videos) {
  if (!Array.isArray(videos)) throw new Error("The server returned an invalid playlist response. Please try again.");
  return videos;
}

export function mergeRefreshedVideos(incoming, current = [], shouldPreserve = () => false) {
  const key = (video) => video.youtubeVideoId || video.videoId || video.id;
  const local = new Map(current.map((video) => [key(video), video]));
  return incoming.map((video) => {
    const previous = local.get(key(video));
    if (!previous) return video;
    const merged = { ...video };
    if (shouldPreserve(key(video), "isCompleted") && (previous.isCompleted !== undefined || previous.completed !== undefined)) {
      merged.isCompleted = previous.isCompleted ?? previous.completed;
      merged.completed = merged.isCompleted;
    }
    const knownRevisions = Number.isSafeInteger(previous.noteRevision) && Number.isSafeInteger(video.noteRevision);
    const preserveNote = knownRevisions ? previous.noteRevision > video.noteRevision
      : shouldPreserve(key(video), "noteContent") || (previous.noteRevision ?? 0) > (video.noteRevision ?? 0);
    if (preserveNote && previous.noteContent !== undefined) {
      for (const field of ["noteContent", "noteRevision", "noteFormatVersion", "wordCount"]) {
        if (previous[field] !== undefined) merged[field] = previous[field];
      }
    }
    if (shouldPreserve(key(video), "isExcluded")) merged.isExcluded = previous.isExcluded;
    return merged;
  });
}

export function createVideoEditTracker() {
  let revision = 0;
  const fields = new Map();
  const key = (playlistId, videoId, field) => JSON.stringify([playlistId, videoId, field]);
  return {
    getRevision: () => revision,
    record(playlistId, videoId, field) {
      fields.set(key(playlistId, videoId, field), ++revision);
    },
    merge(playlistId, incoming, current, startedRevision) {
      return mergeRefreshedVideos(incoming, current, (videoId, field) =>
        (fields.get(key(playlistId, videoId, field)) || 0) > startedRevision);
    },
  };
}

export function createPlaylistSync({ read, sync, receipts, onVideos, onState, getRevision = () => 0, maxWaitMs = 120000, now = Date.now }) {
  const operations = new Map();

  function cancel(playlistId) {
    const operation = operations.get(playlistId);
    if (!operation) return;
    operations.delete(playlistId);
    clearTimeout(operation.timeout);
    operation.controller.abort();
    onState(playlistId, { status: "idle" });
  }

  return {
    run(playlistId, { loadFromDb = true, owner = null } = {}) {
      const current = operations.get(playlistId);
      if (current) {
        if (!loadFromDb) current.explicit = true;
        if (owner && receipts?.isImport?.(owner, playlistId)) current.importing = true;
        return current.promise;
      }
      const controller = new AbortController();
      const operation = { controller, importing: Boolean(owner && receipts?.isImport?.(owner, playlistId)) };
      const started = now();
      const startedRevision = getRevision();
      let timedOut = false;
      const durable = Boolean(owner && receipts);
      const timeout = durable ? undefined : setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, maxWaitMs);
      operation.timeout = timeout;
      const active = () => operations.get(playlistId) === operation;
      const check = () => {
        if (controller.signal.aborted || !active()) throw abortError();
      };
      const options = () => ({ signal: controller.signal, timeout: durable ? 10000 : Math.max(1, Math.min(110000, maxWaitMs - (now() - started))) });
      const report = state => onState(playlistId, operation.importing ? { ...state, importing: true } : state);
      operations.set(playlistId, operation);
      report({ status: loadFromDb ? "loading" : "syncing" });

      operation.promise = Promise.resolve().then(async () => {
        check();
        if (loadFromDb) {
          const videos = requireVideos(await read(playlistId, options()));
          check();
          onVideos(playlistId, videos, startedRevision);
        }
        if (durable) {
          const id = receipts.saved(owner, playlistId);
          if (loadFromDb && !id && !operation.explicit) {
            report({ status: "idle" });
            return { success: true };
          }
          await receipts.run(owner, playlistId, id, options(), state => report(state));
          check();
          const videos = requireVideos(await read(playlistId, options()));
          check();
          onVideos(playlistId, videos, startedRevision);
          receipts.clear(owner, playlistId);
          report({ status: "success" });
          return { success: true, videos };
        }
        while (true) {
          check();
          report({ status: "syncing" });
          try {
            const result = await sync(playlistId, options());
            check();
            const videos = requireVideos(result?.videosList);
            onVideos(playlistId, videos, startedRevision);
            report({ status: "success", sync: result.sync });
            return { success: true, videos, sync: result.sync };
          } catch (error) {
            check();
            if (error.response?.status !== 409 || !RETRYABLE_CODES.has(error.response?.data?.code)) throw error;
            report({ status: "waiting" });
            await waitForRetry(retryDelay(error), controller.signal);
          }
        }
      }).catch((error) => {
        if (!active() || (controller.signal.aborted && !timedOut)) return { cancelled: true };
        const message = timedOut
          ? "Sync is taking longer than expected. Your saved videos are still available. Try again shortly."
          : error.response?.data?.message || error.message || "Could not sync this playlist. Please try again.";
        report({ status: "error", message });
        return { success: false, message };
      }).finally(() => {
        clearTimeout(timeout);
        if (active()) operations.delete(playlistId);
      });
      return operation.promise;
    },
    cancel,
    cancelAll() {
      for (const playlistId of operations.keys()) cancel(playlistId);
    },
  };
}
