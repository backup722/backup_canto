import { useCallback, useContext } from 'react';
import { BlockNoteView, ShadCNDefaultComponents } from '@blocknote/shadcn';
import { BasicTextStyleButton, BlockNoteViewEditor, BlockTypeSelect, DragHandleMenu,
  FormattingToolbar, NestBlockButton, RemoveBlockItem, SideMenu, SideMenuController, UnnestBlockButton, useCreateBlockNote } from '@blocknote/react';
import NoteLinkButton from './NoteLinkButton';
import { ThemeContext } from '../store/useTheme';
import { noteSchema } from '../utils/noteSchema';
import { isSafeNoteLink, normalizeLegacyNote, NOTE_LIMITS } from '../utils/noteDocument';
import '@blocknote/shadcn/style.css';
import './NoteEditor.css';

const defaultSelect = ShadCNDefaultComponents.Select;
const noteComponents = {
  Select: {
    ...defaultSelect,
    SelectTrigger: props => <defaultSelect.SelectTrigger aria-label="Block type" {...props} />,
  },
};

function NoteDragMenu() {
  return <DragHandleMenu><RemoveBlockItem>Delete block</RemoveBlockItem></DragHandleMenu>;
}
function NoteSideMenu(props) { return <SideMenu {...props} dragHandleMenu={NoteDragMenu} />; }

export default function RichNoteEditor({ initialContent, onChange, disabled = false, portalElement }) {
  const appTheme = useContext(ThemeContext);
  const theme = (appTheme?.resolved ?? document.documentElement.dataset.theme) === 'light' ? 'light' : 'dark';
  const blocks = normalizeLegacyNote(initialContent);
  const editor = useCreateBlockNote({ schema: noteSchema,
    initialContent: blocks.length ? structuredClone(blocks) : undefined, trailingBlock: false,
    links: { isValidLink: isSafeNoteLink, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      onClick: (event) => {
        event.preventDefault();
        const href = event.target.closest?.('a')?.getAttribute('href');
        if (isSafeNoteLink(href)) window.open(href, '_blank', 'noopener,noreferrer');
        return true;
      } },
    _tiptapOptions: { editorProps: { attributes: { 'aria-label': 'Your notes', 'aria-describedby': 'note-editor-help', role: 'textbox', 'aria-multiline': 'true' } } },
  });
  const change = useCallback(() => {
    const updates = [];
    const stack = editor.document.map((block) => ({ block, depth: 1 }));
    let visited = 0;
    while (stack.length && visited++ < NOTE_LIMITS.blocks) {
      const { block, depth } = stack.pop();
      const props = {};
      for (const key of ['backgroundColor', 'textColor']) {
        if (block.props[key] && block.props[key] !== 'default') props[key] = 'default';
      }
      if (block.type === 'codeBlock' && !/^[A-Za-z0-9_+.-]{1,64}$/.test(block.props.language)) props.language = 'text';
      if (Object.keys(props).length) updates.push([block, props]);
      if (depth < NOTE_LIMITS.depth) for (const child of block.children) stack.push({ block: child, depth: depth + 1 });
    }
    if (updates.length) editor.transact(() => { for (const [block, props] of updates) editor.updateBlock(block, { props }); });
    onChange(editor.document);
  }, [editor, onChange]);

  const openLink = (event) => {
    const anchor = event.target.closest?.('a');
    if (!anchor) return;
    event.preventDefault(); event.stopPropagation();
    const href = anchor.getAttribute('href');
    if (!disabled && isSafeNoteLink(href)) window.open(href, '_blank', 'noopener,noreferrer');
  };

  return <BlockNoteView shadCNComponents={noteComponents} editor={editor} theme={theme} onChange={change} onClickCapture={openLink} onAuxClickCapture={openLink} editable={!disabled} autoFocus
    className="note-block-editor" renderEditor={false} formattingToolbar={false} sideMenu={false}
    emojiPicker={false} filePanel={false} tableHandles={false} comments={false}
    slashMenu={!disabled} linkToolbar={false} portalElements={{ default: portalElement }}>
    <fieldset disabled={disabled} className="note-format-controls" aria-label="Note formatting">
      <FormattingToolbar>
        <BlockTypeSelect />
        {['bold', 'italic', 'underline', 'strike', 'code'].map((style) => <BasicTextStyleButton key={style} basicTextStyle={style} />)}
        <NoteLinkButton /><span className="note-indent-group" role="group" aria-label="Indentation"><NestBlockButton /><UnnestBlockButton /></span>
      </FormattingToolbar>
    </fieldset>
    <BlockNoteViewEditor />
    {!disabled && <SideMenuController sideMenu={NoteSideMenu} />}
  </BlockNoteView>;
}
