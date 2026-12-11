/* eslint-disable no-control-regex */
export const NOTE_FORMAT_VERSION = 1;
export const NOTE_LIMITS = Object.freeze({ words: 5000, bytes: 160 * 1024, blocks: 500, depth: 6, inlineNodes: 5000, characters: 50000 });
const WHITESPACE = /[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/u;
const NON_WHITESPACE = /[^\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]/u;
const INVALID_UNICODE = /[\u0000\uD800-\uDFFF]/u;

export function normalizeLegacyNote(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || value === '') return [];
  return [{ id: 'legacy-note', type: 'paragraph', props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
    content: [{ type: 'text', text: value, styles: {} }], children: [] }];
}

export function canonicalizeNote(value) {
  const blocks = normalizeLegacyNote(value);
  const result = inspectNote(blocks);
  return !result.error && result.empty ? [] : blocks;
}
export const hasNote = (value) => canonicalizeNote(value).length > 0;
const stableDocument = (value) => JSON.stringify(value, (_, part) =>
  part && typeof part === "object" && !Array.isArray(part)
    ? Object.fromEntries(Object.keys(part).sort().map(key => [key, part[key]])) : part);
export const notesEqual = (left, right) => {
  if (inspectNote(left).error || inspectNote(right).error) return false;
  return stableDocument(canonicalizeNote(left)) === stableDocument(canonicalizeNote(right));
};

export function isSafeNoteLink(href) {
  if (typeof href !== 'string' || href.length > 2048 || INVALID_UNICODE.test(href) || !/^https?:\/\/[^/\\?#]+/i.test(href) || href.includes('\\') || /[\u0000-\u0020\u007F]/u.test(href)) return false;
  try { return ['http:', 'https:'].includes(new URL(href).protocol); } catch { return false; }
}

export function inspectNote(value) {
  const blocks = normalizeLegacyNote(value), texts = [], seen = new WeakSet();
  const stats = { words: 0, bytes: 0, blocks: 0, depth: 0, inlineNodes: 0, characters: 0, empty: true, error: '' };
  const fail = (error) => ({ ...stats, error });
  const stack = blocks.map((block) => ({ block, level: 1 })).reverse();
  if (blocks.length > NOTE_LIMITS.blocks) return fail('Keep this note to 500 blocks or fewer.');
  while (stack.length) {
    const { block, level } = stack.pop();
    if (!block || typeof block !== 'object' || seen.has(block) || !Array.isArray(block.content) || !Array.isArray(block.children)) return fail('This note has an unsupported document structure.');
    seen.add(block); stats.blocks++; stats.depth = Math.max(stats.depth, level);
    if (stats.blocks > NOTE_LIMITS.blocks) return fail('Keep this note to 500 blocks or fewer.');
    if (level > NOTE_LIMITS.depth) return fail('Use no more than 6 levels of nested blocks.');
    if (block.type !== 'paragraph' || Object.entries(block.props || {}).some(([key, item]) => item !== ({ backgroundColor: 'default', textColor: 'default', textAlignment: 'left' })[key])) stats.empty = false;
    const inline = [...block.content].reverse();
    let text = '';
    while (inline.length) {
      const node = inline.pop();
      if (!node || typeof node !== 'object' || seen.has(node)) return fail('This note has an unsupported document structure.');
      seen.add(node); stats.inlineNodes++;
      if (stats.inlineNodes > NOTE_LIMITS.inlineNodes) return fail('This note has too many separate text or link runs. Simplify the formatting.');
      if (node.type === 'link') {
        stats.empty = false;
        if (!isSafeNoteLink(node.href)) return fail('Links must be complete http:// or https:// addresses, up to 2,048 characters (UTF-16 units), without invalid Unicode.');
        if (!Array.isArray(node.content) || node.content.some((child) => child?.type !== 'text')) return fail('This note has an unsupported link structure.');
        inline.push(...[...node.content].reverse());
      } else {
        if (node.type !== 'text' || typeof node.text !== 'string') return fail('This note has an unsupported text structure.');
        if (node.text.length > NOTE_LIMITS.characters * 2) return fail('Keep this note to 50,000 characters (Unicode code points) or fewer.');
        stats.characters += [...node.text].length;
        if (stats.characters > NOTE_LIMITS.characters) return fail('Keep this note to 50,000 characters (Unicode code points) or fewer.');
        text += node.text;
        if (NON_WHITESPACE.test(node.text) || Object.values(node.styles || {}).some((enabled) => enabled !== false)) stats.empty = false;
      }
    }
    texts.push(text);
    if (block.children.length + stats.blocks > NOTE_LIMITS.blocks) return fail('Keep this note to 500 blocks or fewer.');
    for (let index = block.children.length - 1; index >= 0; index--) stack.push({ block: block.children[index], level: level + 1 });
  }
  stats.words = texts.join(' ').split(WHITESPACE).filter(Boolean).length;
  if (stats.words > NOTE_LIMITS.words) return fail('Keep this note to 5,000 words or fewer.');
  let invalidUnicode = false;
  try {
    const serialized = JSON.stringify(blocks, (key, item) => {
      if (INVALID_UNICODE.test(key) || (typeof item === 'string' && INVALID_UNICODE.test(item))) invalidUnicode = true;
      return item;
    });
    stats.bytes = new TextEncoder().encode(serialized).length;
  }
  catch { return fail('This note has an unsupported document structure.'); }
  if (invalidUnicode) return fail('Notes cannot contain NUL or invalid Unicode characters.');
  if (stats.bytes > NOTE_LIMITS.bytes) return fail('This note is too large. Use at most 160 KiB of serialized UTF-8 JSON.');
  return stats;
}

export function noteFields(value = {}) {
  return { noteContent: value.noteContent == null ? null : normalizeLegacyNote(value.noteContent),
    noteRevision: Number.isSafeInteger(value.noteRevision) && value.noteRevision >= 0 ? value.noteRevision : 0,
    noteFormatVersion: value.noteFormatVersion ?? NOTE_FORMAT_VERSION,
    wordCount: Number.isSafeInteger(value.wordCount) ? value.wordCount : inspectNote(value.noteContent).words };
}
