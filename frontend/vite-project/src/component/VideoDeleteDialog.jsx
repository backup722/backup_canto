import { Button } from "./ui/Button";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel, AlertDialogAction } from "./ui/AlertDialog";

export default function VideoDeleteDialog({ title, isExcluded = false, deleting, error, onDelete, onClose, returnFocusRef }) {
  return <AlertDialog open onOpenChange={(open) => { if (!open && !deleting) onClose(); }}>
    <AlertDialogContent aria-busy={deleting} returnFocusRef={returnFocusRef}>
      <AlertDialogTitle>{isExcluded ? "Restore this video?" : "Exclude this video?"}</AlertDialogTitle>
      <AlertDialogDescription>
        “{title}” {isExcluded ? "will count toward playlist duration and progress again." : "will stay visible in gray and will not count toward playlist duration or progress. You can restore it anytime."}
        Your saved notes and watched history are kept. Other playlists and YouTube are unchanged.
      </AlertDialogDescription>
      {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <AlertDialogCancel asChild><Button disabled={deleting}>Cancel</Button></AlertDialogCancel>
        <AlertDialogAction asChild><Button disabled={deleting} onClick={onDelete} className="text-danger">
          {deleting ? "Saving…" : isExcluded ? "Restore video" : "Exclude video"}
        </Button></AlertDialogAction>
      </div>
    </AlertDialogContent>
  </AlertDialog>;
}
