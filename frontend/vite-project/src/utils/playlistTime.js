export const MIN_PLAYBACK_SPEED = 0.25;
export const MAX_PLAYBACK_SPEED = 8;
export const PLAYBACK_PRESETS = Object.freeze([1, 1.25, 1.5, 1.75, 2, 2.25, 2.5]);

export function parsePlaybackSpeed(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  if (typeof input === 'string' && !input.trim()) return null;
  const value = Number(input);
  return Number.isFinite(value) && value >= MIN_PLAYBACK_SPEED && value <= MAX_PLAYBACK_SPEED ? value : null;
}

export function remainingTimeBand(percent) {
  if (!Number.isFinite(percent)) return 'unknown';
  if (percent <= 0) return 'complete';
  if (percent <= 25) return 'quarter';
  if (percent <= 50) return 'half';
  if (percent <= 75) return 'three-quarter';
  return 'full';
}

export function summarizePlaylistTime(videos) {
  if (!Array.isArray(videos)) return { loaded: false, count: 0, completedCount: 0, totalSeconds: 0,
    remainingSeconds: 0, unknownCount: 0, unknownRemainingCount: 0, remainingPercent: null, band: 'unknown' };
  videos = videos.filter((video) => video && !video.isExcluded && !video.isUnavailable);
  let totalSeconds = 0, remainingSeconds = 0, completedCount = 0, unknownCount = 0, unknownRemainingCount = 0;
  for (const video of videos) {
    const completed = Boolean(video?.isCompleted ?? video?.completed);
    if (completed) completedCount++;
    const duration = video?.duration;
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
      unknownCount++;
      if (!completed) unknownRemainingCount++;
      continue;
    }
    totalSeconds += duration;
    if (!completed) remainingSeconds += duration;
  }
  const complete = videos.length > 0 && completedCount === videos.length;
  const remainingPercent = unknownCount || totalSeconds === 0 ? null : remainingSeconds / totalSeconds * 100;
  return { loaded: true, count: videos.length, completedCount, totalSeconds, remainingSeconds,
    unknownCount, unknownRemainingCount, remainingPercent, band: complete ? 'complete' : remainingTimeBand(remainingPercent) };
}

export function adjustedSeconds(seconds, speed) {
  const validSpeed = parsePlaybackSpeed(speed);
  return validSpeed !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds / validSpeed : null;
}

export function formatTimeEstimate(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Unavailable';
  if (seconds === 0) return '0m';
  if (seconds < 60) return '<1m';
  const minutes = Math.ceil(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`;
}
