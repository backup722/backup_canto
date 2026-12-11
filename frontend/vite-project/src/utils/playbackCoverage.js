import { coverageId, COVERAGE_MAX_SECONDS, unionCoverage } from './coverageMath.js';
import { coverageStorage, subscribeCoverage } from './uniqueProgressStorage.js';

export function createPlaybackCoverage({ scope, repository = coverageStorage, now = Date.now }) {
  const valid = [scope?.userId, scope?.playlistId, scope?.videoId].every(coverageId);
  const listeners = new Set();
  let ranges = [], pending = [], previous;
  let lastWrite = now();
  let epoch, work, cleared = false;
  let status = valid && repository ? 'loading' : 'temporary';
  let current = { ranges, status };
  const publish = () => {
    if (current.ranges === ranges && current.status === status) return;
    current = { ranges, status };
    for (const listener of listeners) listener();
  };
  const invalidate = () => {
    ranges = [];
    pending = [];
    previous = undefined;
    cleared = true;
    status = 'cleared';
    publish();
  };
  const unsubscribe = valid && repository ? subscribeCoverage(event => {
    if (event.cleared && event.owner === coverageId(scope.userId)) invalidate();
  }) : undefined;

  const loaded = valid && repository ? repository.load(scope).then(result => {
    if (cleared) return;
    epoch = result.epoch;
    ranges = unionCoverage([...result.ranges, ...ranges]);
    status = 'ready';
    publish();
  }).catch(() => {
    if (!cleared) { status = 'temporary'; publish(); }
  }) : Promise.resolve();

  function flush() {
    if (cleared || !pending.length || status === 'temporary') return;
    if (work) return work.then(() => flush());
    work = loaded.then(async () => {
      if (cleared || status !== 'ready' || !pending.length) return;
      const batch = pending;
      pending = [];
      lastWrite = now();
      const saved = await repository.merge(scope, epoch, batch);
      if (cleared) return;
      if (!saved) { invalidate(); return; }
      ranges = unionCoverage([...saved, ...pending]);
      publish();
    }).catch(() => {
      if (!cleared) { status = 'temporary'; publish(); }
    }).finally(() => { work = undefined; });
    return work;
  }

  return {
    snapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() { previous = undefined; },
    observe({ seconds, duration, at, rate }) {
      if (cleared || !valid || ![seconds, duration, at, rate].every(Number.isFinite) ||
          seconds < 0 || seconds > duration || duration <= 0 || duration > COVERAGE_MAX_SECONDS || rate <= 0) {
        previous = undefined;
        return;
      }
      const last = previous;
      previous = { seconds, at, rate, duration };
      if (!last || last.rate !== rate || last.duration !== duration) return;
      const gap = (at - last.at) / 1000;
      const delta = seconds - last.seconds;
      if (gap <= 0 || gap > 2 || delta <= 0 || Math.abs(delta - rate * gap) > 0.25 ||
          ranges.some(([start, end]) => start <= last.seconds && end >= seconds)) return;
      const segment = [Math.floor(last.seconds * 1000) / 1000, Math.floor(seconds * 1000) / 1000];
      ranges = unionCoverage([...ranges, segment]);
      if (status !== 'temporary') pending = unionCoverage([...pending, segment]);
      if (now() - lastWrite >= 10000) flush();
      publish();
    },
    flush,
    dispose() {
      unsubscribe?.();
      void flush();
    },
  };
}

