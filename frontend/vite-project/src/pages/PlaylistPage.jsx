import { lazy, Suspense, useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "../store/useAuth";
import { Link, useParams } from "react-router-dom";
import LibraryLoadError from "../component/LibraryLoadError";
import PlaylistDeleteButton from "../component/PlaylistDeleteButton";
import PlaylistRecovery from "../component/PlaylistRecovery";
import VideoCard from "../component/VideoCard";
import Icon from "../component/Icon";
import PlaylistUniqueCoverage from "../component/PlaylistUniqueCoverage";
import PlaylistTimeRemaining from "../component/PlaylistTimeRemaining";
import { usePlaylistStore, useLoadedVideoCount, usePlaylistTime, useFilteredVideoIds, usePlaylistSyncState, usePlaylistTitle } from "../store/usePlaylist";
import { isPlaylistSyncActive } from "../utils/playlistSync";

function PlaylistProgress({ summary }) {
  const { completedCount, count, loaded } = summary;
  if (!loaded || !count) return <p className="mt-3 text-sm text-text-2">{loaded ? 'No eligible videos' : 'Loading completion…'}</p>;
  const percent = Math.floor(completedCount / count * 100);
  return <div className="playlist-progress">
    <span>{completedCount} of {count} videos completed</span>
    <progress max={100} value={percent} aria-label="Playlist completion by video count"
      aria-valuenow={percent} aria-valuetext={`${completedCount} of ${count} videos marked complete`} />
  </div>;
}

function PlaylistOverview({ playlistId, title, actions, owner }) {
  const summary = usePlaylistTime(playlistId);
  return <div className="playlist-overview">
    <div className="playlist-overview__heading">
      <div className="min-w-0 flex-1">
        <h1 id="playlist-title" className="section-title workspace-title">{title}</h1>
        <PlaylistProgress summary={summary} />
      </div>
      {actions}
    </div>
    <p className="my-3 text-sm text-text-2">Completion counts videos; time remaining is based on their duration.</p>
    <PlaylistTimeRemaining key={playlistId} summary={summary} />
    {owner && <PlaylistUniqueCoverage key={JSON.stringify([owner, playlistId])} owner={owner} playlistId={playlistId} />}
  </div>;
}

const filterTabs = [
  { key: "all", label: "All Videos" },
  { key: "unwatched", label: "Unwatched" },
  { key: "inprogress", label: "In Progress" },
  { key: "completed", label: "Completed" },
];

const virtualizationEnabled = import.meta.env?.VITE_PLAYLIST_VIRTUALIZATION_ENABLED === "true";
const VirtualVideoList = virtualizationEnabled ? lazy(() => import("../component/VirtualVideoList")) : null;

function PlaylistVideos({ owner, playlistId, syncing, failed }) {
  const [allCards, setAllCards] = useState(() => {
    try { return localStorage.getItem('canto:playlist-all-cards') === 'true'; } catch { return false; }
  });
  const viewButton = useRef(null);
  const filter = usePlaylistStore((state) => state.filter);
  const setFilter = usePlaylistStore((state) => state.setFilter);
  const videoCount = useLoadedVideoCount(playlistId);
  const filteredVideoIds = useFilteredVideoIds(playlistId);
  const virtualizationAvailable = virtualizationEnabled && videoCount >= 40;
  const virtualized = virtualizationAvailable && !allCards;
  const toggleView = () => {
    const next = !allCards;
    setAllCards(next);
    try { localStorage.setItem('canto:playlist-all-cards', String(next)); } catch { }
  };

  return <>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 border-b border-border">
      <div className="flex max-w-full flex-wrap" role="group" aria-label="Filter videos">
        {filterTabs.map((tab) => <button key={tab.key} type="button" onClick={() => setFilter(tab.key)}
          aria-pressed={filter === tab.key} className="filter-button">{tab.label}</button>)}
      </div>
      {virtualizationAvailable && <button ref={viewButton} type="button" className="control"
        onClick={toggleView}>{allCards ? "Use optimized view" : "Show all cards"}</button>}
      <p className="py-3 text-sm tabular-nums text-text-3">{filteredVideoIds.length} video{filteredVideoIds.length !== 1 ? "s" : ""}</p>
    </div>

    {filteredVideoIds.length > 0 ? (
      virtualized ? <Suspense fallback={<p role="status">Opening playlist cards…</p>}>
        <VirtualVideoList key={JSON.stringify([owner, playlistId])} videoIds={filteredVideoIds} playlistId={playlistId} viewButton={viewButton}
          owner={owner} filter={filter} />
      </Suspense> : <div className="video-grid pb-12">
        {filteredVideoIds.map((videoId) => <VideoCard key={videoId}
          videoId={videoId} playlistId={playlistId} />)}
      </div>
    ) : (
      <div className="py-16 text-center">
        <Icon name="video_library" className="mb-4 size-8 text-text-3" />
        <h3 className="mb-2 text-lg font-semibold">
          {videoCount === 0 && syncing ? "Loading playlist" : videoCount === 0 && failed ? "Couldn't load playlist" : "No matching videos"}
        </h3>
        <p className="mx-auto max-w-md text-text-2">
          {videoCount === 0 && syncing ? "Large playlists can take a little longer to sync."
            : videoCount === 0 && failed ? "Use Retry sync above to try again."
              : filter === "all" ? "This playlist has no visible videos. Check for updates with Sync playlist."
                : `No videos match the ${filterTabs.find((tab) => tab.key === filter)?.label.toLowerCase()} filter.`}
        </p>
      </div>
    )}
  </>;
}

function PlaylistPage() {
  const { playlistId: selectedPlaylistId } = useParams();
  const user = useContext(AuthContext)?.user;
  const owner = user?.id || user?._id;
  const syncOwner = import.meta.env?.VITE_PLAYLIST_SYNC_RECEIPTS_ENABLED === "true" ? user?.id || user?._id : null;
  const libraryLoaded = usePlaylistStore((state) => state.libraryLoaded);
  const selectPlaylist = usePlaylistStore((state) => state.selectPlaylist);
  const fetchVideos = usePlaylistStore((state) => state.fetchVideos);
  const syncPlaylist = usePlaylistStore((state) => state.syncPlaylist);
  const cancelVideoLoad = usePlaylistStore((state) => state.cancelVideoLoad);
  const libraryError = usePlaylistStore((state) => state.libraryError);
  const hasSelectedPlaylist = usePlaylistStore((state) => Boolean(state.playlistsById[selectedPlaylistId]));
  const playlistTitle = usePlaylistTitle(selectedPlaylistId);
  const videoState = usePlaylistSyncState(selectedPlaylistId);
  const syncing = isPlaylistSyncActive(videoState);

  useEffect(() => {
    if (!selectedPlaylistId || !hasSelectedPlaylist) return;
    selectPlaylist(selectedPlaylistId);
    void fetchVideos(selectedPlaylistId, syncOwner);
    return () => cancelVideoLoad(selectedPlaylistId);
  }, [selectedPlaylistId, hasSelectedPlaylist, fetchVideos, cancelVideoLoad, syncOwner, selectPlaylist]);

  const receiptMessage = {
    queued: "Playlist sync queued. Your saved videos remain available.",
    running: "Playlist sync is running. Your saved videos remain available.",
    retrying: videoState?.retryAt
      ? `Playlist sync will retry after ${new Date(videoState.retryAt).toLocaleString()}.`
      : "Could not check sync yet. Retrying without losing your receipt.",
  }[videoState?.status];
  const importMessage = videoState?.importing && (videoState.status === "success"
    ? "Playlist imported."
    : videoState.status === "retrying"
      ? videoState.retryAt ? `Importing… Will retry after ${new Date(videoState.retryAt).toLocaleString()}.` : "Importing… Retrying the status check."
      : syncing ? "Importing… New videos will appear when the import is complete." : null);
  const syncMessage = importMessage || (receiptMessage ?? (videoState?.status === "waiting"
    ? "This playlist is already syncing. Waiting for the shared update…"
    : videoState?.status === "loading"
      ? "Loading your saved videos…"
      : videoState?.status === "syncing"
        ? "Checking for playlist updates… Your saved videos remain available."
        : videoState?.status === "error"
          ? videoState.message
          : videoState?.status === "success"
            ? videoState.sync?.status === "cached"
              ? "Up to date with the shared playlist. YouTube is checked at most once an hour."
              : "Playlist updated. Your watched status and notes are kept."
            : null));

  return (
    <div className="studio-home">
      <Link to="/home" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-text-2 hover:text-text-1">
        <span aria-hidden="true">←</span>Back to Library
      </Link>

      <LibraryLoadError />
      <PlaylistRecovery />

      {!libraryLoaded && !libraryError && !hasSelectedPlaylist ? (
        <p role="status" className="flex items-center justify-center gap-3 py-20 text-text-2"><Icon name="sync" />Loading your library…</p>
      ) : hasSelectedPlaylist ? (
        <>
          <section className="studio-lessons" aria-labelledby="playlist-title">
            <PlaylistOverview playlistId={selectedPlaylistId} title={playlistTitle} owner={owner} actions={
              <div className="studio-playlist-actions">
                <button type="button" onClick={() => void syncPlaylist(selectedPlaylistId, syncOwner)} disabled={syncing}
                  className="control border border-control-border bg-surface-1 text-text-2 hover:bg-surface-2 disabled:opacity-50"
                  aria-label={syncing ? "Playlist sync in progress" : "Sync playlist"}>
                  <Icon name="sync" className="size-4" />
                  {syncing ? videoState?.importing ? "Importing…" : "Syncing…" : videoState?.status === "error" ? "Retry sync" : "Sync playlist"}
                </button>
                <PlaylistDeleteButton key={selectedPlaylistId} playlistId={selectedPlaylistId} title={playlistTitle} />
              </div>
            } />

            {syncMessage && <p role={videoState?.status === "error" ? "alert" : "status"}
              className={`mb-6 flex items-start gap-2 text-sm ${videoState?.status === "error" ? "text-danger" : "text-text-3"}`}>
              <Icon name={videoState?.status === "error" ? "error" : videoState?.status === "success" ? "check_circle" : "info"} className="mt-0.5 size-4" />
              <span>{syncMessage}</span>
            </p>}

            <PlaylistVideos owner={owner} playlistId={selectedPlaylistId} syncing={syncing} failed={videoState?.status === "error"} />
          </section>
        </>
      ) : libraryError ? null : (
        <section className="studio-empty py-16 text-center" aria-labelledby="empty-library-title">
          <Icon name="playlist_add" className="mb-4 size-9 text-text-3" />
          <h2 id="empty-library-title" className="section-title mb-3">Playlist unavailable</h2>
          <p className="mx-auto max-w-md text-text-2">This playlist isn’t in your library. Go back to choose another.</p>
        </section>
      )}
    </div>
  );
}

export default PlaylistPage;
