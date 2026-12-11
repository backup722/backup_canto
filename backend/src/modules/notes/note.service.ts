import prisma from "../../config/database.js";
import { createNoteRepository, createStandaloneNoteRepository } from "./note.repository.js";

export const savePlaylistVideoNote = createNoteRepository(prisma);
export const saveStandaloneVideoNote = createStandaloneNoteRepository(prisma);
