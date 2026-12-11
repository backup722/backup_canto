import { canonicalizeNote, inspectNote, normalizeLegacyNote, notesEqual, NOTE_FORMAT_VERSION } from './noteDocument.js';

export const validNoteResponse = data => Array.isArray(data?.noteContent) && Number.isSafeInteger(data.noteRevision) &&
  data.noteRevision >= 0 && data.noteFormatVersion === NOTE_FORMAT_VERSION && !inspectNote(data.noteContent).error;

export function noteSaveFailure(error, fallback) {
  const status = error?.response?.status;
  const code = error?.response?.data?.code;
  return {
    success: false, message: error?.response?.data?.message || fallback,
    conflict: status === 409 && code === 'NOTE_REVISION_CONFLICT',
    uncertain: !status || status >= 500 || status === 408,
  };
}

export function createNoteAutosave({ initial, save, read, onChange, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let saved = normalizeLegacyNote(initial.noteContent), draft = saved, revision = initial.noteRevision ?? 0;
  let version = 0, editorVersion = 0, status = 'saved', message = '', timer, work, uncertain, paused = false, disposed = false;
  const controller = new AbortController();
  const get = () => ({ saved, draft, revision, status, message, editorVersion, dirty: !notesEqual(draft, saved), busy: Boolean(work) });
  const publish = () => { if (!disposed) onChange?.(get()); };
  const stop = () => { clearTimer(timer); timer = undefined; };
  const schedule = () => {
    stop();
    if (!disposed && !paused && !work && status === 'unsaved' && !inspectNote(draft).error) {
      timer = setTimer(() => void flush(), 1000);
    }
  };
  const run = (task, nextStatus) => {
    stop();
    status = nextStatus;
    work = Promise.resolve().then(() => disposed ? false : task()).finally(() => {
      work = undefined;
      publish();
      schedule();
    });
    publish();
    return work;
  };
  const accept = (operation, data) => {
    saved = data.noteContent;
    revision = data.noteRevision;
    if (operation.version === version && !notesEqual(draft, saved)) { draft = saved; editorVersion++; }
    uncertain = undefined;
    message = '';
    status = notesEqual(draft, saved) ? 'saved' : 'unsaved';
    return true;
  };
  const conflict = () => {
    status = 'conflict';
    message = 'This note changed in another session. Your draft is still here.';
    uncertain = undefined;
    return false;
  };
  const call = async operation => {
    try { return await save(operation.value, operation.revision, controller.signal); }
    catch { return { uncertain: true }; }
  };
  const write = (value, remove = false) => {
    const operation = { value: structuredClone(value), revision, version, remove };
    message = '';
    return run(async () => {
      const result = await call(operation);
      if (disposed) return false;
      if (result?.success && validNoteResponse(result.data) && result.data.noteRevision === revision + 1) return accept(operation, result.data);
      if (result?.conflict) return conflict();
      if (result?.uncertain || result?.success || !result || result.cancelled) {
        uncertain = operation;
        status = 'uncertain';
        message = 'This save may have reached the server. Check it before sending more edits.';
      } else {
        status = result.offline ? 'offline' : 'failed';
        message = operation.remove
          ? `Couldn't delete the note. Your draft is still here. Try again.${result.message ? ' ' + result.message : ''}`
          : result.message || 'Could not save the note. Your draft is still here. Try again.';
      }
      return false;
    }, 'saving');
  };
  const flush = () => {
    if (work) return work;
    if (disposed || uncertain || status === 'conflict' || inspectNote(draft).error) return Promise.resolve(false);
    if (notesEqual(draft, saved)) return Promise.resolve(true);
    if (globalThis.navigator?.onLine === false) {
      status = 'offline'; publish(); return Promise.resolve(false);
    }
    return write(canonicalizeNote(draft));
  };
  const readLatest = async () => {
    try {
      const result = await read(controller.signal);
      return result?.success && validNoteResponse(result.data) ? result.data : undefined;
    } catch { return undefined; }
  };

  return {
    get,
    flush,
    edit(value) {
      if (disposed) return;
      draft = value;
      version++;
      if (!work && !['uncertain', 'conflict', 'failed', 'offline'].includes(status)) {
        status = notesEqual(draft, saved) ? 'saved' : 'unsaved';
      } else if (!work && ['failed', 'offline'].includes(status) && notesEqual(draft, saved)) {
        status = 'saved'; message = '';
      }
      publish(); schedule();
    },
    pause(value) { paused = value; schedule(); },
    reconnect() {
      if (paused || disposed) return;
      if (status === 'uncertain') void this.reconcile();
      else if (status === 'offline') void flush();
    },
    remove() {
      if (work || disposed || uncertain || status === 'conflict') return Promise.resolve(false);
      return write([], true);
    },
    reconcile() {
      if (work || !uncertain || disposed) return Promise.resolve(false);
      const operation = uncertain;
      return run(async () => {
        let latest = await readLatest();
        if (disposed) return false;
        if (latest?.noteRevision === operation.revision) {
          const retry = await call(operation);
          if (disposed) return false;
          if (retry?.success && validNoteResponse(retry.data) && retry.data.noteRevision === operation.revision + 1) return accept(operation, retry.data);
          latest = await readLatest();
        }
        if (disposed) return false;
        if (latest?.noteRevision === operation.revision + 1 && notesEqual(latest.noteContent, operation.value)) return accept(operation, latest);
        if (latest && latest.noteRevision !== operation.revision) return conflict();
        status = 'uncertain';
        return false;
      }, 'checking');
    },
    reload() {
      if (work || disposed || status !== 'conflict') return Promise.resolve(false);
      return run(async () => {
        const latest = await readLatest();
        if (disposed) return false;
        if (!latest || latest.noteRevision < revision) {
          status = 'conflict'; message = 'Could not load the latest note. Your draft is still here.'; return false;
        }
        draft = saved = latest.noteContent;
        revision = latest.noteRevision;
        editorVersion++;
        status = 'saved';
        message = '';
        return true;
      }, 'loading');
    },
    dispose() { disposed = true; stop(); controller.abort(); },
  };
}
