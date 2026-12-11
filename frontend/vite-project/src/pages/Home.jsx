import { Link } from "react-router-dom";
import { useShallow } from "zustand/react/shallow";
import LibraryLoadError from "../component/LibraryLoadError";
import PlaylistRecovery from "../component/PlaylistRecovery";
import Icon from "../component/Icon";
import { playlistPath } from "../routes/workspacePaths";
import { usePlaylistStore } from "../store/usePlaylist";
import { playlistImportLabel } from "../utils/playlistSync";

export default function Home() {
  const playlists = usePlaylistStore(useShallow(state => state.playlistIds.map(id => state.playlistsById[id])));
  const statuses = usePlaylistStore(useShallow(state => state.playlistIds.map(id => playlistImportLabel(state.videoStates[id]))));
  const loaded = usePlaylistStore(state => state.libraryLoaded);
  const error = usePlaylistStore(state => state.libraryError);
  return <div className="studio-home">
    <header className="studio-heading"><h1 className="section-title">Your library</h1></header>
    <LibraryLoadError />
    <PlaylistRecovery />
    {playlists.length ? <ul aria-label="Playlists" className="video-grid pb-12">
      {playlists.map((playlist, index) => {
        const id = playlist.youtubePlaylistId || playlist.id;
        const total = playlist.videoCount ?? 0;
        return <li key={id}>
          <Link to={playlistPath(id)} className="flex h-full min-h-28 flex-col gap-2 rounded-lg border border-border bg-surface-1 p-4 text-text-1 hover:bg-surface-2">
            <Icon name="playlist_play" className="size-6 text-brand" />
            <h2 className="break-words font-semibold">{playlist.title}</h2>
            <p className="mt-auto text-sm text-text-2">{statuses[index] || `${total} ${total === 1 ? "video" : "videos"}${total ? ` · ${playlist.watchedCount ?? 0} complete` : ""}`}</p>
          </Link>
        </li>;
      })}
    </ul> : !loaded && !error ? <p className="py-16 text-center text-text-2" role="status">Loading your library…</p>
      : !error && <section className="studio-empty py-16 text-center">
        <h2 className="section-title mb-3">No playlists yet</h2>
        <p className="text-text-2">Use Import in the top bar to add a playlist.</p>
      </section>}
  </div>;
}
