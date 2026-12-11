import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import { Outlet, useMatch, useNavigate } from "react-router-dom";
import AppShell from "./AppShell";
import ProfileMenu from "./ProfileMenu";
import PomodoroTimer from "./PomodoroTimer";
import { useSavedVideos } from "../store/useSavedVideos";
import { useAuth } from "../store/useAuth";
import { FocusModeContext, useSessionFocus } from "../store/useSessionFocus";
import NoteEditor from "./NoteEditor";
const StudyPlayer = lazy(() => import("./StudyPlayer"));
import { usePlaylistStore } from "../store/usePlaylist";

function PlaylistNotes({ paired, playlistId }) {
  const activeNote = usePlaylistStore((state) => !playlistId || state.activeNote?.playlistId === playlistId ? state.activeNote : null);
  return activeNote && <NoteEditor key={`${activeNote.playlistId}:${activeNote.videoId}`} note={activeNote} inline={paired} />;
}

function PlaylistPlayer({ playlistId }) {
  const hasActiveVideo = usePlaylistStore((state) => Boolean(state.activeVideo && (!playlistId || state.activeVideo.playlistId === playlistId)));
  return hasActiveVideo && <Suspense fallback={<p role="status" className="mb-4 text-sm text-text-2">Opening study player…</p>}><StudyPlayer /></Suspense>;
}

function PlaylistWorkspace({ playlistId }) {
  const paired = usePlaylistStore(({ activeNote, activeVideo }) => Boolean(activeNote && activeVideo &&
    (!playlistId || activeNote.playlistId === playlistId) && activeNote.playlistId === activeVideo.playlistId && activeNote.videoId === activeVideo.videoId));
  return <div className={paired ? "study-workspace" : "contents"}>
    <PlaylistPlayer playlistId={playlistId} />
    <PlaylistNotes playlistId={playlistId} paired={paired} />
  </div>;
}

function Layout() {
  const { user, logout } = useAuth() ?? {};
  const navigate = useNavigate();
  const owner = user?.id || user?._id;
  const focusMode = useSessionFocus(user?.id ?? user?._id ?? user?.email ?? null);
  const playlistMatch = useMatch("/home/playlists/:playlistId");
  const searchMatch = useMatch("/search");
  const showPlaylistStudy = Boolean(playlistMatch || searchMatch);
  const savedVideos = useSavedVideos(owner);
  const importing = useMatch("/import");
  const library = useMatch("/home");
  const canonicalLibrary = useMatch("/library");
  const fetchPlaylists = usePlaylistStore((state) => state.fetchPlaylists);
  const playlistIds = usePlaylistStore(state => state.playlistIds);
  const profile = useRef(null);
  const openTheme = useCallback(() => profile.current?.openTheme(), []);
  const resumePlaylistImports = usePlaylistStore(state => state.resumePlaylistImports);
  const receiptOwner = import.meta.env?.VITE_PLAYLIST_SYNC_RECEIPTS_ENABLED === "true" ? user?.id || user?._id : null;
  useEffect(() => {
    if (receiptOwner && playlistIds.length) resumePlaylistImports(receiptOwner);
  }, [receiptOwner, playlistIds, resumePlaylistImports]);
  useEffect(() => {
    fetchPlaylists();
  }, [fetchPlaylists]);

  return (
    <FocusModeContext.Provider value={focusMode}>
      <AppShell focusMode={focusMode.enabled} tactileControls={Boolean(importing || library || canonicalLibrary || playlistMatch)}
        commandKey={user?._id || user?.id || user?.email}
        onOpenTheme={openTheme}
        account={<ProfileMenu ref={profile} user={user} onLogout={async () => { await logout(); navigate("/"); }} />}
        tempo={<PomodoroTimer userId={user?._id || user?.id || user?.email} />}>
        {showPlaylistStudy && <PlaylistWorkspace playlistId={playlistMatch?.params.playlistId} />}
        <Outlet context={savedVideos} />
      </AppShell>
    </FocusModeContext.Provider>
  );
}

export default Layout;