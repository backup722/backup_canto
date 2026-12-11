import { useState } from 'react';
import { useBlockNoteEditor, useComponentsContext, useEditorState, usePortalElement } from '@blocknote/react';
import { isSafeNoteLink } from '../utils/noteDocument';

export default function NoteLinkButton() {
  const editor = useBlockNoteEditor(), Components = useComponentsContext(), portalElement = usePortalElement();
  const [open, setOpen] = useState(false), [href, setHref] = useState('');
  const enabled = useEditorState({ editor, selector: ({ editor: current }) => current.isEditable && !current.prosemirrorState.selection.empty });
  const valid = isSafeNoteLink(href);
  const setPopoverOpen = (next) => {
    if (next) setHref(editor.getSelectedLinkUrl() || '');
    setOpen(next);
    if (!next) editor.focus();
  };
  const apply = (event) => {
    event.preventDefault();
    if (!valid || !editor.isEditable) return;
    editor.createLink(href);
    setPopoverOpen(false);
  };
  return <Components.Generic.Popover.Root open={open} onOpenChange={setPopoverOpen} portalElement={portalElement}>
    <Components.Generic.Popover.Trigger>
      <Components.FormattingToolbar.Button data-test="createLink" className="bn-button" label="Create or edit link"
        mainTooltip="Select text to add or edit a link" isDisabled={!enabled}>Link</Components.FormattingToolbar.Button>
    </Components.Generic.Popover.Trigger>
    <Components.Generic.Popover.Content className="bn-popover-content bn-form-popover" variant="form-popover">
      <form onSubmit={apply} className="note-link-form">
        <label htmlFor="note-link-url">Link URL</label>
        <input id="note-link-url" type="url" autoFocus maxLength={2048} value={href} onChange={(event) => setHref(event.target.value)}
          placeholder="https://example.com" aria-describedby="note-link-help" aria-invalid={Boolean(href) && !valid} />
        <p id="note-link-help" className="text-sm text-text-2">Use a complete http:// or https:// address.</p>
        <div className="flex justify-end gap-2"><button type="button" className="control" onClick={() => setPopoverOpen(false)}>Cancel link</button>
          <button type="submit" className="control bg-brand text-on-brand disabled:opacity-50" disabled={!valid}>Apply link</button></div>
      </form>
    </Components.Generic.Popover.Content>
  </Components.Generic.Popover.Root>;
}
