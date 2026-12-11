import { useEffect, useRef, useState } from "react";
import { useAuth } from "../store/useAuth";
import { usePlaylistStore, usePlaylistVideo, useVideoNavigation } from "../store/usePlaylist";
import { playlistStore } from "../store/playlistStore.js";
import { selectVideo, selectVideoNavigation } from "../store/playlistSelectors.js";
import SharedYouTubePlayer from "./SharedYouTubePlayer";
import StudyTools from "./StudyTools";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel, AlertDialogAction } from "./ui/AlertDialog";
import "./StudyPlayer.css";

function StudySession({ selection, userId, coverageOwner, studio }) {
  const { playlistId, videoId } = selection;
  const video = usePlaylistVideo(playlistId, videoId);
  const { previousVideoId, nextVideoId } = useVideoNavigation(playlistId, videoId);
  const [ended, setEnded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const sectionRef = useRef(null), closeButton = useRef(null);
  const docked = Boolean(studio);
  useEffect(() => {
    if (docked) return;
    sectionRef.current?.focus({ preventScroll: true });
    sectionRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [selection, docked]);
  if (!video) return null;
  const isCompleted = Boolean(video.isCompleted ?? video.completed);
  const stillCurrent = () => playlistStore.getState().activeVideo === selection;
  const navigate = (direction) => {
    if (!stillCurrent()) return;
    const state = playlistStore.getState();
    const targetId = selectVideoNavigation(state, playlistId, videoId)[direction];
    if (targetId) { if (studio) studio.openVideo(targetId); else state.setActiveVideo({ playlistId, videoId: targetId }); }
  };
  const markCompleted = () => {
    if (!stillCurrent()) return;
    const state = playlistStore.getState();
    const current = selectVideo(state, playlistId, videoId);
    if (current && !(current.isCompleted ?? current.completed)) state.toggleVideoStatus(playlistId, videoId);
  };
  const Heading = studio ? "h1" : "h2";
  return <Card as="section" ref={sectionRef} tabIndex={-1} className="study-player" aria-label={`Study player: ${video.title}`}>
    <div className="study-player-heading">
      <Heading>{video.title}</Heading>
      <div className="study-player-actions">
        {studio && (isCompleted ? <span className="text-sm text-success">Completed</span> : <Button ref={closeButton} onClick={() => setConfirmOpen(true)}>Mark completed</Button>)}
        {!studio && <Button onClick={() => {
          if (!stillCurrent()) return;
          const state = playlistStore.getState();
          if (state.setActiveNote({ ...video, playlistId, videoId }) === false) document.getElementById('note-editor-title')?.focus();
        }}>Edit notes</Button>}
        {studio && <StudyTools />}
        {!studio && <Button ref={closeButton} aria-label="Close study player"
          onClick={() => { if (stillCurrent()) playlistStore.getState().setActiveVideo(null); }}>Close</Button>}
      </div>
    </div>
    {!studio && <StudyTools />}
    <SharedYouTubePlayer userId={userId} playlistId={playlistId} videoId={videoId}
      title={video.title} duration={video.duration} playlistControls coverageOwner={coverageOwner}
      reviewTarget={studio?.reviewTarget} onPlayClip={studio?.showWatch}
      onPlay={() => { if (stillCurrent()) { setEnded(false); setConfirmOpen(false); } }}
      onEnded={() => { if (stillCurrent()) setEnded(true); }} />
    <div className="study-player-navigation" role="group" aria-label="Playlist video navigation">
      <Button disabled={!previousVideoId} aria-label="Previous video" onClick={() => navigate("previousVideoId")}>
        <span aria-hidden="true">←</span> Previous
      </Button>
      <Button disabled={!nextVideoId} aria-label="Next video" onClick={() => navigate("nextVideoId")}>
        Next <span aria-hidden="true">→</span>
      </Button>
    </div>
    {ended && <div className="study-player-completion" role="region" aria-label="Lesson ended">
      <p>{isCompleted ? "This lesson is marked completed." : "Finished this lesson? Choose when to mark it completed."}</p>
      <div className="study-player-actions">
        <Button onClick={() => setEnded(false)}>{isCompleted ? "Dismiss" : "Keep unwatched"}</Button>
        {!isCompleted && <Button variant="primary" onClick={() => setConfirmOpen(true)}>Mark completed</Button>}
      </div>
    </div>}
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <AlertDialogContent aria-label="Video completion confirmation" returnFocusRef={closeButton}>
        <AlertDialogTitle>{isCompleted ? "Lesson marked completed" : "Finished this lesson?"}</AlertDialogTitle>
        <AlertDialogDescription>{isCompleted ? "You can review it again anytime." : "Choose whether to mark this lesson completed. Watching to the end never changes your watched status automatically."}</AlertDialogDescription>
        {!isCompleted && <p className="study-player-save-note">Watched changes sync to your account. If saving fails, the change is reverted and you can retry here.</p>}
        <div className="study-player-actions">
          <AlertDialogCancel asChild><Button>{isCompleted ? "Dismiss" : "Keep unwatched"}</Button></AlertDialogCancel>
          {!isCompleted && <AlertDialogAction asChild><Button variant="primary" onClick={(event) => { event.preventDefault(); markCompleted(); }}>Mark completed</Button></AlertDialogAction>}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  </Card>;
}

export default function StudyPlayer({ studio } = {}) {
  const selection = usePlaylistStore((state) => state.activeVideo);
  const { user } = useAuth();
  const userId = user?._id || user?.id || user?.email;
  if (!selection || !userId) return null;
  return <StudySession key={`${userId}:${selection.selectionId}`} selection={selection} userId={userId} coverageOwner={user?.id || user?._id} studio={studio} />;
}
