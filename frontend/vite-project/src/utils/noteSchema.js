import { BlockNoteSchema, createHeadingBlockSpec, createCodeBlockSpec, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';

const textBlockNames = ['paragraph', 'bulletListItem', 'numberedListItem', 'checkListItem', 'quote'];
const blockSpecs = Object.fromEntries(textBlockNames.map((name) => [name, defaultBlockSpecs[name]]));
blockSpecs.heading = createHeadingBlockSpec({ levels: [1, 2, 3], allowToggleHeadings: false });
blockSpecs.codeBlock = createCodeBlockSpec({ defaultLanguage: 'text', supportedLanguages: { text: { name: 'Plain text' } } });
for (const [name, spec] of Object.entries(blockSpecs)) {
  const propSchema = Object.fromEntries(Object.entries(spec.config.propSchema).map(([key, config]) => [key,
    ['backgroundColor', 'textColor'].includes(key) ? { ...config, values: ['default'] } : config]));
  blockSpecs[name] = { ...spec, config: { ...spec.config, propSchema } };
}
export const noteSchema = BlockNoteSchema.create({ blockSpecs,
  styleSpecs: Object.fromEntries(['bold', 'italic', 'underline', 'strike', 'code'].map((name) => [name, defaultStyleSpecs[name]])),
});
