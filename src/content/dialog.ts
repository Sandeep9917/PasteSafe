import type { Finding } from '../detector/detect';

export type Choice = 'mask' | 'original' | 'cancel';
export type Action = 'paste' | 'send' | 'attach';

const BUTTONS = {
  paste: { mask: 'Mask and paste', original: 'Paste anyway' },
  // Masked text goes back to the text box, so the user can read it before sending.
  send: { mask: 'Mask', original: 'Send anyway' },
  attach: { mask: 'Mask and attach', original: 'Attach anyway' },
};

const STYLES = `
  :host { all: initial; }
  dialog, .notice {
    box-sizing: border-box; border: 0; border-radius: 10px; background: #fff; color: #1a1a1a;
    font: 14px/1.5 system-ui, sans-serif; box-shadow: 0 8px 32px rgb(0 0 0 / 30%);
  }
  dialog { width: min(340px, calc(100vw - 32px)); padding: 20px; }
  dialog::backdrop { background: rgb(0 0 0 / 30%); }
  h2 { margin: 0; overflow-wrap: anywhere; font-size: 15px; font-weight: 600; }
  p { margin: 2px 0 12px; }
  .actions { display: flex; flex-wrap: wrap; gap: 4px 20px; }
  button {
    min-height: 32px; padding: 0; border: 0; background: none; color: inherit;
    font: inherit; cursor: pointer;
  }
  button:hover, button:focus-visible { outline: 0; text-decoration: underline; text-underline-offset: 4px; }
  .notice {
    position: fixed; z-index: 2147483647; top: 20px; left: 50%; transform: translateX(-50%);
    width: max-content; max-width: min(420px, calc(100vw - 32px)); padding: 12px 16px;
  }
  @media (prefers-color-scheme: dark) {
    dialog, .notice { background: #2a2a2a; color: #f0f0f0; }
  }
`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function askUser(findings: Finding[], action: Action, fileNames: string[] = []): Promise<Choice> {
  return new Promise((resolve) => {
    const host = element('pastesafe-dialog' as 'div');
    // Closed, so scripts on the page can't read or change it.
    const root = host.attachShadow({ mode: 'closed' });
    const dialog = element('dialog');
    dialog.setAttribute('aria-labelledby', 'title');

    const count = findings.length;
    const title = element('h2', `${count} sensitive item${count === 1 ? '' : 's'} found${fileNames.length > 0 ? ` in ${fileNames.join(', ')}` : ''}`);
    title.id = 'title';

    const labels = [...new Set(findings.map((finding) => finding.label))];

    const finish = (choice: Choice) => {
      dialog.close();
      host.remove();
      resolve(choice);
    };
    const button = (text: string, choice: Choice) => {
      const node = element('button', text);
      node.addEventListener('click', (event) => event.isTrusted && finish(choice));
      return node;
    };

    const mask = button(BUTTONS[action].mask, 'mask');
    mask.autofocus = true;
    const actions = element('div');
    actions.className = 'actions';
    actions.append(mask, button(BUTTONS[action].original, 'original'), button('Cancel', 'cancel'));

    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish('cancel');
    });
    // Keep typing in the dialog from triggering the site's keyboard shortcuts.
    for (const type of ['keydown', 'keypress', 'keyup']) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }

    // Holding Enter to send must not also press the focused button.
    host.addEventListener('keydown', (event) => event.repeat && event.preventDefault());

    dialog.append(title, element('p', labels.join(', ')), actions);
    root.append(element('style', STYLES), dialog);
    document.documentElement.append(host);
    dialog.showModal();
  });
}

export function showNotice(message: string): void {
  document.querySelector('pastesafe-notice')?.remove();
  const host = element('pastesafe-notice' as 'div');
  const notice = element('div', message);
  notice.className = 'notice';
  notice.setAttribute('role', 'alert');
  host.attachShadow({ mode: 'closed' }).append(element('style', STYLES), notice);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 10_000);
}
