import { Component, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';
import Icon from './Icon';
import { Button } from './ui/Button';
import { usePlaylistStore } from '../store/usePlaylist';
import { hasNote, inspectNote, normalizeLegacyNote } from '../utils/noteDocument';
import { createNoteAutosave } from '../utils/noteAutosave';
import { clerkTransport } from '../auth/clerkTransport';

const RichNoteEditor = lazy(() => import('./RichNoteEditor'));
const DOWNLOAD_DEBOUNCE_MS = 300;
const saveStatus = {
  saved: 'Saved', unsaved: 'Unsaved changes', saving: 'Saving…', checking: 'Checking save…',
  uncertain: 'Save not confirmed', conflict: 'Conflict', failed: 'Not saved',
  offline: 'Offline / not saved', loading: 'Loading latest note…',
};
class EditorLoadBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="alert">The editor could not load. Close this window and try again. Your saved note is unchanged.</p> : this.props.children;
  }
}

export default function NoteEditor({ note, inline, docked, onBlocked, onClose }) {
  const setActiveNote = usePlaylistStore((state) => state.setActiveNote);
  const saveVideoNote = usePlaylistStore((state) => state.saveVideoNote);
  const reloadVideoNote = usePlaylistStore((state) => state.reloadVideoNote);
  return <NoteEditorDialog note={note} inline={inline} docked={docked} onBlocked={onBlocked} onClose={onClose ?? (() => setActiveNote(null))}
    saveNote={(value, revision, options) => saveVideoNote(note.playlistId, note.videoId, value, revision, options)}
    reloadNote={(options) => reloadVideoNote(note.playlistId, note.videoId, options)} />;
}

function DraftRouteGuard({ enabled, onBlock }) {
  const blocker = useBlocker(enabled);
  useEffect(() => {
    if (blocker.state === 'blocked') onBlock(blocker);
  }, [blocker, onBlock]);
  return null;
}

export function NoteEditorDialog({ note, inline = false, docked = false, onBlocked, onClose, saveNote, reloadNote }) {
  const dialog = useRef(null), coordinator = useRef(null), action = useRef(null), cancelDelete = useRef(null), deleteButton = useRef(null), wasConfirming = useRef(false);
  const keepDraftButton = useRef(null), reloadButton = useRef(null), wasConfirmingReload = useRef(false);
  const routeContext = useContext(UNSAFE_DataRouterContext);
  const keepEditing = useRef(null), discardFocus = useRef(null), pendingNavigation = useRef(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [previousFocus] = useState(() => document.activeElement);
  const [session] = useState(() => ({ note, saveNote, reloadNote, requestSessionEpoch: clerkTransport.sessionEpoch() }));
  const [snapshot, setSnapshot] = useState(() => ({
    saved: normalizeLegacyNote(note.noteContent), draft: normalizeLegacyNote(note.noteContent),
    dirty: false, busy: false, status: 'saved', message: '', editorVersion: 0,
  }));
  const { draft: notes, saved, dirty: changed, busy, status, message, editorVersion } = snapshot;
  const [portalElement, setPortalElement] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingReload, setConfirmingReload] = useState(false);
  const [error, setError] = useState('');
  const conflict = status === 'conflict';
  const uncertain = status === 'uncertain' || status === 'checking';
  const savingNotes = busy || Boolean(pendingAction);
  const validation = inspectNote(notes);
  const savedHasNote = hasNote(saved);
  const canShowDownload = changed ? validation.error || !validation.empty : savedHasNote;
  const edit = useCallback((value) => { coordinator.current?.edit(value); }, []);

  useLayoutEffect(() => {
    const { note, saveNote, reloadNote, requestSessionEpoch } = session;
    const autosave = createNoteAutosave({
      initial: note, onChange: setSnapshot,
      save: (value, revision, signal) => saveNote(value, revision, { signal, requestSessionEpoch }),
      read: (signal) => reloadNote({ signal, requestSessionEpoch }),
    });
    coordinator.current = autosave;
    const reconnect = () => autosave.reconnect();
    window.addEventListener('online', reconnect);
    return () => { window.removeEventListener('online', reconnect); autosave.dispose(); coordinator.current = null; };
  }, [session]);

  useLayoutEffect(() => {
    coordinator.current?.pause(confirmingDiscard || confirmingDelete || confirmingReload || Boolean(pendingAction));
  }, [confirmingDiscard, confirmingDelete, confirmingReload, pendingAction]);

  useLayoutEffect(() => {
    const element = dialog.current;
    const focused = element.contains(document.activeElement) || docked ? document.activeElement : null;
    if (element.open) element.close();
    if (inline) element.show();
    else element.showModal();
    if (docked && focused === document.body) document.activeElement?.blur();
    else if (focused?.isConnected) focused.focus({ preventScroll: docked });
  }, [inline, docked]);
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => { element.close(); if (previousFocus?.isConnected) previousFocus.focus(); };
  }, [previousFocus]);
  useEffect(() => {
    if (confirmingDelete) cancelDelete.current?.focus();
    else if (wasConfirming.current) deleteButton.current?.focus();
    wasConfirming.current = confirmingDelete;
  }, [confirmingDelete]);

  useEffect(() => {
    if (confirmingReload) keepDraftButton.current?.focus();
    else if (wasConfirmingReload.current) reloadButton.current?.focus();
    wasConfirmingReload.current = confirmingReload;
  }, [confirmingReload]);

  useEffect(() => {
    if (!changed && !savingNotes) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed, savingNotes]);

  useEffect(() => {
    if (confirmingDiscard) keepEditing.current?.focus();
    else if (discardFocus.current?.isConnected) {
      discardFocus.current.focus();
      discardFocus.current = null;
    }
  }, [confirmingDiscard]);

  const askDiscard = useCallback((blocked) => {
    if (action.current === 'delete' || action.current === 'reload') { blocked?.reset(); return; }
    coordinator.current?.pause(true);
    pendingNavigation.current = blocked ?? null;
    discardFocus.current ??= document.activeElement;
    setConfirmingDelete(false);
    setConfirmingReload(false);
    setConfirmingDiscard(true);
    onBlocked?.();
  }, [onBlocked]);

  const close = () => {
    if (action.current === 'delete' || action.current === 'reload') return;
    if (changed || savingNotes || conflict || uncertain) askDiscard();
    else onClose();
  };
  const stay = () => {
    pendingNavigation.current?.reset();
    pendingNavigation.current = null;
    setConfirmingDiscard(false);
  };
  const discard = () => {
    coordinator.current?.dispose();
    pendingNavigation.current?.proceed();
    pendingNavigation.current = null;
    onClose();
  };
  const dismiss = () => {
    if (confirmingDiscard) stay();
    else if (confirmingDelete || confirmingReload) dismissConfirmation();
    else close();
  };
  const onEscape = (event) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    const popup = [...(portalElement?.querySelectorAll('[role="menu"], [role="listbox"], .bn-suggestion-menu') ?? [])]
      .some((element) => element.getClientRects().length > 0);
    if (popup) return;
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  };
  const dismissConfirmation = () => {
    if (!action.current) { setConfirmingDelete(false); setConfirmingReload(false); setError(''); }
  };
  const runAction = async (name, work) => {
    if (action.current || !coordinator.current) return;
    const current = coordinator.current;
    action.current = name;
    setPendingAction(name);
    setError('');
    try { await work(current); }
    catch {
      if (coordinator.current === current) setError('Could not finish that action. Your draft is still here.');
    } finally {
      if (coordinator.current === current) {
        action.current = null;
        setPendingAction(null);
      }
    }
  };
  const deleteNote = () => runAction('delete', async (current) => {
    const deleted = await current.remove();
    if (coordinator.current !== current) return;
    if (deleted) { setConfirmingDelete(false); onClose(); }
    else if (['conflict', 'uncertain'].includes(current.get().status)) setConfirmingDelete(false);
  });
  const reload = () => runAction('reload', async (current) => {
    if (await current.reload() && coordinator.current === current) {
      setConfirmingReload(false);
    }
  });
  const download = (draft = false) => runAction(draft ? 'draft' : 'download', async (current) => {
    let blocks;
    if (draft) blocks = current.get().draft;
    else {
      await new Promise(resolve => setTimeout(resolve, DOWNLOAD_DEBOUNCE_MS));
      if (coordinator.current !== current || !dialog.current?.open || !await current.flush()) return;
      blocks = current.get().saved;
    }
    try {
      const { downloadNoteMarkdown } = await import('../utils/downloadNoteMarkdown');
      if (coordinator.current === current && dialog.current?.open) downloadNoteMarkdown(blocks, note.title, draft ? 'draft' : 'saved');
    } catch {
      if (coordinator.current === current) setError(draft ? 'Could not download the draft. Try again or copy the text from the editor.' : 'Could not download the saved note. Try Download .md again.');
    }
  });
  const save = () => {
    if (!confirmingDiscard && !confirmingDelete && !confirmingReload && !action.current && (uncertain || !validation.error)) {
      void (uncertain ? coordinator.current?.reconcile() : coordinator.current?.flush());
    }
  };

  return <dialog ref={dialog} aria-labelledby="note-editor-title"
    aria-describedby={confirmingDiscard ? 'note-discard-warning' : confirmingDelete ? 'note-delete-warning' : 'note-editor-description'} aria-busy={savingNotes}
    className={`note-dialog ${inline ? 'relative inset-auto m-0 w-full min-w-0' : 'fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-3xl max-h-[90dvh]'} rounded-lg border border-border bg-surface-1 p-0 text-text-1`}
    onKeyDownCapture={onEscape} onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    {routeContext && <DraftRouteGuard enabled={changed || savingNotes || uncertain || conflict} onBlock={askDiscard} />}
    <div className="flex max-h-[90dvh] flex-col gap-4 p-5 sm:p-6">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="note-editor-title" tabIndex={-1} className="section-title">{confirmingDiscard ? 'Discard unsaved changes?' : confirmingDelete ? 'Delete this note?' : 'Video notes'}</h2>
          <p id="note-editor-description" className="mt-2 line-clamp-2 text-sm text-text-2 [overflow-wrap:anywhere]">{note.title}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <Button onClick={dismiss} disabled={pendingAction === 'delete' || pendingAction === 'reload'}
          aria-label={confirmingDiscard ? 'Cancel discard' : confirmingDelete ? 'Cancel deletion' : confirmingReload ? 'Cancel reload' : 'Close notes'} className={docked && !(confirmingDiscard || confirmingDelete || confirmingReload) ? "note-close note-close-docked" : "note-close"}><Icon name="close" /></Button>
        </div>
      </div>
      {confirmingDiscard && <>
        <p id="note-discard-warning" className="text-sm text-text-2">{busy || uncertain ? 'A save already sent may still finish. Discarding closes this editor and loses any edits that were not saved.' : 'Discarding closes this editor and loses any edits that were not saved.'}</p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button ref={keepEditing} onClick={stay}>Keep editing</Button>
          <Button onClick={discard}>Discard changes</Button>
        </div>
      </>}
      <div className={confirmingDiscard ? 'hidden' : 'contents'}>
      {confirmingDelete ? <>
        <p id="note-delete-warning" className="text-sm text-text-2">This will clear the saved note for this video and discard your draft. This cannot be undone.</p>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <button ref={cancelDelete} type="button" onClick={dismissConfirmation} disabled={savingNotes} className="control text-text-2 hover:bg-surface-2 disabled:opacity-50">Keep note</button>
          <button type="button" onClick={() => void deleteNote()} disabled={savingNotes} className="control danger-confirm px-4">{savingNotes ? 'Deleting…' : 'Yes, delete note'}</button>
        </div>
      </> : <>
        <div id="note-editor-help" className="flex flex-wrap justify-between gap-2 text-sm text-text-3"><span>Use / for blocks. Format text with the toolbar.</span><span>Edits save after one second of inactivity.</span></div>
        <div className="min-h-0 overflow-y-auto rounded-lg border border-control-border bg-surface-1" aria-busy={savingNotes}>
          <EditorLoadBoundary key={editorVersion}><Suspense fallback={<p role="status" className="p-5 text-text-2">Opening notes editor…</p>}>
            {portalElement && <RichNoteEditor key={editorVersion} initialContent={notes} onChange={edit} disabled={pendingAction === 'reload' || pendingAction === 'delete'} portalElement={portalElement} />}
          </Suspense></EditorLoadBoundary>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <p className={`text-sm ${validation.error ? 'text-danger' : 'text-text-3'}`} role="status" aria-live="polite">{validation.words.toLocaleString()} / 5,000 words · {saveStatus[status]}</p>
          <div className="flex flex-wrap items-center gap-2">
            {savedHasNote && <button ref={deleteButton} type="button" disabled={savingNotes || conflict || uncertain} onClick={() => { coordinator.current?.pause(true); setError(''); setConfirmingDelete(true); }} className="control text-danger hover:bg-danger-soft disabled:opacity-50">Delete note</button>}
            {canShowDownload && <Button disabled={Boolean(pendingAction) || busy || conflict || uncertain || Boolean(validation.error)}
              onClick={() => void download()}>
              {pendingAction === 'download' ? 'Preparing download…' : changed ? 'Save & download .md' : 'Download .md'}
            </Button>}
            {!docked && <Button onClick={close} disabled={pendingAction === 'delete' || pendingAction === 'reload'}>Close</Button>}
            <button type="button" onClick={save} disabled={savingNotes || conflict || (!uncertain && (!changed || Boolean(validation.error)))} className="control bg-brand px-4 text-on-brand hover:bg-brand-hover note-save disabled:cursor-not-allowed">{uncertain ? 'Check save' : 'Save now'}</button>
          </div>
        </div>
      </>}
      {validation.error && !confirmingDelete && <p role="alert" className="text-sm text-danger">{validation.error}</p>}
      {(error || message) && <p role="alert" className="text-sm text-text-1">{error || message}</p>}
      {conflict && <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-control-border p-3">
        {confirmingReload ? <><p className="w-full text-sm text-text-2">Discard your unsaved draft and load the latest saved note?</p>
          <button ref={keepDraftButton} type="button" disabled={savingNotes} onClick={dismissConfirmation} className="control text-text-2 hover:bg-surface-2">Keep draft</button>
          <button type="button" disabled={savingNotes} onClick={() => void reload()} className="control bg-brand text-on-brand">{savingNotes ? 'Loading…' : 'Discard draft and reload'}</button></>
          : <>
            <Button disabled={savingNotes} onClick={() => void download(true)}>{pendingAction === 'draft' ? 'Preparing draft…' : 'Download draft .md'}</Button>
            <button ref={reloadButton} type="button" disabled={savingNotes} onClick={() => setConfirmingReload(true)} className="control text-text-1 hover:bg-surface-2">Load latest note</button>
          </>}
      </div>}
      </div>
    </div>
    <div id="note-editor-portals" ref={setPortalElement} />
  </dialog>;
}
