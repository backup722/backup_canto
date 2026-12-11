export const MAX_YOUTUBE_INPUT_LENGTH = 2048;
const MAX_PLAYLIST_ID_LENGTH = 128;
const playlistIdPattern = new RegExp(`^[A-Za-z0-9_-]{2,${MAX_PLAYLIST_ID_LENGTH}}$`);
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

function boundedInput(value) {
  if (value.length > MAX_YOUTUBE_INPUT_LENGTH) return null;
  const trimmed = value.trim();
  if (!trimmed || /[\s\p{Cc}\\]/u.test(trimmed)) return null;
  return trimmed;
}

function parseUrl(value) {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port) return null;
    return url;
  } catch { return null; }
}

function parsePlaylistId(value) {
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

function parseVideoId(value) {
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

export const PLAYLIST_INPUT_HELP = 'Paste a YouTube playlist link or ID. Maximum 2,048 characters (UTF-16 units), including surrounding spaces.';
export const VIDEO_INPUT_HELP = 'Paste a YouTube watch, short link, or Shorts URL. Maximum 2,048 characters (UTF-16 units).';

function inputError(value, kind, parse) {
  if (typeof value !== 'string' || !value.trim()) return `Enter a YouTube ${kind} link or ID.`;
  if (value.length > MAX_YOUTUBE_INPUT_LENGTH) return `${kind === 'video' ? 'Video' : 'Playlist'} input is too long. Use 2,048 characters (UTF-16 units) or fewer.`;
  return parse(value) ? '' : `Enter a valid YouTube ${kind} link or ID.`;
}

export const getPlaylistInputError = value => inputError(value, 'playlist', parsePlaylistId);
export const getVideoInputError = value => inputError(value, 'video', parseVideoId);
