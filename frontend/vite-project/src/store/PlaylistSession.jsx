import { useEffect } from 'react';
import { playlistStore } from './playlistStore.js';

export function PlaylistSession({ children }) {
  useEffect(() => {
    const flush = () => { void playlistStore.getState().flushCompletions(); };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      playlistStore.getState().cancelAllVideoLoads();
      flush();
    };
  }, []);
  return children;
}
