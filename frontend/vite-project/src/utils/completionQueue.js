export function createCompletionQueue({ save, update, onError, delay = 350 }) {
  const entries = new Map();
  const keyFor = (playlistId, videoId) => JSON.stringify([playlistId, videoId]);

  function flush(entry, immediate = false) {
    clearTimeout(entry.timer);
    entry.timer = null;
    if (entry.cancelled) return;
    entry.flushing ||= immediate;
    entry.saving ||= drain(entry).finally(() => { entry.saving = null; });
    return entry.saving;
  }

  async function drain(entry) {
    while (!entry.cancelled && entry.desired !== entry.confirmed) {
      const sent = entry.desired;
      try {
        await save(entry.playlistId, entry.videoId, sent);
        if (entry.cancelled) return;
        entry.confirmed = sent;
      } catch (error) {
        if (entry.cancelled) return;
        clearTimeout(entry.timer);
        entries.delete(entry.key);
        update(entry.playlistId, entry.videoId, entry.confirmed);
        onError(error);
        return;
      }
      if (entry.desired !== entry.confirmed && entry.timer && !entry.flushing) return;
    }
    clearTimeout(entry.timer);
    if (!entry.cancelled) entries.delete(entry.key);
  }

  return {
    toggle(playlistId, videoId, initial) {
      const key = keyFor(playlistId, videoId);
      let entry = entries.get(key);
      if (!entry) {
        entry = { key, playlistId, videoId, confirmed: initial, desired: initial, saving: null, timer: null, flushing: false };
        entries.set(key, entry);
      }
      entry.desired = !entry.desired;
      update(playlistId, videoId, entry.desired);
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => void flush(entry), delay);
    },
    overlay(playlistId, videos) {
      return videos.map((video) => {
        const videoId = video.youtubeVideoId || video.videoId || video.id;
        const entry = entries.get(keyFor(playlistId, videoId));
        return entry ? { ...video, isCompleted: entry.desired, completed: entry.desired } : video;
      });
    },
    cancel(playlistId, videoId) {
      for (const [key, entry] of entries) {
        if (entry.playlistId !== playlistId || (videoId !== undefined && entry.videoId !== videoId)) continue;
        entry.cancelled = true;
        clearTimeout(entry.timer);
        entries.delete(key);
      }
    },
    cancelAll() {
      for (const entry of entries.values()) {
        entry.cancelled = true;
        clearTimeout(entry.timer);
      }
      entries.clear();
    },
    async flushAll() {
      while (entries.size) await Promise.all([...entries.values()].map((entry) => flush(entry, true)));
    },
  };
}
