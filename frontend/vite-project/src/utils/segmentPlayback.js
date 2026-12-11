const SAMPLE_MS = 200;
const SEEK_ACK_MS = 2500;

export function createSegmentPlayback({ read, readRate, seek, play, pause, report, win }) {
  let active, timer, pending, previous;
  const stop = (message = '') => {
    if (!active) return;
    win.clearInterval(timer);
    active = pending = previous = undefined;
    report({ active: false, message });
  };
  const rewind = now => {
    if (pending !== undefined) return true;
    pending = now;
    previous = undefined;
    if (seek(active.start) && play()) return true;
    stop('The player could not seek to this clip.');
    return false;
  };
  const observe = () => {
    if (!active) return;
    const now = win.performance.now();
    const position = read();
    if (!position) { stop('The player is unavailable.'); return; }
    const { seconds, state } = position;
    if (pending !== undefined) {
      const landingEnd = Math.min(active.start + 0.75, (active.start + active.end) / 2);
      if (seconds !== null && seconds >= Math.max(0, active.start - 1) && seconds <= landingEnd) {
        if (state === 1) { pending = undefined; previous = { seconds, now }; }
      }
      if (pending !== undefined && now - pending >= SEEK_ACK_MS) stop('YouTube did not confirm the clip seek. Try again.');
      return;
    }
    if (state !== 1 || seconds === null) { previous = undefined; return; }
    if (previous) {
      const elapsed = (now - previous.now) / 1000;
      if (seconds < previous.seconds - 0.4 || seconds > previous.seconds + elapsed * (readRate() || 1) + 1) {
        stop('Clip stopped after a seek.');
        return;
      }
    }
    previous = { seconds, now };
    if (seconds < active.end) return;
    if (active.loop) rewind(now);
    else { stop('Clip finished.'); pause(); }
  };
  return {
    start({ id, startMs, endMs }, loop) {
      stop();
      const position = read();
      const start = startMs / 1000, end = endMs / 1000;
      if (!position?.duration || ![0, 1, 2, 3, 5].includes(position.state) ||
          !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs ||
          end > position.duration) return false;
      active = { start, end, loop };
      if (!rewind(win.performance.now())) return false;
      timer = win.setInterval(observe, SAMPLE_MS);
      report({ active: true, id, loop, message: loop ? 'Looping clip. Timing is approximate.' : 'Playing clip. Timing is approximate.' });
      return true;
    },
    stop,
    onNaturalEnd() {
      if (!active?.loop) { stop(); return false; }
      rewind(win.performance.now());
      return true;
    },
  };
}
