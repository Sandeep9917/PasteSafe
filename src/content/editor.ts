import { CARET_MS, isTextField, wait } from './insert';

const BLOCKS = new Set(['P', 'DIV', 'LI', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const SEND_LABEL = /\b(?:send|submit)\b/i;

interface Piece {
  node: Text;
  start: number;
}

/** Reads a rich editor line by line, and remembers which node each part came from. */
function readPieces(editor: HTMLElement): { text: string; pieces: Piece[] } {
  const pieces: Piece[] = [];
  let text = '';
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node instanceof Text) {
      pieces.push({ node, start: text.length });
      text += node.data;
    } else if (node.nodeName === 'BR' || (BLOCKS.has(node.nodeName) && text && !text.endsWith('\n'))) {
      text += '\n';
    }
  }
  return { text, pieces };
}

export function readEditor(editor: HTMLElement): string {
  return isTextField(editor) ? editor.value : readPieces(editor).text;
}

function select(editor: HTMLElement, start: number, end: number): void {
  editor.focus();
  if (isTextField(editor)) return editor.setSelectionRange(start, end);

  const { pieces } = readPieces(editor);
  const first = pieces.findLast((piece) => piece.start <= start);
  const last = pieces.findLast((piece) => piece.start < end);
  if (!first || !last) return;
  window
    .getSelection()
    ?.setBaseAndExtent(first.node, start - first.start, last.node, Math.min(end - last.start, last.node.length));
}

/** Replaces part of the text as if typed over, so the rest keeps its formatting. Reports whether it worked. */
export async function replaceText(editor: HTMLElement, start: number, end: number, text: string): Promise<boolean> {
  const before = readEditor(editor);
  // Twice, for the same reason as in `paste`.
  for (let i = 0; i < 2; i++) {
    select(editor, start, end);
    await wait(CARET_MS);
  }
  if (!editor.isConnected || readEditor(editor) !== before) return false;
  document.execCommand('insertText', false, text);
  await wait(CARET_MS);
  return readEditor(editor) === before.slice(0, start) + text + before.slice(end);
}

/** The send button that was clicked, if any. Sites share no markup, so this goes by names. */
export function sendButtonFrom(event: Event): HTMLElement | null {
  const target = event.composedPath()[0];
  const button = target instanceof Element ? target.closest<HTMLElement>('button, [role="button"], input[type="submit"]') : null;
  if (!button) return null;
  if (button instanceof HTMLButtonElement && button.form && button.type === 'submit') return button;
  const names = ['aria-label', 'title', 'data-testid', 'id', 'class'].map((name) => button.getAttribute(name) ?? '');
  return SEND_LABEL.test([...names, button.textContent].join(' ').replace(/[_-]/g, ' ')) ? button : null;
}

/** The closest text box with something in it. */
export function editorNear(button: HTMLElement): HTMLElement | null {
  for (let parent = button.parentElement; parent; parent = parent.parentElement) {
    for (const editor of parent.querySelectorAll<HTMLElement>('textarea, [contenteditable]')) {
      const editable = isTextField(editor) || editor.isContentEditable;
      if (editable && editor.checkVisibility() && readEditor(editor).trim()) return editor;
    }
  }
  return null;
}
