import { detect, Masker, type Finding } from '../detector/detect';
import { DEFAULT_SETTINGS, loadSettings, onSettingsChange } from '../settings';
import { askUser, showNotice } from './dialog';
import { editorNear, readEditor, replaceText, sendButtonFrom } from './editor';
import { MAX_FILE_SIZE, mayBeText, readText, withText } from './files';
import { captureCaret, caretAtDrop, copyClipboard, editorFrom, paste, textClipboard, wait, type Caret } from './insert';

/** Time for the page to clear its text box after a message is sent. */
const SEND_MS = 600;

const masker = new Masker();
// Protect the user straight away; saved settings arrive a moment later.
let settings = DEFAULT_SETTINGS;
/** True while a dialog is open or a check is running. */
let busy = false;
let dragStartedHere = false;
/** Text the user already chose to paste as it is, when we need them to press the keys again. */
let approvedText: string | null = null;
/** Values the user let through, so that sending doesn't ask about them again. */
const approvedValues = new Set<string>();

void loadSettings().then((loaded) => (settings = loaded));
onSettingsChange((changed) => (settings = changed));

function block(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

const find = (text: string) => detect(text, (category) => !settings.disabledCategories.includes(category));

function approve(findings: Finding[]): void {
  for (const { value } of findings) approvedValues.add(value);
}

// Pasted and dropped text

function onPaste(event: ClipboardEvent): void {
  const { clipboardData: data } = event;
  if (!event.isTrusted || !data || !settings.enabled) return;
  if ([...data.files].some(mayBeText)) {
    const target = event.composedPath()[0]!;
    void checkFiles(event, [...data.files], data, (clipboardData) =>
      target.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true, composed: true }),
      ),
    );
  } else {
    void checkText(event, data, captureCaret);
  }
}

function onDrop(event: DragEvent): void {
  const { dataTransfer: data, clientX, clientY } = event;
  // Text dragged from this page is already visible to the chat.
  if (!event.isTrusted || !data || !settings.enabled || dragStartedHere) return;
  if ([...data.items].some((item) => item.webkitGetAsEntry()?.isDirectory)) {
    return showNotice("PasteSafe doesn't check folders. Look through the files before you send them.");
  }
  if ([...data.files].some(mayBeText)) {
    const target = event.composedPath()[0]!;
    void checkFiles(event, [...data.files], data, (dataTransfer) =>
      target.dispatchEvent(
        new DragEvent('drop', { dataTransfer, clientX, clientY, bubbles: true, cancelable: true, composed: true }),
      ),
    );
  } else {
    void checkText(event, data, () => caretAtDrop(event));
  }
}

/** The page never sees a blocked drop, so tell it the drag is over. Otherwise its drop hints stay up. */
function endDrag(event: Event, target: EventTarget): void {
  if (event.type === 'drop') target.dispatchEvent(new DragEvent('dragleave', { bubbles: true, composed: true }));
}

async function checkText(event: Event, data: DataTransfer, findCaret: () => Caret): Promise<void> {
  if (busy) return block(event);

  const target = event.composedPath()[0];
  if (!target || (target instanceof HTMLInputElement && target.type === 'password')) return;

  const text = data.getData('text/plain');
  if (text === approvedText) {
    approvedText = null;
    return;
  }
  const findings = find(text);
  if (findings.length === 0) return;

  // Everything up to the first await must stay synchronous, or the paste goes through.
  block(event);
  const original = copyClipboard(data);
  const previousCaret = captureCaret();
  const caret = findCaret();
  endDrag(event, target);

  busy = true;
  const choice = await askUser(findings, 'paste').finally(() => (busy = false));

  if (choice === 'cancel') return previousCaret.restore();
  if (choice === 'original') approve(findings);

  const result = choice === 'mask' ? masker.mask(text, findings) : text;
  const arrived = await paste(target, caret, choice === 'mask' ? textClipboard(result) : original);
  if (arrived) return;

  // Last resort: a real Ctrl+V always works, so hand the text back to the user.
  if (choice === 'original') approvedText = text;
  try {
    await navigator.clipboard.writeText(result);
    showNotice('If your text is missing, click the chat box and press Ctrl+V (⌘V on Mac). It is ready to paste.');
  } catch {
    showNotice("PasteSafe couldn't paste here. Please copy your text and try again.");
  }
}

// Files

/**
 * Reading a file takes a moment, so the event is always blocked first and
 * repeated afterwards. `repeat` returns false if the page handled it.
 */
async function checkFiles(
  event: Event,
  files: File[],
  source: DataTransfer | null,
  repeat: (data: DataTransfer) => boolean,
  cancel?: () => void,
): Promise<void> {
  block(event);
  if (busy) return cancel?.();
  busy = true;
  try {
    const target = event.composedPath()[0]!;
    const data = source ? copyClipboard(source) : new DataTransfer();
    const text = data.getData('text/plain');
    const textFindings = find(text);
    const checked = await Promise.all(
      files.map(async (file) => {
        const content = await readText(file);
        return { file, content, findings: content === null ? [] : find(content) };
      }),
    );

    const findings = [...textFindings, ...checked.flatMap((item) => item.findings)];
    const names = checked.filter((item) => item.findings.length > 0).map((item) => item.file.name);
    const choice = findings.length > 0 ? await askUser(findings, 'attach', names) : 'original';
    if (choice === 'cancel') {
      endDrag(event, target);
      return cancel?.();
    }

    let result = data;
    if (choice === 'mask' || !source) {
      result = textFindings.length > 0 ? textClipboard(masker.mask(text, textFindings)) : copyText(data);
      for (const { file, content, findings } of checked) {
        const masked = choice === 'mask' && content !== null && findings.length > 0;
        result.items.add(masked ? withText(file, masker.mask(content, findings)) : file);
      }
    }
    if (repeat(result)) showNotice("If your file is missing, add it with the chat's attach button.");

    const tooBig = files.filter((file) => mayBeText(file) && file.size > MAX_FILE_SIZE);
    if (tooBig.length > 0) showNotice(`Too big for PasteSafe to check: ${tooBig.map((file) => file.name).join(', ')}`);
  } finally {
    busy = false;
  }
}

function copyText(source: DataTransfer): DataTransfer {
  const copy = new DataTransfer();
  for (const type of source.types) {
    if (type !== 'Files') copy.setData(type, source.getData(type));
  }
  return copy;
}

function onFilesChosen(event: Event): void {
  const input = event.composedPath()[0];
  if (!event.isTrusted || !settings.enabled || !(input instanceof HTMLInputElement) || input.type !== 'file') return;
  const files = [...(input.files ?? [])];
  if (!files.some(mayBeText)) return;
  // The browser sends `input` and then `change`. One check covers both.
  if (event.type === 'input') return block(event);

  const repeat = ({ files: result }: DataTransfer) => {
    input.files = result;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return false;
  };
  void checkFiles(event, files, null, repeat, () => (input.value = ''));
}

// Typed text

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing) return;
  const editor = editorFrom(event);
  if (!editor || editor instanceof HTMLInputElement) return;
  const { key, code, keyCode, ctrlKey, metaKey } = event;
  void checkMessage(event, editor, () => {
    editor.focus();
    editor.dispatchEvent(
      new KeyboardEvent('keydown', { key, code, keyCode, ctrlKey, metaKey, bubbles: true, cancelable: true, composed: true }),
    );
  });
}

function onClick(event: MouseEvent): void {
  const button = event.isTrusted ? sendButtonFrom(event) : null;
  const editor = button && editorNear(button);
  if (editor) void checkMessage(event, editor, () => button.click());
}

async function checkMessage(event: Event, editor: HTMLElement, send: () => void): Promise<void> {
  if (!event.isTrusted || !settings.enabled) return;
  if (busy) return block(event);

  const text = readEditor(editor);
  const findings = find(text).filter(({ value }) => !approvedValues.has(value));
  if (findings.length === 0) return;

  block(event);
  busy = true;
  try {
    const choice = await askUser(findings, 'send');
    if (choice === 'cancel') return editor.focus();

    if (choice === 'original') {
      approve(findings);
      send();
      await wait(SEND_MS);
      // Some pages ignore keys and clicks made by scripts.
      if (editor.isConnected && readEditor(editor) === text) showNotice('Send your message again. PasteSafe will let it through.');
      return;
    }

    // Name them in reading order, but replace from the end so earlier positions stay right.
    const names = findings.map((finding) => masker.nameFor(finding));
    for (let i = findings.length - 1; i >= 0; i--) {
      if (!(await replaceText(editor, findings[i]!.start, findings[i]!.end, names[i]!))) {
        return showNotice("PasteSafe couldn't mask everything. Nothing was sent. Please edit your message.");
      }
    }
    showNotice('Masked. Check your message, then send it.');
  } finally {
    busy = false;
  }
}

// Capture on window at document_start runs before the site's own handlers.
window.addEventListener('paste', onPaste, true);
window.addEventListener('drop', onDrop, true);
window.addEventListener('input', onFilesChosen, true);
window.addEventListener('change', onFilesChosen, true);
window.addEventListener('keydown', onKeyDown, true);
window.addEventListener('click', onClick, true);
window.addEventListener('dragstart', (event) => (dragStartedHere = event.isTrusted), true);
// The mouse doesn't report moves during a drag. This also covers a missing dragend,
// which happens when the page removes the dragged element.
for (const type of ['dragend', 'pointermove'] as const) {
  window.addEventListener(type, (event) => event.isTrusted && (dragStartedHere = false), true);
}
