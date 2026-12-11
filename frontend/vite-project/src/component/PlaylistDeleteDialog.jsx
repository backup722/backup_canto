import { useRef, useState } from "react";
import { usePlaylistStore } from "../store/usePlaylist";
import { Button } from "./ui/Button";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel, AlertDialogAction } from "./ui/AlertDialog";

export default function PlaylistDeleteDialog({ playlistId, title, onClose, triggerRef }) {
  const deletePlaylist = usePlaylistStore((state) => state.deletePlaylist);
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const remove = async (event) => {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError("");
    const result = await deletePlaylist(playlistId);
    pendingRef.current = false;
    setPending(false);
    if (result.success || result.cancelled) onClose();
    else setError(result.message);
  };
  return <AlertDialog open onOpenChange={(open) => { if (!open && !pendingRef.current) onClose(); }}>
    <AlertDialogContent aria-busy={pending}
      onEscapeKeyDown={(event) => { if (pendingRef.current) event.preventDefault(); }}
      returnFocusRef={triggerRef}>
      <AlertDialogTitle>Delete this playlist?</AlertDialogTitle>
      <AlertDialogDescription>
        “{title}” will be removed from your library. You have 30 seconds to undo and recover its saved notes and watched history.
        Reimporting the link does not restore a deleted playlist. Other playlists and YouTube are unchanged.
      </AlertDialogDescription>
      {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <AlertDialogCancel asChild><Button disabled={pending}>Cancel</Button></AlertDialogCancel>
        <AlertDialogAction asChild><Button disabled={pending} onClick={remove} className="text-danger">
          {pending ? "Deleting…" : "Delete playlist"}
        </Button></AlertDialogAction>
      </div>
    </AlertDialogContent>
  </AlertDialog>;
}
