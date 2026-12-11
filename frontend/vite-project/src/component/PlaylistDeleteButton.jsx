import { lazy, Suspense, useRef, useState } from "react";
import Icon from "./Icon";
const PlaylistDeleteDialog = lazy(() => import("./PlaylistDeleteDialog"));

export default function PlaylistDeleteButton({ playlistId, title }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  return <>
    <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
      className="icon-button text-danger hover:bg-danger-soft hover:text-danger" title="Delete playlist" aria-label="Delete playlist">
      <Icon name="delete" className="size-5" />
    </button>
    {open && <Suspense fallback={null}><PlaylistDeleteDialog playlistId={playlistId} title={title}
      onClose={() => setOpen(false)} triggerRef={triggerRef} /></Suspense>}
  </>;
}
