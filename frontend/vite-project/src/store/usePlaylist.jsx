import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { playlistStore } from './playlistStore.js';
import { useAuth } from './useAuth.jsx';
import { getVideoResumeSnapshot, subscribeVideoResume } from '../utils/videoResume.js';
import { summarizePlaylistTime } from '../utils/playlistTime.js';
import { EMPTY_IDS, selectFilteredVideoIds, selectSearchResults, selectVideo, selectVideoNavigation } from './playlistSelectors.js';

export function usePlaylistStore(selector) {
  return useStore(playlistStore, selector);
}
export function usePlaylistList() {
  const ids = usePlaylistStore(state => state.playlistIds);
  const titles = usePlaylistStore(useShallow(state => state.playlistIds.map(id => state.playlistsById[id]?.title)));
  return ids.map((id, index) => ({ id, title: titles[index] }));
}
export function usePlaylistVideo(playlistId, videoId) {
  return usePlaylistStore((state) => selectVideo(state, playlistId, videoId));
}
export function useLoadedVideoCount(playlistId) {
  return usePlaylistStore((state) => state.videoIdsByPlaylist[playlistId]?.length ?? 0);
}
export function useVideoNavigation(playlistId, videoId) {
  return usePlaylistStore(useShallow((state) => selectVideoNavigation(state, playlistId, videoId)));
}
function subscribeFilteredVideos(listener) {
  const unsubscribePlaylist = playlistStore.subscribe(listener);
  const unsubscribeResume = subscribeVideoResume(listener);
  return () => { unsubscribePlaylist(); unsubscribeResume(); };
}
export function useFilteredVideoIds(playlistId) {
  const { user } = useAuth();
  const userId = user?._id || user?.id || user?.email;
  const readIds = useShallow(() => {
    const state = playlistStore.getState();
    const entries = state.filter === 'inprogress' || state.filter === 'unwatched'
      ? JSON.parse(getVideoResumeSnapshot(userId)) : EMPTY_IDS;
    return selectFilteredVideoIds(state, playlistId, entries);
  });
  return useSyncExternalStore(subscribeFilteredVideos, readIds, () => EMPTY_IDS);
}
export function useSearchResults() {
  return usePlaylistStore(useShallow(selectSearchResults));
}
export function usePlaylistTitle(playlistId) {
  return usePlaylistStore((state) => state.playlistsById[playlistId]?.title);
}
export function usePlaylistTime(playlistId) {
  return usePlaylistStore(useShallow(state => {
    const ids = state.videoIdsByPlaylist[playlistId];
    return summarizePlaylistTime(ids?.map(id => selectVideo(state, playlistId, id)));
  }));
}
export function usePlaylistSyncState(playlistId) {
  return usePlaylistStore((state) => state.videoStates[playlistId]);
}
