export const MAX_YOUTUBE_INPUT_LENGTH = 2048;
export const MAX_PLAYLIST_ID_LENGTH = 128;
const playlistIdPattern = new RegExp(`^[A-Za-z0-9_-]{2,${MAX_PLAYLIST_ID_LENGTH}}$`);
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

function boundedInput(value: string): string | null {
  if (value.length > MAX_YOUTUBE_INPUT_LENGTH) return null;
  const trimmed = value.trim();
  if (!trimmed || /[\s\p{Cc}\\]/u.test(trimmed)) return null;
  return trimmed;
}

function parseUrl(value: string): URL | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port) return null;
    return url;
  } catch { return null; }
}

export function parsePlaylistId(value: string): string | null {
  const input = boundedInput(value);
  if (!input) return null;
  if (playlistIdPattern.test(input)) return input;
  const url = parseUrl(input);
  if (!url || !youtubeHosts.has(url.hostname) || !["/playlist", "/watch"].includes(url.pathname)) return null;
  if (url.pathname === "/watch" && url.searchParams.has("v")) return null;
  const ids = url.searchParams.getAll("list");
  const id = ids[0];
  return ids.length === 1 && id && playlistIdPattern.test(id) ? id : null;
}

export function parseVideoId(value: string): string | null {
  const input = boundedInput(value);
  if (!input) return null;
  if (videoIdPattern.test(input)) return input;
  const url = parseUrl(input);
  if (!url) return null;
  if (url.hostname === "youtu.be") {
    const id = url.pathname.slice(1);
    return videoIdPattern.test(id) ? id : null;
  }
  if (!youtubeHosts.has(url.hostname)) return null;
  if (url.pathname.startsWith("/shorts/")) {
    const id = url.pathname.slice(8);
    return videoIdPattern.test(id) ? id : null;
  }
  if (url.pathname !== "/watch") return null;
  const ids = url.searchParams.getAll("v");
  const id = ids[0];
  return ids.length === 1 && id && videoIdPattern.test(id) ? id : null;
}
