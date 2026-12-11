export const pomodoroKey = (userId, version = 2) =>
  userId ? `canto-tempo:v${version}:${encodeURIComponent(String(userId))}` : null;

export function createPomodoroCoordinator(locks, key) {
  if (!key || typeof locks?.request !== 'function') return null;
  let controller = new AbortController();
  return {
    async run(commit, onLockFailure) {
      const { signal } = controller;
      let acquired = false;
      try {
        return await locks.request(key, { mode: 'exclusive', signal }, () => {
          if (signal.aborted) return;
          acquired = true;
          return commit();
        });
      } catch {
        if (!signal.aborted && !acquired) return onLockFailure();
      }
    },
    cancel() {
      controller.abort();
      controller = new AbortController();
    }
  };
}
