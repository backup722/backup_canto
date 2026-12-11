import { z } from "zod";
import { ApplicationError } from "../../errors/application.error.js";

const maxMilliseconds = 2_147_483_647_000;
const milliseconds = z.number().int().min(0).max(maxMilliseconds);
const fields = {
  operationId: z.uuid(),
  title: z.string().max(120).refine(value => !/[\p{Cc}\uD800-\uDFFF]/u.test(value), "Title must be plain text"),
  startMs: milliseconds,
  endMs: milliseconds,
};
const expectedRevision = z.number().int().min(1).max(2_147_483_647);
const ordered = ({ startMs, endMs }: { startMs: number; endMs: number }) => startMs < endMs;

export const clipCreateSchema = z.strictObject({ ...fields, expectedEntryId: z.cuid() }).refine(ordered, "Start must be before end");
export const clipUpdateSchema = z.strictObject({ ...fields, expectedRevision }).refine(ordered, "Start must be before end");
export const clipDeleteSchema = z.strictObject({ operationId: fields.operationId, expectedRevision });

export type ClipRequest =
  | (z.infer<typeof clipCreateSchema> & { kind: "create" })
  | (z.infer<typeof clipUpdateSchema> & { kind: "update"; clipId: string })
  | (z.infer<typeof clipDeleteSchema> & { kind: "delete"; clipId: string });

export type Clip = { id: string; title: string; startMs: number; endMs: number; revision: number };
export type ClipScope = { userId: string; videoId: string; playlistId?: string };

const errors = {
  CLIP_ENTRY_CHANGED: [409, "This video was removed and re-added. Reload clips before saving again."],
  CLIP_REVISION_CONFLICT: [409, "This clip has changed. Reload it before trying again."],
  CLIP_OPERATION_CONFLICT: [409, "This operation ID was already used for a different change."],
  CLIP_QUOTA: [429, "This video entry has reached its saved clip limit."],
  CLIP_OPERATION_QUOTA: [429, "This video entry has reached its daily clip change limit."],
} as const;

export class ClipError extends ApplicationError {
  constructor(readonly code: keyof typeof errors) {
    const [status, message] = errors[code];
    super(message, status, true);
  }
}
