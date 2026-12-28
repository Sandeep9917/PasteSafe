import { detect, Masker } from '../detector/detect';
import { DEFAULT_SETTINGS, loadSettings, onSettingsChange } from '../settings';
import { askUser, showNotice } from './dialog';
import { captureCaret, copyClipboard, paste, textClipboard } from './insert';

const masker = new Masker();
// Protect the user straight away; saved settings arrive a moment later.
let settings = DEFAULT_SETTINGS;
let dialogOpen = false;
/** Text the user already chose to paste as it is, when we need them to press the keys again. */
let approvedText: string | null = null;

void loadSettings().then((loaded) => (settings = loaded));
onSettingsChange((changed) => (settings = changed));

function block(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

async function onPaste(event: ClipboardEvent): Promise<void> {
  // Untrusted events come from scripts, including our own replayed paste.
  if (!event.isTrusted || !event.clipboardData || !settings.enabled) return;
  if (dialogOpen) return block(event);

  const target = event.composedPath()[0];
  if (!target || (target instanceof HTMLInputElement && target.type === 'password')) return;

  const text = event.clipboardData.getData('text/plain');
  if (text === approvedText) {
    approvedText = null;
    return;
  }
  const findings = detect(text, (category) => !settings.disabledCategories.includes(category));
  if (findings.length === 0) return;

  // Everything up to the first await must stay synchronous, or the paste goes through.
  block(event);
  const original = copyClipboard(event.clipboardData);
  const caret = captureCaret();

  dialogOpen = true;
  const choice = await askUser(findings).finally(() => (dialogOpen = false));

  if (choice === 'cancel') return caret.restore();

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

// Capture on window at document_start runs before the site's own handlers.
window.addEventListener('paste', (event) => void onPaste(event), true);
