import { ApplicationError } from "../../errors/application.error.js";

export class NoteWriteError extends ApplicationError {
  constructor(readonly code: "NOTE_REVISION_CONFLICT" | "NOTE_SAVE_BUSY") {
    super(code === "NOTE_REVISION_CONFLICT"
      ? "This note has changed. Reload it before saving again."
      : "This playlist is being updated. Please retry saving the note.", 409, true);
    this.name = "NoteWriteError";
  }
}
