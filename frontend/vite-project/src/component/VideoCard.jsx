import { Link } from "react-router-dom";
import { watchPath } from "../routes/workspacePaths";
import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import { usePlaylistVideo, usePlaylistStore } from "../store/usePlaylist";
import VideoThumbnail from "./VideoThumbnail";
import Icon from "./Icon";
import { formatDuration } from "../utils/format";
import { hasNote } from "../utils/noteDocument";

const VideoDeleteDialog = lazy(() => import("./VideoDeleteDialog"));

const VideoCard = memo(function VideoCard({
  playlistId,
  videoId,
  onActionPin,
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteButton = useRef(null);
  const deleteVideo = usePlaylistStore((state) => state.deleteVideo);
  const cancelVideoDelete = usePlaylistStore(
    (state) => state.cancelVideoDelete,
  );
  useEffect(
    () => () => cancelVideoDelete(playlistId, videoId),
    [cancelVideoDelete, playlistId, videoId],
  );
  useEffect(() => {
    if (!confirmOpen || !onActionPin) return;
    onActionPin(videoId, true);
    return () => onActionPin(videoId, false);
  }, [confirmOpen, onActionPin, videoId]);
  const video = usePlaylistVideo(playlistId, videoId);
  const toggleVideoStatus = usePlaylistStore(
    (state) => state.toggleVideoStatus,
  );
  const setActiveVideo = usePlaylistStore((state) => state.setActiveVideo);
  const setActiveNote = usePlaylistStore((state) => state.setActiveNote);
  const notesOpen = usePlaylistStore(
    (state) =>
      state.activeNote?.playlistId === playlistId &&
      state.activeNote?.videoId === videoId,
  );
  if (!video) return null;
  const isExcluded = Boolean(video.isExcluded);
  const isCompleted = Boolean(video.isCompleted ?? video.completed);
  const hasSavedNote = hasNote(video.noteContent);
  const channelName = video.channelTitle || "Unknown channel";
  const videoUrl = video.url || `https://www.youtube.com/watch?v=${videoId}`;

  const handleDelete = async (event) => {
    event.preventDefault();
    if (deleting) return;
    setDeleting(true);
    setDeleteError("");
    const result = await deleteVideo(playlistId, videoId, !isExcluded);
    setDeleting(false);
    if (result.success || result.cancelled) setConfirmOpen(false);
    else setDeleteError(result.message);
  };

  return (
    <article
      data-excluded={isExcluded || undefined}
      className={`studio-video-card flex h-full flex-col overflow-hidden rounded-lg border border-border ${isExcluded ? "bg-surface-2 grayscale" : "bg-surface-1"}`}
    >
      <button
        type="button"
        disabled={isExcluded}
        onClick={() => setActiveVideo({ playlistId, videoId })}
        aria-label={`Play ${video.title} here`}
        className="video-thumbnail relative block aspect-video w-full bg-surface-2"
      >
        {videoId ? (
          <VideoThumbnail
            alt=""
            className="h-full w-full object-cover"
            videoId={videoId}
            src={video.thumbnail}
            loading="lazy"
          />
        ) : (
          <span className="flex h-full items-center justify-center">
            <Icon name="videocam" className="size-10 text-text-3" />
          </span>
        )}
        <span className="absolute bottom-2 right-2 rounded bg-media-badge px-1.5 py-0.5 tabular-nums text-sm text-on-media">
          {formatDuration(video.duration)}
        </span>
      </button>
      <div className="flex grow flex-col p-4">
        {isExcluded && (
          <p className="mb-2 text-sm font-medium text-text-2">
            Excluded · Not counted in playlist totals
          </p>
        )}
        <p className="mb-2 break-words text-sm text-text-3">{channelName}</p>
        <h3 className="mb-2 break-words text-lg font-medium leading-normal text-text-1">
          <button
            type="button"
            disabled={isExcluded}
            className="text-left hover:underline"
            onClick={() => setActiveVideo({ playlistId, videoId })}
            aria-label={`Play ${video.title} in study player`}
          >
            {video.title}
          </button>
        </h3>
        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-2 text-sm text-brand hover:underline"
          aria-label={`Open ${video.title} on YouTube (new tab)`}
        >
          Open on YouTube <Icon name="open_in_new" className="size-4" />
        </a>
        <div className="video-card-actions mt-auto grid grid-cols-2 gap-2 border-t border-border pt-3">
          {!isExcluded && (
            <Link
              to={watchPath(videoId, playlistId)}
              className="control border border-control-border text-brand"
              aria-label={`Open ${video.title} in Studio`}
            >
              Studio
            </Link>
          )}
          <label className="watch-toggle flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-control-border px-2 text-sm">
            <input
              type="checkbox"
              disabled={isExcluded}
              checked={isCompleted}
              onChange={() => toggleVideoStatus(playlistId, videoId)}
              className="sr-only"
              aria-label={
                isCompleted
                  ? `Mark ${video.title} as unwatched`
                  : `Mark ${video.title} as watched`
              }
            />
            <span className={isCompleted ? "text-success" : "text-text-3"}>
              <Icon name={isCompleted ? "check_circle" : "circle"} />
            </span>
            <span className="text-text-2">
              {isCompleted ? "Completed" : "Mark completed"}
            </span>
          </label>
          <button
            type="button"
            disabled={isExcluded}
            onClick={() => {
              if (
                setActiveNote({
                  playlistId,
                  videoId,
                  title: video.title,
                  noteContent: video.noteContent,
                  noteRevision: video.noteRevision,
                  noteFormatVersion: video.noteFormatVersion,
                }) === false
              ) {
                document.getElementById("note-editor-title")?.focus();
              }
            }}
            aria-haspopup="dialog"
            aria-expanded={notesOpen}
            aria-label={
              hasSavedNote
                ? `Edit note for ${video.title}`
                : `Add note for ${video.title}`
            }
            className={`control px-2 ${notesOpen || hasSavedNote ? "text-brand" : "text-text-2"} hover:bg-surface-2`}
          >
            <Icon
              name={hasSavedNote ? "sticky_note_2" : "edit_note"}
              className="size-4"
            />
            {hasSavedNote ? "Edit note" : "Add note"}
          </button>
          <button
            ref={deleteButton}
            type="button"
            aria-label={`${isExcluded ? "Restore" : "Exclude"} ${video.title} ${isExcluded ? "in" : "from"} this playlist`}
            aria-haspopup="dialog"
            onClick={() => {
              setDeleteError("");
              setConfirmOpen(true);
            }}
            className={`control px-2 ${isExcluded ? "text-text-2" : "text-danger hover:bg-danger-soft"}`}
          >
            <Icon name={isExcluded ? "undo" : "delete"} className="size-4" />
            {isExcluded ? "Restore" : "Exclude"}
          </button>
        </div>
      </div>
      {confirmOpen && (
        <Suspense fallback={null}>
          <VideoDeleteDialog
            isExcluded={isExcluded}
            title={video.title}
            deleting={deleting}
            error={deleteError}
            onDelete={handleDelete}
            onClose={() => {
              if (!deleting) setConfirmOpen(false);
            }}
            returnFocusRef={deleteButton}
          />
        </Suspense>
      )}
    </article>
  );
});
export default VideoCard;
