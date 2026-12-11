export const baseURL = import.meta.env?.VITE_BASE_BACKEND_URL;

const SummaryApi = {
  fetchPlaylistDB: {
    url: "/api/playlists/fetchPlaylistDB",
    method: "GET",
  },
  fetchPlaylistInfo: {
    url: "/api/playlists/fetchPlaylistInfo",
    method: "POST",
  },
  deletePlaylist: {
    url: "/api/playlists/delete-playlist",
    method: "PATCH",
  },
  undoDeletePlaylist: {
    url: "/api/playlists/undo-delete-playlist",
    method: "PATCH",
  },
  fetchVideos: { url: "/api/video/playlist", method: "GET" },
  syncVideos: { url: "/api/video/playlist", method: "POST" },
  toggleVideoStatus: {
    url: "/api/video",
    method: "PATCH",
  },
  deleteVideo: { url: "/api/video/exclusion", method: "PATCH" },
  saveNote: {
    url: "/api/note",
    method: "POST",
  },
};

export default SummaryApi;
