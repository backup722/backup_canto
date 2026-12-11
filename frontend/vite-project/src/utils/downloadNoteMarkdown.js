import { BlockNoteEditor } from '@blocknote/core';
import { noteSchema } from './noteSchema';

export function downloadNoteMarkdown(blocks, title, kind = 'saved') {
  const markdown = BlockNoteEditor.create({ schema: noteSchema }).blocksToMarkdownLossy(blocks);
  const safeTitle = [...(title ?? '').replace(/[^\p{L}\p{N}\p{M} ._()-]/gu, '-')]
    .slice(0, 55).join('').replace(/^[.\s-]+|[.\s-]+$/g, '') || 'Video';
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeTitle}-${kind === 'draft' ? 'draft-' : ''}notes.md`;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
