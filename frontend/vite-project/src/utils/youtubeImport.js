import { MAX_YOUTUBE_INPUT_LENGTH } from "./youtubeInput.js";

export const MAX_IMPORT_LINKS = 50;
export const MAX_IMPORT_DRAFT = (MAX_YOUTUBE_INPUT_LENGTH + 1) * MAX_IMPORT_LINKS;

const hosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const videoId = /^[A-Za-z0-9_-]{11}$/;
const playlistId = /^[A-Za-z0-9_-]{2,128}$/;

export function classifyImportLink(raw) {
  if (raw.length > MAX_YOUTUBE_INPUT_LENGTH || /[\p{Cc}\\]/u.test(raw) || !/^https?:\/\//i.test(raw)) return [];
  let url;
  try { url = new URL(raw); } catch { return []; }
  if (url.username || url.password || url.port) return [];
  if (url.hostname === "youtu.be") {
    const id = url.pathname.slice(1);
    return videoId.test(id) ? [{ kind: "video", id }] : [];
  }
  if (!hosts.has(url.hostname)) return [];
  if (url.pathname.startsWith("/shorts/")) {
    const id = url.pathname.slice(8);
    return videoId.test(id) ? [{ kind: "video", id }] : [];
  }
  if (url.pathname !== "/watch" && url.pathname !== "/playlist") return [];
  const videos = url.pathname === "/watch" ? url.searchParams.getAll("v") : [];
  const lists = url.searchParams.getAll("list");
  if (videos.length > 1 || lists.length > 1 ||
      (videos.length && !videoId.test(videos[0])) || (lists.length && !playlistId.test(lists[0]))) return [];
  return [
    ...videos.map(id => ({ kind: "video", id })),
    ...lists.map(id => ({ kind: "playlist", id })),
  ];
}

export function stageImport(text, overrides = {}) {
  const tokens = text.match(/[^\s,]+/gu) ?? [];
  const seen = new Set();
  const exact = new Set();
  let duplicates = 0;
  const entries = [];
  for (const raw of tokens.slice(0, MAX_IMPORT_LINKS)) {
    if (exact.has(raw)) { duplicates++; continue; }
    exact.add(raw);
    const options = classifyImportLink(raw);
    const selected = options.find(option => option.kind === overrides[raw]) ?? options[0];
    const key = selected && `${selected.kind}:${selected.id}`;
    const duplicate = Boolean(key && seen.has(key));
    if (duplicate) duplicates++;
    if (key) seen.add(key);
    if (!duplicate || options.length > 1) entries.push({ raw, options, selected, key, duplicate });
  }
  return { entries, duplicates, overflow: tokens.length > MAX_IMPORT_LINKS };
}

export function importIssue(error) {
  const status = error.response?.status;
  const body = error.response?.data;
  const reasons = [body?.code, body?.error?.code, body?.reason, body?.message, ...(
    Array.isArray(body?.error?.errors) ? body.error.errors.map(item => item?.reason) : [])].filter(Boolean).join(" ");
  if ((status === 403 || status === 429) && /quota[_\s-]*(?:exceeded|exhausted)/i.test(reasons)) {
    return { state: "quota", message: typeof body?.message === "string" && /daily quota exhausted/i.test(body.message)
      ? body.message : "YouTube’s daily quota is exhausted. Try again after it resets.", retry: false };
  }
  if (status === 404) return { state: "unavailable", message: "Unavailable or not accessible.", retry: false };
  const retry = !status || status === 408 || status === 409 || status === 429 || status >= 500;
  const after = error.response?.headers?.["retry-after"];
  return { state: "failed", retry, pause: status === 429, message: status === 429
    ? `Too many requests. ${after && /^\d+$/.test(after) ? `Try again in ${after}s.` : "Wait a moment before retrying."}`
    : retry ? "Couldn’t finish the request. You can retry this item." : "This item couldn’t be imported." };
}
