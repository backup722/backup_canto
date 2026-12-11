import { usePlaylistStore } from "../store/usePlaylist";

export default function LibraryLoadError() {
  const error = usePlaylistStore((state) => state.libraryError);
  const loading = usePlaylistStore((state) => state.loading);
  const fetchPlaylists = usePlaylistStore((state) => state.fetchPlaylists);
  if (!error) return null;
  return <section className="mb-6 border border-danger bg-danger-soft p-4" aria-label="Library loading error">
    <p role="alert" className="mb-3 text-danger">{error} Your saved playlists have not been removed.</p>
    <button type="button" disabled={loading} onClick={() => void fetchPlaylists()}
      className="control border border-control-border bg-surface-1 text-text-1">Retry loading library</button>
  </section>;
}
