export const playlistPath = id => `/home/playlists/${encodeURIComponent(id)}`;
export const savedVideoPath = id => `/saved-videos/${encodeURIComponent(id)}`;

export const watchPath = (id, playlistId) => `/watch/${encodeURIComponent(id)}${playlistId ? `?playlist=${encodeURIComponent(playlistId)}` : ""}`;
