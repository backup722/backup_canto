import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import WatchStudio from "./WatchStudio";
import { watchPath } from "../routes/workspacePaths";
import AXIOS_INSTANCE from "../api/axiosInstance";
import { usePlaylistStore } from "../store/usePlaylist";
import {
  hasNote,
  NOTE_FORMAT_VERSION,
  noteFields,
} from "../utils/noteDocument";
import { noteSaveFailure, validNoteResponse } from "../utils/noteAutosave";
import { NoteEditorDialog } from "./NoteEditor";
import StudyTools from "./StudyTools";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import "./StudyPlayer.css";

const SharedYouTubePlayer = lazy(() => import("./SharedYouTubePlayer"));
const endpoint = "/api/video/standalone";

const StandalonePlayer = memo(function StandalonePlayer({
  owner,
  id,
  title,
  duration,
  close,
  openNotes,
  studio,
}) {
  const section = useRef(null);
  const docked = Boolean(studio);
  useEffect(() => {
    if (docked) return;
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [docked]);
  const Heading = studio ? "h1" : "h3";
  return (
    <Card
      as="section"
      ref={section}
      tabIndex={-1}
      className="study-player"
      aria-label={`Standalone player: ${title}`}
    >
      <div
        className={`study-player-heading ${docked ? "" : "standalone-player-heading"}`}
      >
        <Heading>{title}</Heading>
        <div className="study-player-actions">
          {studio?.completion}
          {studio ? (
            <StudyTools />
          ) : (
            <Button onClick={openNotes}>Edit notes</Button>
          )}
          {!studio && (
            <>
              <StudyTools />
              <Button onClick={close} aria-label="Close standalone player">
                Close
              </Button>
            </>
          )}
        </div>
      </div>
      <Suspense
        fallback={
          <p role="status" className="p-4">
            Opening study player…
          </p>
        }
      >
        <SharedYouTubePlayer
          userId={owner}
          playlistId="@standalone"
          videoId={id}
          title={title}
          duration={duration}
          reviewTarget={studio?.reviewTarget}
          onPlayClip={studio?.showWatch}
        />
      </Suspense>
    </Card>
  );
});

function StandaloneCompletion({ video, mark }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  async function complete() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await mark(video);
    if (result.cancelled) return;
    setSaving(false);
    if (!result.success) setError(result.message);
  }
  return (
    <>
      <Button
        disabled={saving}
        aria-label={`Mark ${video.title} as ${video.isCompleted ? "not completed" : "completed"}`}
        onClick={() => void complete()}
      >
        {saving
          ? "Saving…"
          : video.isCompleted
            ? "Mark incomplete"
            : "Mark completed"}
      </Button>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

const StandaloneVideoCard = memo(function StandaloneVideoCard({
  video,
  play,
  edit,
  mark,
}) {
  const notes = hasNote(video.noteContent);
  return (
    <li className="saved-video-row rounded-lg border border-border bg-surface-1 p-3">
      <h3 className="break-words font-medium">{video.title}</h3>
      <p className="mt-1 text-sm text-text-2" role="status">
        {video.isCompleted ? "Completed" : "Incomplete"}
        {notes ? " · Notes saved" : ""}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          aria-label={`Play ${video.title} in app`}
          onClick={(event) => play(video.youtubeVideoId, event.currentTarget)}
        >
          Play in app
        </Button>
        <Link
          className="control border border-control-border text-brand"
          to={watchPath(video.youtubeVideoId)}
          aria-label={`Open ${video.title} in Studio`}
        >
          Studio
        </Link>
        <Button
          aria-label={`${notes ? "Edit" : "Add"} notes for ${video.title}`}
          onClick={() => edit(video)}
        >
          {notes ? "Edit note" : "Add note"}
        </Button>
        <StandaloneCompletion video={video} mark={mark} />
      </div>
    </li>
  );
});

export default memo(function StandaloneVideoStudy({
  owner,
  videos,
  onChange,
  routeVideoId,
  onRouteVideo,
  onRouteClose,
  studio = false,
}) {
  const playlistPlaying = usePlaylistStore((state) =>
    Boolean(state.activeVideo),
  );
  const setPlaylistPlayer = usePlaylistStore((state) => state.setActiveVideo);
  const [playerId, setPlayerId] = useState(null);
  const [note, setNote] = useState(null);
  const [dismissedNote, setDismissedNote] = useState(null);
  const playerTrigger = useRef(null);
  const lifetime = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  if (playlistPlaying && playerId) setPlayerId(null);
  useEffect(() => {
    if (routeVideoId) setPlaylistPlayer(null);
  }, [setPlaylistPlayer, routeVideoId]);
  const playing =
    !playlistPlaying &&
    videos.find((video) => video.youtubeVideoId === (routeVideoId ?? playerId));
  const currentNote = studio
    ? playing && playing.youtubeVideoId !== dismissedNote
      ? playing
      : null
    : note;
  const paired = Boolean(
    playing && playing.youtubeVideoId === note?.youtubeVideoId,
  );
  const edit = useCallback(
    (next) => {
      if (note) document.getElementById("note-editor-title")?.focus();
      else setNote(next);
    },
    [note],
  );
  const openNotes = useCallback(() => edit(playing), [edit, playing]);

  const send = useCallback(async (config, apply, fallback) => {
    const parent = lifetime.current?.signal;
    const signal =
      parent && config.signal
        ? AbortSignal.any([parent, config.signal])
        : parent;
    if (!signal || signal.aborted) return { cancelled: true };
    try {
      const response = await AXIOS_INSTANCE({
        ...config,
        signal,
        timeout: 30_000,
      });
      if (signal.aborted) return { cancelled: true };
      const data = apply(response.data?.data);
      return { success: true, data };
    } catch (failure) {
      if (signal.aborted) return { cancelled: true };
      return noteSaveFailure(failure, fallback);
    }
  }, []);

  const mark = useCallback(
    (video) => {
      const id = video.youtubeVideoId;
      const isCompleted = !video.isCompleted;
      return send(
        {
          method: "PATCH",
          url: `${endpoint}/${encodeURIComponent(id)}`,
          data: { isCompleted },
        },
        (data) => {
          if (data?.isCompleted !== isCompleted)
            throw new Error("Invalid completion response");
          onChange(id, { isCompleted });
        },
        "Could not save completion. Try again.",
      );
    },
    [onChange, send],
  );

  const play = useCallback(
    (id, trigger) => {
      playerTrigger.current = trigger;
      setPlaylistPlayer(null);
      if (routeVideoId) onRouteVideo(id);
      else setPlayerId(id);
    },
    [onRouteVideo, routeVideoId, setPlaylistPlayer],
  );
  const closePlayer = useCallback(() => {
    setPlayerId(null);
    if (routeVideoId) onRouteClose();
    if (playerTrigger.current?.isConnected) playerTrigger.current.focus();
  }, [onRouteClose, routeVideoId]);

  function saveNote(notes, expectedRevision, options) {
    const id = currentNote.youtubeVideoId;
    return send(
      {
        method: "POST",
        url: `/api/note/standalone/${encodeURIComponent(id)}/notes`,
        data: { notes, expectedRevision, formatVersion: NOTE_FORMAT_VERSION },
        ...options,
      },
      (data) => {
        if (
          !validNoteResponse(data) ||
          data.noteRevision !== expectedRevision + 1
        ) {
          throw new Error("Invalid note save response");
        }
        const fields = noteFields(data);
        onChange(id, fields);
        return fields;
      },
      "Could not save notes.",
    );
  }

  function reloadNote(options) {
    const id = currentNote.youtubeVideoId;
    return send(
      { method: "GET", url: endpoint, ...options },
      (data) => {
        const latest = data?.videosList?.find(
          (video) => video.youtubeVideoId === id,
        );
        const raw = latest && {
          ...latest,
          noteContent:
            latest.noteContent === null && latest.noteRevision === 0
              ? []
              : latest.noteContent,
        };
        if (!validNoteResponse(raw))
          throw new Error("Video note response unavailable");
        const fields = noteFields(raw);
        onChange(id, fields);
        return fields;
      },
      "Could not load the latest note. Your draft is still here.",
    );
  }

  if (studio && playing) {
    const open = (showNotes) => {
      setDismissedNote(null);
      showNotes();
    };
    return (
      <WatchStudio
        title="Saved videos"
        source="Saved"
        items={videos.map((v) => ({
          id: v.youtubeVideoId,
          title: v.title,
          duration: v.duration,
          completed: v.isCompleted,
          path: watchPath(v.youtubeVideoId),
        }))}
        current={playing.youtubeVideoId}
        exitTo="/saved-videos"
        player={({ reviewTarget, showWatch }) => (
          <StandalonePlayer
            key={playing.youtubeVideoId}
            owner={owner}
            id={playing.youtubeVideoId}
            title={playing.title}
            duration={playing.duration}
            close={closePlayer}
            studio={{
              reviewTarget,
              showWatch,
              completion: <StandaloneCompletion video={playing} mark={mark} />,
            }}
          />
        )}
        notes={(showNotes) =>
          currentNote ? (
            <NoteEditorDialog
              key={currentNote.youtubeVideoId}
              note={currentNote}
              inline
              docked
              onBlocked={showNotes}
              onClose={() => setDismissedNote(playing.youtubeVideoId)}
              saveNote={saveNote}
              reloadNote={reloadNote}
            />
          ) : (
            <div className="watch-note-empty">
              <p>Notes for this video are closed.</p>
              <Button onClick={() => open(showNotes)}>Open notes</Button>
            </div>
          )
        }
      />
    );
  }
  if (studio) return null;

  return (
    <section className="mb-6" aria-labelledby="standalone-video-title">
      <div className={paired ? "study-workspace" : "saved-inline-player"}>
        {playing && (
          <StandalonePlayer
            key={playing.youtubeVideoId}
            owner={owner}
            id={playing.youtubeVideoId}
            title={playing.title}
            duration={playing.duration}
            close={closePlayer}
            openNotes={openNotes}
          />
        )}
        {note && (
          <NoteEditorDialog
            key={note.youtubeVideoId}
            note={note}
            inline={paired}
            onClose={() => setNote(null)}
            saveNote={saveNote}
            reloadNote={reloadNote}
          />
        )}
      </div>
      <ul className="mt-2 grid gap-2">
        {videos.map((video) => (
          <StandaloneVideoCard
            key={video.youtubeVideoId}
            video={video}
            play={play}
            edit={edit}
            mark={mark}
          />
        ))}
      </ul>
    </section>
  );
});
