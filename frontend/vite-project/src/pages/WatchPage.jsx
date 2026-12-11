import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useShallow } from "zustand/react/shallow";
import SavedVideos from "./SavedVideos";
import WatchStudio from "../component/WatchStudio";
import StudyPlayer from "../component/StudyPlayer";
import NoteEditor from "../component/NoteEditor";
import { Button } from "../component/ui/Button";
import { useAuth } from "../store/useAuth";
import { usePlaylistStore, usePlaylistVideo } from "../store/usePlaylist";
import { playlistStore } from "../store/playlistStore.js";
import { selectVideo } from "../store/playlistSelectors.js";
import { playlistPath, watchPath } from "../routes/workspacePaths";

function PlaylistWatch({playlistId, videoId}) {
  const navigate = useNavigate();
  const {user} = useAuth() ?? {};
  const owner = user?.id || user?._id;
  const syncOwner = import.meta.env?.VITE_PLAYLIST_SYNC_RECEIPTS_ENABLED === "true" ? owner : null;
  const playlist = usePlaylistStore(s => s.playlistsById[playlistId]);
  const hasPlaylist = Boolean(playlist);
  const libraryLoaded = usePlaylistStore(s => s.libraryLoaded);
  const libraryError = usePlaylistStore(s => s.libraryError);
  const status = usePlaylistStore(s => s.videoStates[playlistId]?.status);
  const available = usePlaylistStore(useShallow(s => (s.videoIdsByPlaylist[playlistId] ?? [])
    .map(id => selectVideo(s,playlistId,id)).filter(v => v && !v.isExcluded && !v.isUnavailable)));
  const video = usePlaylistVideo(playlistId,videoId);
  const active = usePlaylistStore(s => s.activeVideo?.playlistId === playlistId && s.activeVideo?.videoId === videoId);
  const [dismissed, setDismissed] = useState(null);
  const playable = Boolean(playlist && owner && video && !video.isExcluded && !video.isUnavailable);
  const path = playlistPath(playlistId);
  const openVideo = id => navigate(watchPath(id,playlistId));

  useEffect(() => {
    if (!hasPlaylist || !owner) return;
    const {fetchVideos,cancelVideoLoad} = playlistStore.getState();
    void fetchVideos(playlistId,syncOwner);
    return () => cancelVideoLoad(playlistId);
  }, [hasPlaylist,playlistId,owner,syncOwner]);

  useEffect(() => {
    if (!playable) return;
    playlistStore.getState().setActiveVideo({playlistId,videoId});
    return () => {
      const s=playlistStore.getState();
      if (s.activeVideo?.playlistId===playlistId && s.activeVideo?.videoId===videoId) s.setActiveVideo(null);
    };
  },[playlistId,videoId,playable]);

  if (!active || !playable) {
    const unavailable = (libraryLoaded && !playlist) || status === "error" || status === "success" || status === "empty" || (video && !playable);
    return <div className="mx-auto max-w-xl p-6">
      <h1 className="section-title">Watch Studio</h1>
      <p className="my-4 text-text-2" role="status">{libraryError || unavailable ? "This lesson is not available in this playlist." : "Opening the lesson…"}</p>
      <Link className="control" to={playlist ? path : "/library"}>{playlist ? "Back to playlist" : "Back to Library"}</Link>
    </div>;
  }

  return <WatchStudio title={playlist.title} source="Playlist" current={videoId} exitTo={path}
    items={available.map(v=>({id:v.youtubeVideoId,title:v.title,duration:v.duration,completed:v.isCompleted ?? v.completed,path:watchPath(v.youtubeVideoId,playlistId)}))}
    player={({reviewTarget,showWatch}) => <StudyPlayer studio={{reviewTarget,showWatch,openVideo}} />}
    notes={showNotes => dismissed === videoId
      ? <div className="watch-note-empty"><p>Notes for this lesson are closed.</p><Button onClick={() => { setDismissed(null); showNotes(); }}>Open notes</Button></div>
      : <NoteEditor key={`${playlistId}:${videoId}`} note={{...video,playlistId,videoId}} inline docked
          onBlocked={showNotes} onClose={() => setDismissed(videoId)} />} />;
}

export default function WatchPage() {
  const {videoId} = useParams();
  const [params] = useSearchParams();
  const playlistId = params.get("playlist");
  return playlistId ? <PlaylistWatch key={playlistId} playlistId={playlistId} videoId={videoId} /> : <SavedVideos studio />;
}
