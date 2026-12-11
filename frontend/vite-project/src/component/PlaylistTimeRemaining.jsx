import { formatDuration } from "../utils/format";
import { useId, useState } from 'react';
import { adjustedSeconds, formatTimeEstimate, parsePlaybackSpeed, PLAYBACK_PRESETS } from '../utils/playlistTime';

function lowerBound(seconds) {
  if (!(seconds > 0)) return 'Time unavailable';
  if (seconds < 60) return 'Some duration known';
  return `At least ${formatTimeEstimate(Math.floor(seconds / 60) * 60)}`;
}

export default function PlaylistTimeRemaining({ summary }) {
  const [speed, setSpeed] = useState(1);
  const [custom, setCustom] = useState('1');
  const [editingCustom, setEditingCustom] = useState(false);
  const id = useId();
  const invalid = editingCustom && parsePlaybackSpeed(custom) === null;
  const applySpeed = (event) => {
    event.preventDefault();
    setEditingCustom(true);
    const parsed = parsePlaybackSpeed(custom);
    if (parsed !== null) setSpeed(parsed);
  };
  const complete = summary.band === 'complete';
  const empty = summary.loaded && summary.count === 0;
  const estimate = adjustedSeconds(summary.remainingSeconds, speed);
  const remaining = !summary.loaded ? 'Loading…' : empty ? 'No eligible videos'
    : summary.unknownRemainingCount ? lowerBound(estimate) : formatDuration(Math.round(estimate));
  const percentLabel = summary.remainingPercent === null ? (complete ? 'All eligible videos marked complete' : 'Percentage unavailable')
    : complete ? '0% remaining · complete'
      : summary.remainingPercent > 0 && summary.remainingPercent < 0.1 ? 'Under 0.1% of duration remaining at 1×'
        : summary.remainingPercent > 99.9 && summary.remainingPercent < 100 ? 'Over 99.9% of duration remaining at 1×'
          : `${Number(summary.remainingPercent.toFixed(1))}% of duration remaining at 1×`;
  const originalTotal = summary.unknownCount ? lowerBound(summary.totalSeconds) : formatDuration(Math.round(summary.totalSeconds));

  return (
    <section className="playlist-time" aria-labelledby={`${id}-title`} data-time-band={summary.band}>
      <h3 className="playlist-time__title" id={`${id}-title`}>Estimated time remaining</h3>
      <div className="playlist-time__numbers" aria-live="polite" aria-atomic="true">
        <div><p className="playlist-time__value">{remaining}</p><p className="playlist-time__muted playlist-time__speed">{complete ? 'All videos marked complete' : `Time remaining at ${speed}×`}</p></div>
        <div className="playlist-time__original"><p>{summary.loaded && !empty ? originalTotal : '—'}</p><p className="playlist-time__muted">Original total · 1×</p></div>
      </div>
      <div className="playlist-time__status"><span>{!summary.loaded ? 'Waiting for video durations' : empty ? 'Add videos to estimate your time' : percentLabel}</span>
      </div>
      <div className="playlist-time__track" role="progressbar" aria-label="Playlist time remaining at 1×"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={summary.remainingPercent ?? undefined}
        aria-valuetext={!summary.loaded ? 'Loading video durations' : empty ? 'No videos' : percentLabel}>
        <div className="playlist-time__fill" style={{ transform: `scaleX(${(summary.remainingPercent ?? 0) / 100})` }} />
      </div>
      <div className="playlist-time__controls">
        <div className="playlist-time__presets" role="group" aria-label="Time estimate speed presets">
          {PLAYBACK_PRESETS.map((preset) => <button key={preset} type="button" aria-pressed={speed === preset}
            onClick={() => { setSpeed(preset); setCustom(String(preset)); setEditingCustom(false); }}>{preset}×</button>)}
        </div>
        <form className="playlist-time__custom" onSubmit={applySpeed} noValidate>
          <label htmlFor={`${id}-speed`}>Custom speed</label>
          <div className="playlist-time__input-group">
            <span className="playlist-time__input-wrap">
              <input id={`${id}-speed`} type="number" inputMode="decimal" min="0.25" max="8" step="any"
                placeholder="2.75" value={custom} aria-invalid={invalid} aria-describedby={`${id}-speed-help`}
                onChange={(event) => { setCustom(event.target.value); setEditingCustom(true); }} />
              <span aria-hidden="true">×</span>
            </span>
            <button type="submit" className="playlist-time__apply">Apply</button>
          </div>
        </form>
      </div>
      <p className={`playlist-time__hint${invalid ? ' playlist-time__hint--error' : ''}`} id={`${id}-speed-help`}>
        {invalid ? `Enter a speed from 0.25× to 8×. Still using ${speed}×.` : 'Custom: 0.25×–8×. This changes the estimate, not YouTube playback.'}
      </p>
      {summary.unknownCount > 0 && <p className="playlist-time__hint">{summary.unknownCount} video{summary.unknownCount === 1 ? ' has' : 's have'} no known duration. {summary.unknownRemainingCount ? 'Remaining time is an approximate minimum from known durations.' : 'Original total includes known durations only.'}</p>}
    </section>
  );
}
