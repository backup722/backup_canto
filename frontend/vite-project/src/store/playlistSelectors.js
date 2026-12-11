import { normalizeResumeSeconds } from '../utils/videoResume.js';

export const EMPTY_IDS = Object.freeze([]);
export const playlistKey = (playlist) => playlist.youtubePlaylistId || playlist.id;
export const videoIdOf = (video) => video.youtubeVideoId || video.videoId || video.id;
export const videoKey = (playlistId, videoId) => JSON.stringify([playlistId, videoId]);
export const selectVideo = (state, playlistId, videoId) => state.videosByKey[videoKey(playlistId, videoId)];
export const selectVideoIds = (state, playlistId) => state.videoIdsByPlaylist[playlistId] || EMPTY_IDS;
export function selectVideoNavigation(state, playlistId, videoId) {
  const ordered = selectVideoIds(state, playlistId)
    .map((id, index) => ({ id, index, video: selectVideo(state, playlistId, id) }))
    .filter(({ video }) => video && !video.isExcluded && !video.isUnavailable)
    .sort((a, b) => {
      const first = Number.isFinite(a.video.orderIndex) ? a.video.orderIndex : Infinity;
      const second = Number.isFinite(b.video.orderIndex) ? b.video.orderIndex : Infinity;
      return first - second || a.index - b.index;
    });
  const index = ordered.findIndex(({ id }) => id === videoId);
  return {
    previousVideoId: index > 0 ? ordered[index - 1].id : null,
    nextVideoId: index >= 0 ? ordered[index + 1]?.id ?? null : null,
  };
}
export function selectFilteredVideoIds(state, playlistId, resumeEntries = []) {
  const ids = selectVideoIds(state, playlistId);
  if (state.filter === 'all') return ids;
  return ids.filter((id) => {
    const video = selectVideo(state, playlistId, id);
    if (video.isExcluded || video.isUnavailable) return false;
    const completed = video.isCompleted ?? video.completed;
    const saved = resumeEntries.find((entry) => entry.id === videoKey(playlistId, id));
    const progress = normalizeResumeSeconds(saved?.seconds, video.duration);
    if (state.filter === 'unwatched') return !completed && progress === 0;
    if (state.filter === 'inprogress') return !completed && progress > 0;
    return state.filter === 'completed' ? Boolean(completed) : true;
  });
}
export function selectSearchResults(state) {
  const query = state.searchQuery.toLowerCase().trim();
  if (!query) return EMPTY_IDS;
  const results = [];
  for (const playlistId of state.playlistIds) {
    const playlistMatches = state.playlistsById[playlistId].title?.toLowerCase().includes(query);
    for (const videoId of selectVideoIds(state, playlistId)) {
      const key = videoKey(playlistId, videoId);
      if (playlistMatches || state.videosByKey[key].title?.toLowerCase().includes(query)) results.push(key);
    }
  }
  return results;
}

