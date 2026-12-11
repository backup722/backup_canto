import { createSegmentPlayback } from './segmentPlayback.js';

const apiLoads = new WeakMap();

export function loadYouTubeAPI(win = window, doc = document) {
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (apiLoads.has(win)) return apiLoads.get(win);
  const promise = new Promise((resolve, reject) => {
    const previous = win.onYouTubeIframeAPIReady;
    const script = doc.createElement('script');
    let timer;
    const cleanup = () => {
      win.clearTimeout(timer);
      script.onerror = null;
      if (win.onYouTubeIframeAPIReady === ready) win.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      apiLoads.delete(win);
      reject(new Error('YouTube player could not load. Please retry or open it on YouTube.'));
    };
    const ready = () => {
      cleanup();
      try { previous?.(); } catch { }
      if (win.YT?.Player) resolve(win.YT);
      else fail();
    };
    win.onYouTubeIframeAPIReady = ready;
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.dataset.studyYoutubeApi = 'true';
    script.onerror = fail;
    timer = win.setTimeout(fail, 20000);
    doc.head.appendChild(script);
  });
  apiLoads.set(win, promise);
  return promise;
}

const isRate = (value) => Number.isFinite(value) && value > 0;

export function createPlaybackSession({ save, clear, onPlay, onPause, onEnded, onReady, onError, onRate, onControlsChange, onSegment, coverage,
  win = window, doc = document }) {
  let player;
  let timer;
  let disposed = false;
  let ended = false;
  let hasPlayback = false;
  let hasPlayed = false;
  let lastState;
  let ready = false;
  let failed = false;
  let actual = null;
  let requested = null;
  let rateTimer;
  let coverageTimer;
  let message = '';
  const read = (method) => {
    try { return ready ? player?.[method]?.() : undefined; } catch { return undefined; }
  };
  const command = (method, ...args) => {
    if (!ready || typeof player?.[method] !== 'function') return false;
    try { player[method](...args); return true; } catch { return false; }
  };
  const readPosition = () => {
    if (!ready) return null;
    const state = read('getPlayerState');
    const seconds = read('getCurrentTime');
    const duration = read('getDuration');
    return {
      state,
      seconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : null,
      duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    };
  };
  const readControls = () => {
    const position = readPosition();
    if (!position) return null;
    const { state, seconds, duration } = position;
    const stable = state === 1 || state === 2 || state === 5;
    return { ...position,
      canToggle: stable && typeof player?.[state === 1 ? 'pauseVideo' : 'playVideo'] === 'function',
      canSeek: stable && typeof player?.seekTo === 'function' && seconds !== null && duration !== null,
    };
  };
  const movePlayhead = seconds => {
    if (!ready || !Number.isFinite(seconds) || seconds < 0) return false;
    coverage?.reset();
    return command('seekTo', seconds, true);
  };
  const segments = onSegment && createSegmentPlayback({ read: readPosition, readRate: () => actual,
    seek: movePlayhead, play: () => command('playVideo'), pause: () => command('pauseVideo'), report: onSegment, win });
  const seekTo = seconds => {
    segments?.stop('Clip stopped after a seek.');
    return movePlayhead(seconds);
  };
  const getAvailablePlaybackRates = () => {
    const rates = read('getAvailablePlaybackRates');
    return Array.isArray(rates) ? [...new Set(rates.filter(isRate))].sort((a, b) => a - b) : [];
  };
  const publishRate = () => onRate?.({
    actual, rates: getAvailablePlaybackRates(), message,
    canChange: ready && typeof player?.setPlaybackRate === 'function',
  });
  const finishRate = (nextMessage = '') => {
    if (rateTimer !== undefined) win.clearTimeout(rateTimer);
    rateTimer = undefined;
    requested = null;
    message = nextMessage;
  };
  const resetRate = () => {
    const current = read('getPlaybackRate');
    actual = isRate(current) ? current : null;
    finishRate();
  };
  const stopTimer = () => { if (timer !== undefined) win.clearInterval(timer); timer = undefined; };
  const checkpoint = () => {
    if (disposed || failed || ended || !hasPlayback || !player) return;
    try {
      const seconds = player.getCurrentTime?.();
      const duration = player.getDuration?.();
      if (Number.isFinite(seconds) && seconds >= 0 && (hasPlayed || seconds > 0)) save(seconds, duration);
    } catch { }
  };
  const stopCoverage = () => {
    if (!coverage) return;
    if (coverageTimer !== undefined) win.clearInterval(coverageTimer);
    coverageTimer = undefined;
    coverage.reset();
    coverage.flush();
  };
  const startCoverage = () => {
    if (!coverage || !ready || lastState !== 1 || doc.visibilityState !== 'visible' || coverageTimer !== undefined) return;
    coverageTimer = win.setInterval(() => {
      if (!ready || lastState !== 1 || doc.visibilityState !== 'visible') return;
      coverage.observe({
        seconds: read('getCurrentTime'), duration: read('getDuration'), rate: actual, at: win.performance.now(),
      });
    }, 1000);
  };
  const state = (event) => {
    if (disposed || failed) return;
    if (ready && (event.data === -1 || event.data === 5)) {
      resetRate();
      publishRate();
    }
    if (event.data === lastState) return;
    lastState = event.data;
    if (ready && onControlsChange) onControlsChange(readControls());
    stopTimer();
    stopCoverage();
    if (event.data === 1) {
      ended = false;
      hasPlayback = true;
      hasPlayed = true;
      timer = win.setInterval(checkpoint, 5000);
      startCoverage();
      if (ready) publishRate();
      onPlay?.();
    } else if (event.data === 2) {
      segments?.stop();
      hasPlayback = true;
      checkpoint();
      onPause?.();
    } else if (event.data === 0) {
      if (segments?.onNaturalEnd()) return;
      ended = true;
      clear();
      onEnded?.();
    }
  };
  const visibility = () => {
    if (doc.visibilityState === 'hidden') {
      segments?.stop('Clip stopped when the tab was hidden.');
      checkpoint();
      stopCoverage();
    } else startCoverage();
  };
  const pageHide = () => {
    segments?.stop();
    checkpoint();
    stopCoverage();
  };
  const pageShow = () => startCoverage();
  const stopObserving = () => {
    stopTimer();
    stopCoverage();
    doc.removeEventListener('visibilitychange', visibility);
    win.removeEventListener('pagehide', pageHide);
    if (coverage) win.removeEventListener('pageshow', pageShow);
  };
  doc.addEventListener('visibilitychange', visibility);
  win.addEventListener('pagehide', pageHide);
  if (coverage) win.addEventListener('pageshow', pageShow);
  return {
    events: {
      onReady(event) {
        if (disposed || failed || ready) return;
        player = event.target;
        ready = true;
        resetRate();
        try { state({ data: player.getPlayerState() }); } catch { }
        publishRate();
        startCoverage();
        if (onControlsChange) onControlsChange(readControls());
        onReady?.();
      },
      onStateChange: state,
      onPlaybackRateChange(event) {
        if (!ready || !isRate(event.data)) return;
        if (event.data !== actual) coverage?.reset();
        actual = event.data;
        if (requested === actual || requested === null) finishRate();
        publishRate();
      },
      onError(event) {
        if (disposed || failed) return;
        segments?.stop();
        checkpoint();
        stopObserving();
        ready = false;
        failed = true;
        resetRate();
        publishRate();
        onControlsChange?.(null);
        onError?.(event.data);
      },
    },
    getAvailablePlaybackRates,
    getPlaybackRate: () => actual,
    setPlaybackRate(rate) {
      if (!getAvailablePlaybackRates().includes(rate) || rate === actual || rate === requested) return false;
      finishRate('Waiting for YouTube to confirm…');
      requested = rate;
      rateTimer = win.setTimeout(() => {
        finishRate('YouTube did not confirm the speed change.');
        publishRate();
      }, 2000);
      const sent = command('setPlaybackRate', rate);
      if (!sent) finishRate('This playback speed is unavailable.');
      publishRate();
      return sent;
    },
    readControls,
    readPosition,
    play: () => command('playVideo'),
    pause() { segments?.stop(); return command('pauseVideo'); },
    seekTo,
    playSegment: (range, loop) => doc.visibilityState === 'visible' && Boolean(segments?.start(range, loop)),
    stopSegment() { segments?.stop(); },
    seekWithinDuration(seconds) {
      const position = readPosition();
      return (position?.state === 1 || position?.state === 2) &&
        position.duration !== null && Number.isFinite(seconds) && seconds >= 0 && seconds < position.duration && seekTo(seconds);
    },
    attach(instance) { player = instance; },
    dispose() {
      if (disposed) return;
      segments?.stop();
      checkpoint();
      disposed = true;
      ready = false;
      resetRate();
      stopObserving();
      coverage?.dispose();
      try { player?.destroy(); } catch { }
      player = undefined;
    },
  };
}
