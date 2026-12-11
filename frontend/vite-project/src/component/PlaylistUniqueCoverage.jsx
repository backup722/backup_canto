import { useEffect, useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePlaylistStore } from '../store/usePlaylist';
import { EMPTY_IDS, selectVideo, videoIdOf } from '../store/playlistSelectors';
import { summarizeCoverage } from '../utils/coverageMath';
import { coverageStorage, subscribeCoverage } from '../utils/uniqueProgressStorage';

export default function PlaylistUniqueCoverage({ owner, playlistId }) {
  const title = useId();
  const videos = usePlaylistStore(useShallow(state => (state.videoIdsByPlaylist[playlistId] ?? EMPTY_IDS)
    .map(id => selectVideo(state, playlistId, id))));
  const [coverage, setCoverage] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [notice, setNotice] = useState('');
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let version = 0, disposed = false;
    const reload = async () => {
      const read = ++version;
      try {
        const result = await coverageStorage.playlist(owner, playlistId);
        if (!disposed && read === version) { setCoverage(result); setUnavailable(false); }
      } catch {
        if (!disposed && read === version) { setCoverage(null); setUnavailable(true); }
      }
    };
    const stop = subscribeCoverage(event => {
      if (event.owner === String(owner) && (event.cleared || event.playlist === playlistId)) void reload();
    });
    window.addEventListener('focus', reload);
    void reload();
    return () => { disposed = true; stop(); window.removeEventListener('focus', reload); };
  }, [owner, playlistId]);

  const clear = async () => {
    if (clearing || !window.confirm('Clear estimated playback coverage for all your playlists on this browser? Resume positions and marked completion stay unchanged.')) return;
    setClearing(true);
    try {
      const cleared = await coverageStorage.clear(owner);
      setNotice(cleared ? 'Playback coverage cleared.' : 'Playback coverage cleared. The old local storage copy could not be removed.');
    } catch {
      setNotice('Could not clear playback coverage. Check this browser’s storage settings and try again.');
    } finally { setClearing(false); }
  };

  const stats = coverage ? summarizeCoverage(videos.map(video => video && {
    id: videoIdOf(video), duration: video.duration, isExcluded: video.isExcluded, isUnavailable: video.isUnavailable,
  }), coverage) : null;
  const percentage = stats?.duration ? Math.floor(stats.seconds / stats.duration * 1000) / 10 : null;

  return <section className="playlist-coverage" aria-labelledby={title}>
    <h3 id={title}>Estimated unique playback</h3>
    <p>{unavailable ? 'Browser storage is unavailable. Active-video estimates may be temporary.' :
      !stats ? 'Loading local playback coverage…' : percentage === null ? 'No known eligible duration' :
        `${percentage}% of ${stats.unknown ? 'known durations' : 'eligible video time'} observed`}</p>
    {Boolean(stats?.unknown) && <p>{stats.unknown} eligible {stats.unknown === 1 ? 'video has' : 'videos have'} unknown duration.</p>}
    <p>This browser only. Older coverage is pruned. Separate from marked completion.</p>
    <button type="button" disabled={clearing} className="control text-danger hover:bg-danger-soft" onClick={() => void clear()}>Clear playback coverage on this browser</button>
    <p role="status">{notice}</p>
  </section>;
}
