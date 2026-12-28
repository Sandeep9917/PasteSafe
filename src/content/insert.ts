/** Time for the page to react to a paste before we check the result. */
const SETTLE_MS = 300;

/** Time for a rich editor to notice that its caret moved. */
export const CARET_MS = 50;

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chat sites may turn a long paste into an attachment, so the text box stays the same. */
const MAX_RETRY_LENGTH = 1500;

export interface Caret {
  editor: HTMLElement | null;
  restore: () => void;
}

/** Remembers where the user was pasting, because opening the dialog moves focus. */
export function captureCaret(): Caret {
  const active = document.activeElement;
  const editor = active instanceof HTMLElement && active !== document.body ? active : null;
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;

  return {
    editor,
    restore: () => {
      // After a mouse click in the dialog, Chrome reports a text field as focused
      // but refuses to insert into it. Focusing it afresh fixes that. The field
      // remembers its own caret; only rich editors need the range back.
      if (editor && !editor.isContentEditable) editor.blur();
      editor?.focus();
      if (range && editor?.isContentEditable && editor.contains(range.commonAncestorContainer)) {
        selection!.removeAllRanges();
        selection!.addRange(range);
      }
    },
  };
}

/** The text box an event happened in. The outermost editable element is the editor, not a paragraph inside it. */
export function editorFrom(event: Event): HTMLElement | null {
  const inEditor = (node: EventTarget): node is HTMLElement =>
    node instanceof HTMLElement && (isTextField(node) || node.isContentEditable);
  return event.composedPath().filter(inEditor).at(-1) ?? null;
}

/** The place where text was dropped. Must be read before the dialog covers the page. */
export function caretAtDrop(event: DragEvent): Caret {
  const editor = editorFrom(event);
  // Chrome older than 128 doesn't have this. The text then goes to the editor's last caret.
  const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);

  return {
    editor,
    restore: () => {
      if (!editor) return;
      if (isTextField(editor)) editor.blur();
      editor.focus();
      if (!position) return;
      if (isTextField(editor)) {
        if (position.offsetNode === editor) editor.setSelectionRange(position.offset, position.offset);
      } else if (editor.contains(position.offsetNode)) {
        window.getSelection()?.collapse(position.offsetNode, position.offset);
      }
    },
  };
}

/** Copies clipboard contents, which the browser clears once the event ends. */
export function copyClipboard(source: DataTransfer): DataTransfer {
  const copy = new DataTransfer();
  for (const type of source.types) {
    if (type !== 'Files') copy.setData(type, source.getData(type));
  }
  for (const file of source.files) copy.items.add(file);
  return copy;
}

export function textClipboard(text: string): DataTransfer {
  const data = new DataTransfer();
  data.setData('text/plain', text);
  return data;
}

export function isTextField(node: HTMLElement): node is HTMLTextAreaElement | HTMLInputElement {
  return node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement;
}

function contentOf(editor: HTMLElement): string {
  return isTextField(editor) ? editor.value : (editor.textContent ?? '');
}

/**
 * Inserts the text and reports whether it arrived.
 *
 * 1. Replay a paste event. Rich editors (ProseMirror, Quill, Lexical) handle it themselves.
 * 2. If the text box didn't change, insert as if typed. Some pages ignore paste
 *    events that come from scripts, and some cancel them without inserting.
 */
export async function paste(target: EventTarget, caret: Caret, data: DataTransfer): Promise<boolean> {
  const { editor } = caret;
  // The page may have rebuilt its text box while the dialog was open.
  if (!editor?.isConnected) return false;

  const text = data.getData('text/plain');
  const before = contentOf(editor);
  const arrived = async () => {
    await wait(SETTLE_MS);
    return contentOf(editor) !== before;
  };

  // Twice, because ProseMirror puts its old caret back shortly after it gets focus.
  for (let i = 0; i < 2; i++) {
    caret.restore();
    await wait(CARET_MS);
  }
  if (!editor.isConnected) return false;
  const liveTarget = target instanceof Node && target.isConnected ? target : editor;
  const event = new ClipboardEvent('paste', {
    clipboardData: data,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  const handledByPage = !liveTarget.dispatchEvent(event);
  if (handledByPage) {
    if (await arrived()) return true;
    if (text.length > MAX_RETRY_LENGTH) return false;
    caret.restore();
  }

  // Lexical undoes line breaks inserted this way, which would jumble the lines.
  if (text.includes('\n') && editor.hasAttribute('data-lexical-editor')) return false;

  document.execCommand('insertText', false, text);
  return arrived();
}
