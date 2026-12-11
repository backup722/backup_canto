import { memo, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import LibraryLoadError from "../component/LibraryLoadError";
import VideoCard from "../component/VideoCard";
import Icon from "../component/Icon";
import { usePlaylistStore, usePlaylistTitle, useSearchResults } from "../store/usePlaylist";

const SearchResult = memo(function SearchResult({ resultKey }) {
  const [playlistId, videoId] = JSON.parse(resultKey);
  const title = usePlaylistTitle(playlistId);
  return <div className="flex flex-col">
    <p className="mb-2 text-[13px] text-text-3 [overflow-wrap:anywhere]">{title}</p>
    <VideoCard playlistId={playlistId} videoId={videoId} />
  </div>;
});

function Search() {
  const location = useLocation();
  const navigate = useNavigate();
  const field = useRef(null);
  useEffect(() => {
    if (location.state?.focusSearch) field.current?.focus();
  }, [location]);
  const searchQuery = usePlaylistStore((state) => state.searchQuery);
  const setSearchQuery = usePlaylistStore((state) => state.setSearchQuery);
  const results = useSearchResults();
  const libraryError = usePlaylistStore((state) => state.libraryError);
  const loading = usePlaylistStore((state) => state.loading);
  const query = searchQuery.toLowerCase().trim();
  return (
    <div className="studio-home">
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="section-title workspace-title">{query ? `Results for “${searchQuery}”` : "Search your library"}</h1>
        <p className="mt-3 text-text-2" role="status">{loading ? "Loading your library…" : libraryError ? "Showing only videos already loaded." : query
          ? `${results.length} result${results.length !== 1 ? "s" : ""} in your loaded playlists`
          : "Search loaded videos by title or playlist. Use Commands to jump directly to a playlist, page, or theme."}</p>
      </header>
      <div className="relative mb-6 max-w-md">
        <label htmlFor="library-search" className="sr-only">Search videos and playlists</label>
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-2" />
        <input ref={field} id="library-search" type="search" value={searchQuery} onChange={event => { const value = event.target.value; setSearchQuery(value); if (!value.trim()) navigate("/home"); }}
          placeholder="Search your library" className="h-11 w-full border bg-surface-1 pl-10 pr-3 text-text-1" />
      </div>
      <LibraryLoadError />
      {results.length > 0 ? <div className="video-grid pb-12">
        {results.map((key) => <SearchResult key={key} resultKey={key} />)}
      </div> : query && !libraryError && !loading ? <section className="py-16 text-center" aria-labelledby="no-results-title">
        <Icon name="search_off" className="mb-4 size-8 text-text-3" />
        <h2 id="no-results-title" className="mb-2 text-lg font-semibold">No results found</h2>
        <p className="mx-auto max-w-md text-text-2">Try a different title, or open a playlist to load its videos.</p>
      </section> : null}
    </div>
  );
}
export default Search;
