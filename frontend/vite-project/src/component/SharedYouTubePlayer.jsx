import Icon from "./Icon";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import VideoClipControls from "./VideoClipControls";
import PlaylistPlayerControls from "./PlaylistPlayerControls";
import LiteYouTubeEmbed from "react-lite-youtube-embed";
import "react-lite-youtube-embed/dist/LiteYouTubeEmbed.css";
import {
  readVideoResume,
  saveVideoResume,
  clearVideoResume,
} from "../utils/videoResume";
import { createPlaybackCoverage } from "../utils/playbackCoverage";
import { createPlaybackSession, loadYouTubeAPI } from "../utils/youtubePlayer";

function PlayerSession({
  userId,
  playlistId,
  videoId,
  title,
  duration,
  playlistControls,
  coverageOwner,
  onEnded,
  onPlay,
  onPause,
  onRetry,
  reviewTarget,
  onPlayClip,
}) {
  const iframeRef = useRef(null);
  const sessionRef = useRef(null);
  const rateStatusId = useId();
  const [speed, setSpeed] = useState(null);
  const [controls, setControls] = useState(null);
  const [coverage, setCoverage] = useState(null);
  const [ready, setReady] = useState(false);
  const [segment, setSegment] = useState(null);
  const [activated, setActivated] = useState(false);
  const [error, setError] = useState("");
  const [scope] = useState(() => ({ userId, playlistId, videoId, duration }));
  const [start] = useState(() => readVideoResume(scope));
  const [params] = useState(() => ({ start, playsinline: 1, rel: 0 }));
  const iframeAdded = useCallback(() => setActivated(true), []);
  const reportPlay = useEffectEvent(() => onPlay?.());
  const reportPause = useEffectEvent(() => onPause?.());
  const reportEnd = useEffectEvent(() => onEnded?.());

  useEffect(() => {
    if (!activated) return;
    let cancelled = false;
    let session;
    let readyTimer;
    loadYouTubeAPI()
      .then((YT) => {
        if (cancelled || !iframeRef.current?.isConnected) return;
        const observation =
          playlistControls && coverageOwner
            ? createPlaybackCoverage({
                scope: { ...scope, userId: coverageOwner },
              })
            : null;
        session = createPlaybackSession({
          coverage: observation,
          save: (seconds, actualDuration) =>
            saveVideoResume({
              ...scope,
              seconds,
              duration: actualDuration > 0 ? actualDuration : scope.duration,
            }),
          clear: () => clearVideoResume(scope),
          onPlay: () => reportPlay(),
          onPause: () => reportPause(),
          onEnded: () => reportEnd(),
          onRate: setSpeed,
          onSegment: setSegment,
          onControlsChange: playlistControls ? setControls : undefined,
          onReady: () => {
            window.clearTimeout(readyTimer);
            setError("");
            setReady(true);
          },
          onError: (code) => {
            window.clearTimeout(readyTimer);
            setReady(false);
            setError(
              `This video cannot play here${code ? ` (YouTube error ${code})` : ""}. Try again or open it on YouTube.`,
            );
          },
        });
        readyTimer = window.setTimeout(() => {
          if (!cancelled)
            setError(
              "YouTube is taking too long to respond. Try again or open it on YouTube.",
            );
        }, 20000);
        session.attach(
          new YT.Player(iframeRef.current, {
            host: "https://www.youtube-nocookie.com",
            events: session.events,
          }),
        );
        sessionRef.current = session;
        setCoverage(observation);
      })
      .catch(() => {
        window.clearTimeout(readyTimer);
        session?.dispose();
        if (!cancelled) {
          setSpeed(null);
          setError(
            "The YouTube player could not load. Try again or open it on YouTube.",
          );
        }
      });
    return () => {
      cancelled = true;
      sessionRef.current = null;
      window.clearTimeout(readyTimer);
      session?.dispose();
    };
  }, [activated, scope, playlistControls, coverageOwner]);

  const actualSpeed = speed?.actual ?? "";
  const externalUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${start ? `&t=${start}s` : ""}`;
  const clips = (
    <VideoClipControls
      scope={scope}
      duration={duration}
      sessionRef={sessionRef}
      ready={ready && !error}
      segment={segment}
      onPlayClip={onPlayClip}
      inDesk={reviewTarget !== undefined}
    />
  );
  return (
    <div className="shared-youtube-player">
      <LiteYouTubeEmbed
        ref={iframeRef}
        id={videoId}
        title={title || "Study video"}
        poster="maxresdefault"
        cookie={false}
        adNetwork={false}
        enableJsApi
        autoplay={false}
        alwaysLoadIframe={false}
        lazyLoad
        hideButtonOnActivate
        focusOnLoad
        referrerPolicy="strict-origin-when-cross-origin"
        params={params}
        onIframeAdded={iframeAdded}
      />
      {start > 0 && !activated && (
        <p className="player-resume-hint">
          Resume from {Math.floor(start / 60)}:
          {String(start % 60).padStart(2, "0")}. Saved on this device.
        </p>
      )}
      {error && (
        <div className="player-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-ghost" onClick={onRetry}>
            Retry player
          </button>
        </div>
      )}
      <div className="player-speed">
        <label>
          Playback speed
          <select
            aria-label="Playback speed"
            aria-describedby={rateStatusId}
            value={actualSpeed}
            disabled={
              !!error ||
              !speed?.canChange ||
              speed.rates.length < 2 ||
              actualSpeed === ""
            }
            onChange={(event) =>
              sessionRef.current?.setPlaybackRate(Number(event.target.value))
            }
          >
            {!speed?.rates.includes(actualSpeed) && (
              <option value={actualSpeed} disabled>
                {actualSpeed === "" ? "—" : `${actualSpeed}×`}
              </option>
            )}
            {speed?.rates.map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </select>
        </label>
        <span id={rateStatusId} role="status">
          {error
            ? "Playback speed unavailable."
            : !speed
              ? "Available after the player loads."
              : speed.message ||
                (!speed.canChange ||
                speed.rates.length < 2 ||
                actualSpeed === ""
                  ? "No other playback speeds available."
                  : "")}
        </span>
      </div>
      {playlistControls && !error && (
        <PlaylistPlayerControls
          sessionRef={sessionRef}
          snapshot={controls}
          coverage={coverage}
        />
      )}
      {reviewTarget === undefined
        ? clips
        : reviewTarget && createPortal(clips, reviewTarget)}
      <a
        className="player-external-link"
        href={externalUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open on YouTube <Icon name="open_in_new" className="size-4" />{" "}
        <span className="text-text-2">(opens in new tab)</span>
      </a>
    </div>
  );
}

export default function SharedYouTubePlayer(props) {
  const [attempt, setAttempt] = useState(0);
  const identity = JSON.stringify([
    props.userId,
    props.playlistId,
    props.videoId,
    attempt,
  ]);
  return (
    <PlayerSession
      key={identity}
      {...props}
      onRetry={() => setAttempt((value) => value + 1)}
    />
  );
}
