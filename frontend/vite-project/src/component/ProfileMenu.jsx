import { lazy, Suspense, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import Icon from "./Icon";
import ThemePicker from "./ThemePicker";
const LogoutConfirmation = lazy(() => import("./LogoutConfirmation"));

export default function ProfileMenu({ user, onLogout, ref }) {
  const id = useId();
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const returnFocus = useRef(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const name = user?.name || "Your account";

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector("select")?.focus();
    const outside = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  useImperativeHandle(ref, () => ({
    openTheme() {
      returnFocus.current = document.activeElement;
      setOpen(true);
      menuRef.current?.querySelector("select")?.focus();
    },
  }), []);
  const closeMenu = () => {
    setOpen(false);
    const target = returnFocus.current?.isConnected ? returnFocus.current : triggerRef.current;
    returnFocus.current = null;
    target?.focus();
  };

  return <>
    <div ref={containerRef} className="app-account relative min-w-0">
      <button ref={triggerRef} type="button" id={`${id}-trigger`} aria-label={`Account menu for ${name}`}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-menu` : undefined}
        className="app-account-trigger flex min-h-11 items-center justify-center gap-2 rounded-md px-2 text-sm text-text-2 hover:bg-surface-2"
        onClick={() => { returnFocus.current = null; setOpen(value => !value); }}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); returnFocus.current = null; setOpen(true); menuRef.current?.querySelector("select")?.focus(); }
          if (event.key === "Escape" && open) { event.preventDefault(); closeMenu(); }
        }}>
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 text-xs font-semibold">{name.slice(0, 1).toUpperCase()}</span>
        <span className="hidden max-w-28 truncate sm:block">{name}</span>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="hidden size-3 shrink-0 sm:block"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      {open && <div id={`${id}-menu`} ref={menuRef} role="dialog" aria-label="Account settings"
        className="absolute right-0 top-full z-50 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface-1 p-2"
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(); }
        }}>
        <ThemePicker />
        <button type="button"
          className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-text-1 hover:bg-surface-2"
          onClick={() => { setOpen(false); triggerRef.current?.focus(); setConfirming(true); }}>
          <Icon name="logout" className="size-4" />Log out
        </button>
      </div>}
    </div>
    {confirming && <Suspense fallback={<span role="status" className="sr-only">Opening logout confirmation…</span>}>
      <LogoutConfirmation onLogout={onLogout} onClose={() => setConfirming(false)} triggerRef={triggerRef} />
    </Suspense>}
  </>;
}
