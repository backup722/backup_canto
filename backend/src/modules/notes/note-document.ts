import { z } from "zod";

export const NOTE_LIMITS = Object.freeze({
  words: 5_000, documentBytes: 160 * 1024, blocks: 500, depth: 6,
  inlineNodes: 5_000, textCodePoints: 50_000, idLength: 128, urlLength: 2_048,
});

export const NOTE_WHITESPACE = /[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/u;
const onlyWhitespace = /^[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]*$/u;

export function isSafeNoteUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\\?#]+/i.test(value) || /[\u0000-\u0020\u007F\\]/u.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch { return false; }
}

export function preflightNoteDocument(document: unknown): string | null {
  if (!Array.isArray(document)) return "Notes must be an array of blocks";
  const stack: { value: unknown; depth: number }[] = [{ value: document, depth: 0 }];
  let nodes = 0;
  let bytes = 0;
  let invalidUnicode = false;
  const stringBytes = (value: string): number => {
    if (value.length > NOTE_LIMITS.documentBytes) return Infinity;
    for (const character of value) {
      const point = character.codePointAt(0)!;
      if (point === 0 || (point >= 0xD800 && point <= 0xDFFF)) { invalidUnicode = true; return Infinity; }
    }
    return Buffer.byteLength(JSON.stringify(value), "utf8");
  };
  while (stack.length) {
    const item = stack.pop()!;
    if (++nodes > 40_000 || item.depth > 20) return "Notes contain excessive nesting or structure";
    const value = item.value;
    if (typeof value === "string") bytes += stringBytes(value);
    else if (value === null || typeof value === "boolean") bytes += String(value).length;
    else if (typeof value === "number" && Number.isFinite(value)) bytes += String(value).length;
    else if (value && typeof value === "object") {
      if (Array.isArray(value) && value.length > 10_000) return "Notes contain excessive structure";
      if (!Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return "Notes must contain plain JSON objects";
      const entries = Array.isArray(value) ? Array.from(value, (child) => [null, child] as const) : Object.entries(value);
      if (entries.length > 10_000 || stack.length + entries.length > 40_000) return "Notes contain excessive structure";
      bytes += 2 + Math.max(0, entries.length - 1);
      for (const [key, child] of entries) {
        if (key !== null) bytes += stringBytes(key) + 1;
        stack.push({ value: child, depth: item.depth + 1 });
      }
    } else return "Notes must contain valid JSON values";
    if (invalidUnicode) return "Notes cannot contain NUL or invalid Unicode characters";
    if (bytes > NOTE_LIMITS.documentBytes) return "Notes cannot exceed 160 KiB of serialized UTF-8 JSON";
  }
  const blocks = document.map((block) => ({ block, depth: 1 }));
  let count = 0;
  while (blocks.length) {
    const { block, depth } = blocks.pop()!;
    if (++count > NOTE_LIMITS.blocks) return "Notes cannot exceed 500 blocks";
    if (depth > NOTE_LIMITS.depth) return "Notes cannot exceed 6 block levels";
    if (block && typeof block === "object" && Array.isArray(block.children)) {
      for (const child of block.children) blocks.push({ block: child, depth: depth + 1 });
    }
  }
  return null;
}

const stylesSchema = z.strictObject({
  bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional(),
  strike: z.boolean().optional(), code: z.boolean().optional(),
});
const textSchema = z.strictObject({ type: z.literal("text"), text: z.string(), styles: stylesSchema });
const linkSchema = z.strictObject({
  type: z.literal("link"), href: z.string().min(1).max(NOTE_LIMITS.urlLength).refine(isSafeNoteUrl, "Links must use a valid http or https URL"),
  content: z.array(textSchema),
});
const inlineSchema = z.discriminatedUnion("type", [textSchema, linkSchema]);
export type NoteText = z.infer<typeof textSchema>;
export type NoteInline = z.infer<typeof inlineSchema>;

const colors = { backgroundColor: z.literal("default"), textColor: z.literal("default") };
const textProps = { ...colors, textAlignment: z.enum(["left", "center", "right", "justify"]) };
const properties = {
  paragraph: z.strictObject(textProps),
  heading: z.strictObject({ ...textProps, level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  bulletListItem: z.strictObject(textProps),
  numberedListItem: z.strictObject({ ...textProps, start: z.number().int().min(1).max(1_000_000).optional() }),
  checkListItem: z.strictObject({ ...textProps, checked: z.boolean() }),
  quote: z.strictObject(colors),
  codeBlock: z.strictObject({ language: z.string().regex(/^[A-Za-z0-9_+.-]{1,64}$/) }),
};
type NoteBlockType = keyof typeof properties;
export type NoteBlock = {
  [T in NoteBlockType]: {
    id: string; type: T; props: z.infer<(typeof properties)[T]>; content: NoteInline[]; children: NoteBlock[];
  }
}[NoteBlockType];
const common = {
  id: z.string().min(1).max(NOTE_LIMITS.idLength),
  content: z.array(inlineSchema),
  children: z.array(z.lazy(() => blockSchema)),
};
const blockSchema: z.ZodType<NoteBlock> = z.discriminatedUnion("type", [
  z.strictObject({ ...common, type: z.literal("paragraph"), props: properties.paragraph }),
  z.strictObject({ ...common, type: z.literal("heading"), props: properties.heading }),
  z.strictObject({ ...common, type: z.literal("bulletListItem"), props: properties.bulletListItem }),
  z.strictObject({ ...common, type: z.literal("numberedListItem"), props: properties.numberedListItem }),
  z.strictObject({ ...common, type: z.literal("checkListItem"), props: properties.checkListItem }),
  z.strictObject({ ...common, type: z.literal("quote"), props: properties.quote }),
  z.strictObject({ ...common, type: z.literal("codeBlock"), props: properties.codeBlock,
    content: z.array(z.strictObject({ type: z.literal("text"), text: z.string(), styles: z.strictObject({}) })),
  }),
]);

export function getNoteMetrics(document: NoteBlock[]) {
  let wordCount = 0;
  let textCodePoints = 0;
  let inlineNodes = 0;
  let semanticallyEmpty = true;
  const ids = new Set<string>();
  let duplicateId = false;
  const stack = [...document];
  while (stack.length) {
    const block = stack.pop()!;
    if (ids.has(block.id)) duplicateId = true;
    ids.add(block.id);
    let visibleText = "";
    if (block.type !== "paragraph" || block.props.textAlignment !== "left") semanticallyEmpty = false;
    for (const inline of block.content) {
      inlineNodes++;
      const runs = inline.type === "text" ? [inline] : inline.content;
      if (inline.type === "link") { inlineNodes += runs.length; semanticallyEmpty = false; }
      for (const run of runs) {
        visibleText += run.text;
        if (Object.values(run.styles).some(Boolean)) semanticallyEmpty = false;
      }
    }
    wordCount += visibleText.split(NOTE_WHITESPACE).filter(Boolean).length;
    textCodePoints += Array.from(visibleText).length;
    if (!onlyWhitespace.test(visibleText)) semanticallyEmpty = false;
    stack.push(...block.children);
  }
  return { wordCount, textCodePoints, inlineNodes, duplicateId, semanticallyEmpty };
}

export const noteDocumentSchema = z.unknown().check((context) => {
  const error = preflightNoteDocument(context.value);
  if (error) context.issues.push({ code: "custom", input: context.value, message: error });
}).pipe(z.array(blockSchema).check((context) => {
  const metrics = getNoteMetrics(context.value);
  const issue = (message: string) => context.issues.push({ code: "custom", input: context.value, message });
  if (metrics.wordCount > NOTE_LIMITS.words) issue("Notes cannot exceed 5,000 words");
  if (metrics.textCodePoints > NOTE_LIMITS.textCodePoints) issue("Notes cannot exceed 50,000 text code points");
  if (metrics.inlineNodes > NOTE_LIMITS.inlineNodes) issue("Notes cannot exceed 5,000 inline nodes");
  if (metrics.duplicateId) issue("Block IDs must be unique within a note");
  if (Buffer.byteLength(JSON.stringify(context.value), "utf8") > NOTE_LIMITS.documentBytes) issue("Notes cannot exceed 160 KiB of serialized UTF-8 JSON");
}));

export const noteSchema = z.strictObject({
  notes: noteDocumentSchema.transform((document) => getNoteMetrics(document).semanticallyEmpty ? [] : document),
  expectedRevision: z.number().int().min(0).max(2_147_483_647),
  formatVersion: z.literal(1),
});
export type NoteSaveBody = z.infer<typeof noteSchema>;
