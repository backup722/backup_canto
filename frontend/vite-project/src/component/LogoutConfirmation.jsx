import { useRef, useState } from "react";
import { Button } from "./ui/Button";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel, AlertDialogAction } from "./ui/AlertDialog";

export default function LogoutConfirmation({ onLogout, onClose, triggerRef }) {
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const logout = async (event) => {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError("");
    try {
      await onLogout();
      onClose();
    } catch {
      setError("Couldn't log out. Please try again.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };
  return <AlertDialog open onOpenChange={(value) => { if (!value && !pendingRef.current) onClose(); }}>
    <AlertDialogContent returnFocusRef={triggerRef}
      onEscapeKeyDown={(event) => { if (pendingRef.current) event.preventDefault(); }}>
      <AlertDialogTitle>Log out of Canto?</AlertDialogTitle>
      <AlertDialogDescription>You'll need to sign in again to access your library.</AlertDialogDescription>
      {error && <p role="alert" className="mt-3 text-sm text-text-1">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <AlertDialogCancel asChild><Button disabled={pending}>Cancel</Button></AlertDialogCancel>
        <AlertDialogAction asChild><Button variant="primary" disabled={pending} onClick={logout}>{pending ? "Logging out…" : "Log out"}</Button></AlertDialogAction>
      </div>
    </AlertDialogContent>
  </AlertDialog>;
}
