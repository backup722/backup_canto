import { createStore } from 'zustand/vanilla';
import { shallow } from 'zustand/vanilla/shallow';
import { canonicalizeNote, inspectNote, noteFields, NOTE_FORMAT_VERSION } from '../utils/noteDocument.js';
import { noteSaveFailure, validNoteResponse } from '../utils/noteAutosave.js';
import { createCompletionQueue } from '../utils/completionQueue.js';
import { getPlaylistInputError } from '../utils/youtubeInput.js';
import { createPlaylistReceiptSync } from '../utils/playlistReceipt.js';
import { createPlaylistSync, createVideoEditTracker } from '../utils/playlistSync.js';
import { EMPTY_IDS, playlistKey, selectVideo, selectVideoIds, videoIdOf, videoKey } from './playlistSelectors.js';

const SELECTION_KEY = 'canto-selected-playlist';
const reuse = (previous, next) => previous && shallow(previous, next) ? previous : next;
const getMessage = (error, fallback) => error.response?.data?.message || fallback;
const emptyData = () => ({
  playlistIds: [], playlistsById: {}, videoIdsByPlaylist: {}, videosByKey: {},
  videoStates: {}, selectedPlaylistId: null, activeNote: null, activeVideo: null,
  filter: 'all', searchQuery: '', loading: false, error: null, libraryLoaded: false, libraryError: null, deletedPlaylists: [],
});

export function createPlaylistStore({ request, api, notify = {}, storage, receiptStorage, completionDelay = 350, deleteDelay = 350 }) {
  let generation = 0;
  let playerSelection = 0;
  let listOperation = null;
  const requests = new Set();
  const completionRequests = new Map();
  const noteRequests = new Map();
  const deleteRequests = new Map();
  const playlistMutations = new Map();
  let videoEdits = createVideoEditTracker();
  let store;
  let selectionKey = null;

  const persistSelection = (id) => {
    if (!selectionKey) return;
    try {
      if (id) storage?.setItem(selectionKey, id);
      else storage?.removeItem(selectionKey);
    } catch { }
  };

  function restoreSelection(userId) {
    selectionKey = `${SELECTION_KEY}:${userId}`;
    let selectedPlaylistId = null;
    try { selectedPlaylistId = storage?.getItem(selectionKey) || null; } catch { }
    store.setState({ selectedPlaylistId });
  }

  function migrateLegacySelection() {
    try {
      const user = JSON.parse(storage?.getItem('canto-user') || 'null');
      const owner = user?.id || user?._id;
      const playlistId = storage?.getItem(SELECTION_KEY);
      const key = `${SELECTION_KEY}:${owner}`;
      if (typeof owner === 'string' && owner && playlistId && !storage.getItem(key)) storage.setItem(key, playlistId);
      storage?.removeItem(SELECTION_KEY);
      storage?.removeItem('canto-user');
    } catch { }
  }

  const currentVideos = (playlistId, state = store.getState()) =>
    selectVideoIds(state, playlistId).map((id) => selectVideo(state, playlistId, id));

  function replaceVideos(playlistId, incoming) {
    store.setState((state) => {
      const playlist = state.playlistsById[playlistId];
      if (!playlist) return state;
      const ids = [], seen = new Set(), videosByKey = { ...state.videosByKey };
      for (const video of incoming) {
        const id = videoIdOf(video);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
        const key = videoKey(playlistId, id);
        const previous = state.videosByKey[key];
        const next = { ...video, ...noteFields(video) };
        if (Array.isArray(previous?.noteContent) && Array.isArray(next.noteContent) &&
            previous.noteRevision === next.noteRevision && previous.noteFormatVersion === next.noteFormatVersion &&
            previous.noteContent.length === next.noteContent.length &&
            (next.noteContent.length === 0 || previous.noteContent === next.noteContent ||
              JSON.stringify(previous.noteContent) === JSON.stringify(next.noteContent))) {
          next.noteContent = previous.noteContent;
        }
        videosByKey[key] = reuse(previous, next);
      }
      const remaining = new Set(ids);
      for (const id of selectVideoIds(state, playlistId)) {
        if (!remaining.has(id)) delete videosByKey[videoKey(playlistId, id)];
      }
      const videos = ids.map((id) => videosByKey[videoKey(playlistId, id)]).filter((video) => !video.isExcluded && !video.isUnavailable);
      const metadata = reuse(playlist, { ...playlist, videoCount: videos.length,
        watchedCount: videos.filter((video) => video.isCompleted ?? video.completed).length,
        totalDuration: videos.reduce((sum, video) => sum + (video.duration || 0), 0) });
      return {
        activeVideo: state.activeVideo?.playlistId === playlistId && (!remaining.has(state.activeVideo.videoId) || videosByKey[videoKey(playlistId, state.activeVideo.videoId)]?.isExcluded || videosByKey[videoKey(playlistId, state.activeVideo.videoId)]?.isUnavailable) ? null : state.activeVideo,
        videosByKey: reuse(state.videosByKey, videosByKey),
        videoIdsByPlaylist: { ...state.videoIdsByPlaylist, [playlistId]: reuse(state.videoIdsByPlaylist[playlistId], ids) },
        playlistsById: metadata === playlist ? state.playlistsById : { ...state.playlistsById, [playlistId]: metadata },
      };
    });
  }

  function updateCompletion(playlistId, videoId, isCompleted) {
    videoEdits.record(playlistId, videoId, 'isCompleted');
    store.setState((state) => {
      const video = selectVideo(state, playlistId, videoId);
      if (!video) return state;
      const previous = Boolean(video.isCompleted ?? video.completed);
      const playlist = state.playlistsById[playlistId];
      return {
        videosByKey: { ...state.videosByKey, [videoKey(playlistId, videoId)]: { ...video, isCompleted, completed: isCompleted } },
        playlistsById: previous === isCompleted || video.isExcluded || video.isUnavailable ? state.playlistsById : {
          ...state.playlistsById,
          [playlistId]: { ...playlist, watchedCount: (playlist.watchedCount || 0) + (isCompleted ? 1 : -1) },
        },
      };
    });
  }

  const completionQueue = createCompletionQueue({
    delay: completionDelay,
    save: async (playlistId, videoId, isCompleted) => {
      const started = generation;
      const controller = new AbortController();
      const key = videoKey(playlistId, videoId);
      completionRequests.set(key, { playlistId, controller });
      try {
        const response = await request({ ...api.toggleVideoStatus,
          url: `${api.toggleVideoStatus.url}/${playlistId}/video/${videoId}`,
          data: { isCompleted }, signal: controller.signal });
        if (started === generation && !controller.signal.aborted) videoEdits.record(playlistId, videoId, 'isCompleted');
        return response;
      } finally {
        if (completionRequests.get(key)?.controller === controller) completionRequests.delete(key);
      }
    },
    update: updateCompletion,
    onError: (error) => notify.error?.(getMessage(error, 'Could not save watched status. Your change was reverted.')),
  });

  const jobsUrl = playlistId => `${api.syncVideos.url}/${encodeURIComponent(playlistId)}/sync-jobs`;
  const receipts = createPlaylistReceiptSync({
    storage: receiptStorage,
    admit: async (playlistId, options) => {
      const response = await request({ url: jobsUrl(playlistId), method: 'POST', data: { durable: true }, ...options });
      return response.data.data?.jobId;
    },
    get: async (playlistId, id, options) => {
      const response = await request({ url: `${jobsUrl(playlistId)}/${encodeURIComponent(id)}`, method: 'GET', ...options });
      return response.data.data;
    },
  });

  const playlistSync = createPlaylistSync({
    receipts,
    getRevision: () => videoEdits.getRevision(),
    read: async (playlistId, options) => {
      const response = await request({ ...api.fetchVideos, url: `${api.fetchVideos.url}/${playlistId}/db`, ...options });
      return response.data.data?.videosList;
    },
    sync: async (playlistId, options) => {
      const response = await request({ ...api.syncVideos, url: `${api.syncVideos.url}/${playlistId}/sync`, ...options });
      return response.data.data;
    },
    onState: (playlistId, syncState) => store.setState((state) => state.playlistsById[playlistId]
      ? { videoStates: { ...state.videoStates, [playlistId]: syncState } } : state),
    onVideos: (playlistId, incoming, startedRevision) => replaceVideos(playlistId,
      completionQueue.overlay(playlistId, videoEdits.merge(playlistId, incoming, currentVideos(playlistId), startedRevision))),
  });

  function cancelPlaylist(playlistId) {
    playlistSync.cancel(playlistId);
    completionQueue.cancel(playlistId);
    for (const [key, entry] of deleteRequests) {
      if (entry.playlistId === playlistId) { entry.controller.abort(); deleteRequests.delete(key); }
    }
    for (const [controller, id] of noteRequests) {
      if (id === playlistId) { controller.abort(); noteRequests.delete(controller); }
    }
    for (const [key, entry] of completionRequests) {
      if (entry.playlistId === playlistId) { entry.controller.abort(); completionRequests.delete(key); }
    }
  }

  function resetSession() {
    generation++;
    playlistSync.cancelAll();
    completionQueue.cancelAll();
    for (const controller of requests) controller.abort();
    for (const { controller } of completionRequests.values()) controller.abort();
    requests.clear();
    completionRequests.clear();
    noteRequests.clear();
    deleteRequests.clear();
    playlistMutations.clear();
    listOperation = null;
    videoEdits = createVideoEditTracker();
    selectionKey = null;
    store.setState(emptyData());
  }

  function fetchPlaylists() {
    if (listOperation) return listOperation.promise;
    const started = generation;
    const controller = new AbortController();
    const operation = { controller };
    requests.add(controller);
    listOperation = operation;
    store.setState({ loading: true, libraryError: null });
    operation.promise = Promise.resolve().then(async () => {
      if (controller.signal.aborted) return null;
      const response = await request({ ...api.fetchPlaylistDB, signal: controller.signal });
      if (started !== generation || controller.signal.aborted) return null;
      const playlists = response.data.data;
      if (!Array.isArray(playlists)) throw new Error('Invalid playlist list response');
      const ids = [...new Set(playlists.map(playlistKey).filter(Boolean))];
      const keep = new Set(ids);
      for (const id of store.getState().playlistIds) if (!keep.has(id)) cancelPlaylist(id);
      store.setState((state) => {
        const playlistsById = {}, videoIdsByPlaylist = {}, videosByKey = {}, videoStates = {};
        for (const playlist of playlists) {
          const id = playlistKey(playlist);
          if (!id) continue;
          const { videos: _videos, ...metadata } = playlist;
          const cachedIds = state.videoIdsByPlaylist[id];
          if (cachedIds) {
            videoIdsByPlaylist[id] = cachedIds;
            for (const vid of cachedIds) videosByKey[videoKey(id, vid)] = selectVideo(state, id, vid);
            const previous = state.playlistsById[id];
            metadata.videoCount = previous.videoCount;
            metadata.watchedCount = previous.watchedCount;
            metadata.totalDuration = previous.totalDuration;
          }
          playlistsById[id] = reuse(state.playlistsById[id], metadata);
          if (state.videoStates[id]) videoStates[id] = state.videoStates[id];
        }
        const selectedPlaylistId = keep.has(state.selectedPlaylistId) ? state.selectedPlaylistId : null;
        if (selectedPlaylistId !== state.selectedPlaylistId) persistSelection(selectedPlaylistId);
        return { playlistIds: reuse(state.playlistIds, ids), playlistsById, videoIdsByPlaylist,
          videosByKey: reuse(state.videosByKey, videosByKey), videoStates, selectedPlaylistId, libraryLoaded: true,
          deletedPlaylists: state.deletedPlaylists.filter((item) => !keep.has(item.playlistId)),
          activeVideo: state.activeVideo && keep.has(state.activeVideo.playlistId) ? state.activeVideo : null,
          activeNote: state.activeNote && keep.has(state.activeNote.playlistId) ? state.activeNote : null };
      });
      for (const playlist of playlists) {
        const id = playlistKey(playlist);
        if (!store.getState().videoIdsByPlaylist[id] && Array.isArray(playlist.videos)) replaceVideos(id, playlist.videos);
      }
      return playlists;
    }).catch((error) => {
      if (started === generation && !controller.signal.aborted) store.setState({ libraryError: getMessage(error, 'Could not load your library. Please try again.') });
      return null;
    }).finally(() => {
      requests.delete(controller);
      if (listOperation === operation) { listOperation = null; store.setState({ loading: false }); }
    });
    return operation.promise;
  }

  store = createStore((set, get) => ({
    ...emptyData(),
    fetchPlaylists,
    async addPlaylist(playlistUrl) {
      const message = getPlaylistInputError(playlistUrl);
      if (message) { set({ error: message }); return { success: false, message }; }
      const started = generation, controller = new AbortController();
      requests.add(controller);
      set({ loading: true, error: null });
      try {
        const response = await request({ ...api.fetchPlaylistInfo, data: { playlistUrl }, signal: controller.signal });
        const addedId = playlistKey(response.data?.data || {});
        if (!addedId) throw new Error('Invalid playlist import response');
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        if (listOperation) await listOperation.promise;
        if (started !== generation) return { cancelled: true };
        const playlists = await fetchPlaylists();
        if (started !== generation) return { cancelled: true };
        if (!playlists || !playlists.some((playlist) => playlistKey(playlist) === addedId)) {
          const message = !playlists
            ? 'The playlist request succeeded, but your library could not be refreshed. Retry loading your library.'
            : response.data.alreadyExists
              ? 'This playlist is deleted from your library. Reimporting does not restore it. Use Undo if its 30-second window is still open.'
              : 'The playlist request succeeded, but it is not available in your library. Retry loading your library.';
          set({ error: message });
          return { success: false, message };
        }
        notify.success?.(response.data.alreadyExists ? 'Playlist is already in your library' : 'Playlist added successfully');
        return { success: true, playlists };
      } catch (error) {
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        const message = getMessage(error, 'Failed to add playlist');
        set({ error: message }); notify.error?.(message);
        return { success: false, message };
      } finally { requests.delete(controller); if (started === generation) set({ loading: false }); }
    },
    async deletePlaylist(playlistId) {
      const playlist = get().playlistsById[playlistId];
      if (!playlist || playlistMutations.has(playlistId)) return { cancelled: true };
      const undoUntil = Date.now() + 30000;
      playlistSync.cancel(playlistId);
      const started = generation, controller = new AbortController();
      requests.add(controller);
      playlistMutations.set(playlistId, controller);
      try {
        await request({ ...api.deletePlaylist, url: `${api.deletePlaylist.url}/${playlistId}`, signal: controller.signal });
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        cancelPlaylist(playlistId);
        if (listOperation) { listOperation.controller.abort(); listOperation = null; }
        set((state) => {
          const playlistsById = { ...state.playlistsById }, videoIdsByPlaylist = { ...state.videoIdsByPlaylist };
          const videosByKey = { ...state.videosByKey }, videoStates = { ...state.videoStates };
          delete playlistsById[playlistId]; delete videoIdsByPlaylist[playlistId]; delete videoStates[playlistId];
          for (const id of selectVideoIds(state, playlistId)) delete videosByKey[videoKey(playlistId, id)];
          const selectedPlaylistId = state.selectedPlaylistId === playlistId ? null : state.selectedPlaylistId;
          if (selectedPlaylistId !== state.selectedPlaylistId) persistSelection(selectedPlaylistId);
          return { playlistIds: state.playlistIds.filter((id) => id !== playlistId), playlistsById, videoIdsByPlaylist,
            videosByKey, videoStates, selectedPlaylistId, loading: false,
            deletedPlaylists: [...state.deletedPlaylists.filter((item) => item.playlistId !== playlistId), { playlistId, title: playlist.title, undoUntil }],
            activeVideo: state.activeVideo?.playlistId === playlistId ? null : state.activeVideo,
            activeNote: state.activeNote?.playlistId === playlistId ? null : state.activeNote };
        });
        notify.success?.('Playlist deleted');
        return { success: true };
      } catch (error) {
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        const message = getMessage(error, 'Failed to delete playlist'); notify.error?.(message);
        return { success: false, message };
      } finally {
        requests.delete(controller);
        if (playlistMutations.get(playlistId) === controller) playlistMutations.delete(playlistId);
      }
    },
    async undoDeletePlaylist(playlistId) {
      const deleted = get().deletedPlaylists.find((item) => item.playlistId === playlistId);
      if (!deleted || playlistMutations.has(playlistId)) return { cancelled: true };
      if (Date.now() >= deleted.undoUntil) return { success: false, message: 'The 30-second undo window has expired.' };
      const started = generation, controller = new AbortController();
      requests.add(controller);
      playlistMutations.set(playlistId, controller);
      try {
        await request({ ...api.undoDeletePlaylist, url: `${api.undoDeletePlaylist.url}/${playlistId}`, signal: controller.signal });
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        set((state) => ({ deletedPlaylists: state.deletedPlaylists.filter((item) => item.playlistId !== playlistId), error: null }));
        if (listOperation) await listOperation.promise;
        if (started !== generation) return { cancelled: true };
        await fetchPlaylists();
        if (started !== generation) return { cancelled: true };
        notify.success?.('Playlist restored');
        return { success: true };
      } catch (error) {
        if (started !== generation || controller.signal.aborted) return { cancelled: true };
        const message = error.response?.status === 410 ? 'The 30-second undo window has expired.' : getMessage(error, 'Could not restore the playlist. Please try again.');
        if (error.response?.status === 410) set((state) => ({ deletedPlaylists: state.deletedPlaylists.map((item) => item.playlistId === playlistId ? { ...item, undoUntil: 0 } : item) }));
        return { success: false, message };
      } finally {
        requests.delete(controller);
        if (playlistMutations.get(playlistId) === controller) playlistMutations.delete(playlistId);
      }
    },
    dismissDeletedPlaylist: (playlistId) => set((state) => ({ deletedPlaylists: state.deletedPlaylists.filter((item) => item.playlistId !== playlistId) })),
    deleteVideo(playlistId, videoId, isExcluded = true) {
      const key = videoKey(playlistId, videoId);
      if (deleteRequests.has(key)) return deleteRequests.get(key).promise;
      if (!selectVideo(get(), playlistId, videoId)) return Promise.resolve({ cancelled: true });
      const started = generation, controller = new AbortController();
      const operation = { playlistId, controller };
      deleteRequests.set(key, operation);
      requests.add(controller);
      operation.promise = (async () => {
        try {
          if (deleteDelay > 0) await new Promise((resolve) => {
            const finish = () => { clearTimeout(timer); controller.signal.removeEventListener('abort', finish); resolve(); };
            const timer = setTimeout(finish, deleteDelay);
            controller.signal.addEventListener('abort', finish, { once: true });
          });
          if (started !== generation || controller.signal.aborted) return { cancelled: true };
          await request({ ...api.deleteVideo,
            url: `${api.deleteVideo.url}/${playlistId}/video/${videoId}`,
            data: { isExcluded }, signal: controller.signal });
          if (started !== generation || controller.signal.aborted) return { cancelled: true };
          if (!get().videoStates[playlistId]?.importing) playlistSync.cancel(playlistId);
          videoEdits.record(playlistId, videoId, 'isExcluded');
          replaceVideos(playlistId, currentVideos(playlistId).map((video) => videoIdOf(video) === videoId ? { ...video, isExcluded } : video));
          set((state) => ({
            activeNote: state.activeNote?.playlistId === playlistId && state.activeNote?.videoId === videoId ? null : state.activeNote,
          }));
          notify.success?.(isExcluded ? 'Video excluded from playlist totals' : 'Video restored to playlist totals');
          return { success: true };
        } catch (error) {
          if (started !== generation || controller.signal.aborted) return { cancelled: true };
          const message = getMessage(error, 'Could not update video exclusion. Please try again.');
          notify.error?.(message);
          return { success: false, message };
        } finally {
          requests.delete(controller);
          if (deleteRequests.get(key) === operation) deleteRequests.delete(key);
        }
      })();
      return operation.promise;
    },
    cancelVideoDelete(playlistId, videoId) {
      deleteRequests.get(videoKey(playlistId, videoId))?.controller.abort();
    },
    async beginPlaylistImport(id, owner, options) {
      const started = generation;
      const jobId = await receipts.ensure(owner, id, options, true);
      options.signal.throwIfAborted();
      if (generation !== started) throw new DOMException("Authentication session changed", "AbortError");
      const prior = get().videoStates[id];
      if (!prior?.importing || !['loading', 'queued', 'running', 'retrying'].includes(prior.status)) {
        set(state => ({ videoStates: { ...state.videoStates, [id]: { status: 'queued', importing: true } } }));
      }
      if (get().playlistsById[id]) {
        void playlistSync.run(id, { owner });
      } else {
        void (async () => {
          if (listOperation) await listOperation.promise;
          if (generation !== started) return;
          if (!get().playlistsById[id]) await fetchPlaylists();
          if (generation === started && get().playlistsById[id]) void playlistSync.run(id, { owner });
        })();
      }
      return jobId;
    },
    resumePlaylistImports(owner) {
      for (const id of get().playlistIds) {
        if (receipts.isImport(owner, id) && get().videoStates[id]?.status !== 'error') void playlistSync.run(id, { owner });
      }
    },
    fetchVideos: (id, owner) => id && get().playlistsById[id] ? playlistSync.run(id, { owner }) : Promise.resolve(EMPTY_IDS),
    syncPlaylist: (id, owner) => id && get().playlistsById[id] ? playlistSync.run(id, { loadFromDb: false, owner }) : Promise.resolve(EMPTY_IDS),
    cancelVideoLoad: (id) => { if (!get().videoStates[id]?.importing) playlistSync.cancel(id); },
    cancelAllVideoLoads: () => playlistSync.cancelAll(),
    selectPlaylist(id) { get().setSelectedPlaylistId(id); },
    setSelectedPlaylistId(id) {
      if (get().selectedPlaylistId === id) return;
      persistSelection(id);
      set({ selectedPlaylistId: id, activeVideo: null });
    },
    setActiveVideo(selection) {
      if (!selection) { set({ activeVideo: null }); return; }
      const { playlistId, videoId } = selection;
      const video = selectVideo(get(), playlistId, videoId);
      if (!video || video.isExcluded || video.isUnavailable) return;
      if (get().activeVideo?.playlistId === playlistId && get().activeVideo?.videoId === videoId) return;
      set({ activeVideo: { playlistId, videoId, selectionId: ++playerSelection } });
    },
    setFilter: (filter) => set({ filter }),
    setSearchQuery: (searchQuery) => set({ searchQuery }),
    setActiveNote(activeNote) {
      if (activeNote && get().activeNote) return false;
      set({ activeNote });
      return true;
    },
    toggleVideoStatus(playlistId, videoId) {
      const video = selectVideo(get(), playlistId, videoId);
      if (video && !video.isExcluded && !video.isUnavailable) completionQueue.toggle(playlistId, videoId, Boolean(video.isCompleted ?? video.completed));
    },
    async saveVideoNote(playlistId, videoId, noteContent, expectedRevision, options = {}) {
      const video = selectVideo(get(), playlistId, videoId);
      if (!video) return { cancelled: true };
      const validation = inspectNote(noteContent);
      if (validation.error) return { success: false, message: validation.error };
      const notes = canonicalizeNote(noteContent);
      const revision = expectedRevision ?? video.noteRevision ?? 0;
      const started = generation, controller = new AbortController();
      const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
      if (signal.aborted) return { cancelled: true };
      requests.add(controller);
      noteRequests.set(controller, playlistId);
      try {
        const response = await request({ ...api.saveNote, url: `${api.saveNote.url}/${playlistId}/video/${videoId}/notes`,
          data: { notes, expectedRevision: revision, formatVersion: NOTE_FORMAT_VERSION }, signal, requestSessionEpoch: options.requestSessionEpoch, timeout: 30000 });
        if (started !== generation || signal.aborted || !selectVideo(get(), playlistId, videoId)) return { cancelled: true };
        const data = response.data?.data;
        if (!validNoteResponse(data) || data.noteRevision !== revision + 1) {
          throw new Error('Invalid note save response');
        }
        get().updateVideoNote(playlistId, videoId, data.noteContent, data);
        return { success: true, data };
      } catch (error) {
        if (started !== generation || signal.aborted) return { cancelled: true };
        return noteSaveFailure(error, 'Failed to save notes');
      } finally { requests.delete(controller); noteRequests.delete(controller); }
    },
    async reloadVideoNote(playlistId, videoId, options = {}) {
      if (!selectVideo(get(), playlistId, videoId)) return { cancelled: true };
      const started = generation, controller = new AbortController();
      const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
      if (signal.aborted) return { cancelled: true };
      requests.add(controller); noteRequests.set(controller, playlistId);
      try {
        const response = await request({ ...api.fetchVideos, url: `${api.fetchVideos.url}/${playlistId}/db`, signal, requestSessionEpoch: options.requestSessionEpoch, timeout: 30000 });
        if (started !== generation || signal.aborted || !selectVideo(get(), playlistId, videoId)) return { cancelled: true };
        const video = response.data?.data?.videosList?.find((item) => videoIdOf(item) === videoId);
        const raw = video && { ...video, noteContent: video.noteContent === null && video.noteRevision === 0 ? [] : video.noteContent };
        if (!validNoteResponse(raw)) throw new Error('Video note response unavailable');
        const data = noteFields(raw);
        get().updateVideoNote(playlistId, videoId, data.noteContent, data);
        return { success: true, data };
      } catch (error) {
        if (started !== generation || signal.aborted) return { cancelled: true };
        return { success: false, message: getMessage(error, 'Could not load the latest note. Your draft is still here.') };
      } finally { requests.delete(controller); noteRequests.delete(controller); }
    },
    updateVideoNote(playlistId, videoId, noteContent, metadata = {}) {
      const video = selectVideo(get(), playlistId, videoId);
      if (!video) return;
      const data = noteFields({ ...video, ...metadata, noteContent, wordCount: metadata.wordCount ?? inspectNote(noteContent).words });
      if (data.noteRevision < (video.noteRevision ?? 0)) return noteFields(video);
      videoEdits.record(playlistId, videoId, 'noteContent');
      set((state) => ({ videosByKey: { ...state.videosByKey, [videoKey(playlistId, videoId)]: { ...video, ...data } } }));
      return data;
    },
    flushCompletions: () => completionQueue.flushAll(),
    resetSession, restoreSelection, migrateLegacySelection,
  }));
  return store;
}
