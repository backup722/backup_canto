import { useEffect, useRef, useState } from "react";
import { usePlaylistStore } from "../store/usePlaylist";

function DeletedPlaylist({ playlistId, title, undoUntil }) {
  const undoDeletePlaylist = usePlaylistStore((state) => state.undoDeletePlaylist);
  const dismiss = usePlaylistStore((state) => state.dismissDeletedPlaylist);
  const [expired, setExpired] = useState(() => Date.now() >= undoUntil);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const pendingRef = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, undoUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [undoUntil]);
  const undo = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError("");
    const result = await undoDeletePlaylist(playlistId);
    if (!result.success && !result.cancelled) setError(result.message);
    pendingRef.current = false;
    setPending(false);
  };
  return <section className="mb-4 border border-border bg-surface-2 p-4" aria-label={`Deleted playlist: ${title}`}>
    <p role="status" className="mb-2 text-text-1">“{title}” was deleted. {expired
      ? "The 30-second undo window has expired. Reimporting does not restore this deleted playlist."
      : "Undo within 30 seconds to recover its saved notes and watched history."}</p>
    {error && <p role="alert" className="mb-2 text-danger">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={pending || expired} onClick={undo}
        className="control border border-control-border bg-surface-1 text-text-1 disabled:opacity-50">{pending ? "Restoring…" : "Undo"}</button>
      <button type="button" disabled={pending} onClick={() => dismiss(playlistId)} className="control text-text-2">Dismiss</button>
    </div>
  </section>;
}

export default function PlaylistRecovery() {
  const deleted = usePlaylistStore((state) => state.deletedPlaylists);
  return deleted.map((item) => <DeletedPlaylist key={`${item.playlistId}:${item.undoUntil}`} {...item} />);
}
