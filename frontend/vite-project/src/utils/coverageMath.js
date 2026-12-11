export const COVERAGE_RANGE_LIMIT = 64;
export const COVERAGE_MAX_SECONDS = Number.MAX_SAFE_INTEGER / 1000;

export function coverageId(value) {
  if (Number.isSafeInteger(value)) return String(value);
  return typeof value === 'string' && value.trim() && value.length <= 256 ? value : null;
}

function validRange(range) {
  return Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) &&
    range[0] >= 0 && range[0] < range[1] && range[1] <= COVERAGE_MAX_SECONDS;
}

export function unionCoverage(ranges) {
  const sorted = ranges.filter(validRange).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [start, end] of sorted) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.length <= COVERAGE_RANGE_LIMIT ? merged : merged
    .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, COVERAGE_RANGE_LIMIT).sort((a, b) => a[0] - b[0]);
}

export function coverageSeconds(ranges, duration) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return ranges.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, duration) - start), 0);
}

export function summarizeCoverage(videos, byVideo) {
  let seconds = 0, duration = 0, unknown = 0;
  for (const video of videos) {
    if (!video || video.isExcluded || video.isUnavailable) continue;
    if (!Number.isFinite(video.duration) || video.duration <= 0) { unknown++; continue; }
    duration += video.duration;
    seconds += coverageSeconds(byVideo.get(String(video.id)) ?? [], video.duration);
  }
  return { seconds, duration, unknown };
}
