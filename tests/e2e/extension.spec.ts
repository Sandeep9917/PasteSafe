import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';

const DIST = path.resolve('dist');
// Chrome derives the ID of an unpacked extension from its folder path.
const EXTENSION_ID = createHash('sha256')
  .update(DIST)
  .digest('hex')
  .slice(0, 32)
  .replace(/./g, (hex) => String.fromCharCode(97 + parseInt(hex, 16)));

const editors = buildSync({ entryPoints: ['tests/e2e/editors.ts'], bundle: true, write: false }).outputFiles[0]!.text;
const PAGE = `<!doctype html><meta charset="utf-8"><style>.ql-clipboard{position:absolute;left:-9999px}
  body{font:16px system-ui;padding:40px}#editor>*{border:1px solid #999;border-radius:8px;padding:12px;width:600px;min-height:80px;white-space:pre-wrap}</style>
  <h1>Fake chat page</h1><div id="editor"></div><button id="send" aria-label="Send message">➤</button>
  <input type="file" id="file" multiple><pre id="sent"></pre><pre id="files"></pre><script>${editors.replaceAll('</script', '<\\/script')}</script>`;

const test = base.extend<{ context: BrowserContext; page: Page }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await context.route(/^https:/, (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => use(await context.newPage()),
});

const SITES = {
  textarea: { url: 'https://chatgpt.com/', input: 'textarea' },
  ProseMirror: { url: 'https://claude.ai/', input: '.ProseMirror' },
  Quill: { url: 'https://gemini.google.com/', input: '.ql-editor' },
  Lexical: { url: 'https://www.perplexity.ai/', input: '.lexical' },
};

const dialog = (page: Page) => page.locator('pastesafe-dialog');

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press('ControlOrMeta+V');
}

/** Drops text from outside the browser. `where` picks a side of the text box. */
async function drop(page: Page, input: string, text: string, where: 'start' | 'end'): Promise<void> {
  const { x, y } = await page.locator(input).evaluate((node, side) => {
    // Rich editors keep the text in a paragraph. A textarea is its own line.
    const line = node.querySelector('p') ?? node;
    const box = line.getBoundingClientRect();
    const padding = line === node ? 14 : 1;
    return { x: side === 'start' ? box.left + padding : box.right - padding, y: box.top + padding + 6 };
  }, where);
  const session = await page.context().newCDPSession(page);
  const data = { items: [{ mimeType: 'text/plain', data: text }], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await session.send('Input.dispatchDragEvent', { type, x, y, data });
  }
}

/** Clicks with a real mouse. The dialog is closed to scripts, so find the button through accessibility. */
async function click(page: Page, name: string): Promise<void> {
  await expect(dialog(page)).toBeAttached();
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const button = nodes.find((node) => node.role?.value === 'button' && node.name?.value === name)!;
  const { model } = await session.send('DOM.getBoxModel', { backendNodeId: button.backendDOMNodeId! });
  const [left, top, , , right, bottom] = model.content as [number, number, number, number, number, number];
  await page.mouse.click((left + right) / 2, (top + bottom) / 2);
}

function content(page: Page, input: string): Promise<string> {
  return page
    .locator(input)
    .evaluate((node) => (node instanceof HTMLTextAreaElement ? node.value : (node as HTMLElement).innerText).trim());
}

for (const [name, { url, input }] of Object.entries(SITES)) {
  test.describe(name, () => {
    test.beforeEach(({ page }) => page.goto(url));

    test('masks at the caret', async ({ page }) => {
      await page.keyboard.type('Hi  bye');
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
      await paste(page, 'ravi@acme.in');
      await expect(dialog(page)).toBeAttached();
      expect(await content(page, input)).not.toContain('ravi');

      await page.keyboard.press('Enter');
      await expect.poll(() => content(page, input)).toBe('Hi [EMAIL_1] bye');
    });

    test('keeps every line of a multi-line paste', async ({ page }) => {
      await paste(page, 'line one\nPAN ABCPK1234L\nline three');
      await page.keyboard.press('Enter');
      const lines = async () => (await content(page, input)).split(/\n+/);
      await expect.poll(lines).toEqual(['line one', 'PAN [PAN_1]', 'line three']);
    });

    test('pastes the original when asked', async ({ page }) => {
      await paste(page, 'ravi@acme.in');
      await click(page, 'Paste anyway');
      await expect.poll(() => content(page, input)).toBe('ravi@acme.in');
    });

    test('works when the page ignores scripted pastes', async ({ page }) => {
      await page.goto(`${url}#ignores-scripted-paste`);
      await page.reload();
      await page.keyboard.type('Hi ');
      await paste(page, 'one ravi@acme.in\n\ntwo ABCPK1234L\nthree');
      await click(page, 'Mask and paste');
      if (name === 'Lexical') {
        await expect(page.locator('pastesafe-notice')).toBeAttached();
        await page.keyboard.press('ControlOrMeta+V');
      }
      const lines = async () => (await content(page, input)).split(/\n+/);
      await expect.poll(lines).toEqual(['Hi one [EMAIL_1]', 'two [PAN_1]', 'three']);

      await paste(page, ' asha@acme.in');
      await click(page, 'Paste anyway');
      await expect.poll(lines).toEqual(['Hi one [EMAIL_1]', 'two [PAN_1]', 'three asha@acme.in']);
      // Neither method may insert a second copy.
      await page.waitForTimeout(700);
      expect(await lines()).toHaveLength(3);
    });

    test('hands the text back when the page rebuilt its text box', async ({ page }) => {
      for (const [button, expected] of [['Mask and paste', '[EMAIL_1]'], ['Paste anyway', 'ravi@acme.in']] as const) {
        await page.goto(`${url}#rebuilds-text-box`);
        await page.reload();
        await paste(page, 'ravi@acme.in');
        await page.waitForTimeout(150);
        await click(page, button);
        await expect(page.locator('pastesafe-notice')).toBeAttached();

        await page.locator('textarea').click();
        await page.keyboard.press('ControlOrMeta+V');
        await expect.poll(() => content(page, 'textarea')).toBe(expected);
        await expect(dialog(page)).not.toBeAttached();
      }
    });

    test('pastes nothing on Escape', async ({ page }) => {
      await paste(page, 'ravi@acme.in');
      await page.keyboard.press('Escape');
      await expect(dialog(page)).not.toBeAttached();
      expect(await content(page, input)).toBe('');
    });

    test('send: masks typed text in place, then sends it', async ({ page }) => {
      await page.keyboard.type('Mail ravi@acme.in');
      await page.keyboard.press('Shift+Enter');
      await page.keyboard.type('PAN ABCPK1234L or asha@acme.in please');
      await page.keyboard.press('Enter');
      await expect(dialog(page)).toBeAttached();
      await expect(page.locator('#sent')).toBeEmpty();

      await click(page, 'Mask');
      const words = async (text: Promise<string | null>) => (await text)!.split(/\s+/).filter(Boolean).join(' ');
      const masked = 'Mail [EMAIL_1] PAN [PAN_1] or [EMAIL_2] please';
      await expect.poll(() => words(content(page, input))).toBe(masked);
      await expect(page.locator('pastesafe-notice')).toBeAttached();
      await expect(page.locator('#sent')).toBeEmpty();

      await page.keyboard.press('Enter');
      await expect.poll(() => words(page.locator('#sent').textContent())).toBe(masked);
    });

    test('send: button, Escape and "Send anyway"', async ({ page }) => {
      await page.keyboard.type('Mail ravi@acme.in');
      await page.locator('#send').click();
      await expect(dialog(page)).toBeAttached();
      await page.keyboard.press('Escape');
      await expect(page.locator('#sent')).toBeEmpty();
      expect(await content(page, input)).toBe('Mail ravi@acme.in');

      await page.keyboard.press('Enter');
      await click(page, 'Send anyway');
      await expect(page.locator('#sent')).toHaveText('Mail ravi@acme.in');
      await page.waitForTimeout(700);
      await expect(page.locator('pastesafe-notice')).not.toBeAttached();

      // An approved value isn't asked about twice.
      await page.locator(input).click();
      await page.keyboard.type(' again ravi@acme.in');
      await page.locator('#send').click();
      await expect(page.locator('#sent')).toHaveText(/again ravi@acme\.in/);
    });

    test('drop: masks where the text was dropped', async ({ page }) => {
      for (const [where, expected] of [['start', '[EMAIL_1]Hello'], ['end', 'Hello[EMAIL_1]']] as const) {
        await page.goto(url);
        await page.reload();
        await page.keyboard.type('Hello');
        // Put the caret on the other side, so a drop at the old caret would fail.
        if (where === 'end') for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
        await drop(page, input, 'ravi@acme.in', where);
        await expect(dialog(page)).toBeAttached();
        expect(await content(page, input)).toBe('Hello');
        await click(page, 'Mask and paste');
        await expect.poll(() => content(page, input)).toBe(expected);
        await page.waitForTimeout(700);
        expect(await content(page, input)).toBe(expected);
      }
    });

    test('drop: inserts the original, or nothing on Escape', async ({ page }) => {
      await drop(page, input, 'ravi@acme.in', 'start');
      await expect(dialog(page)).toBeAttached();
      await page.keyboard.press('Escape');
      await expect(dialog(page)).not.toBeAttached();
      expect(await content(page, input)).toBe('');

      await drop(page, input, 'ravi@acme.in', 'start');
      await click(page, 'Paste anyway');
      await expect.poll(() => content(page, input)).toBe('ravi@acme.in');
    });

    test('drop: stays out of the way for safe text', async ({ page }) => {
      await drop(page, input, 'just a question', 'start');
      // Quill ignores dropped text, with or without the extension.
      await expect.poll(() => content(page, input)).toBe(name === 'Quill' ? '' : 'just a question');
      await expect(dialog(page)).not.toBeAttached();
    });

    test('stays out of the way for safe text', async ({ page }) => {
      await paste(page, 'just a question');
      await expect.poll(() => content(page, input)).toBe('just a question');
      await expect(dialog(page)).not.toBeAttached();
    });
  });
}

const { content_scripts } = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
for (const match of content_scripts[0].matches as string[]) {
  test(`runs on ${match}`, async ({ page }) => {
    await page.goto(match.replace('*', 'chat/123'));
    await paste(page, 'ravi@acme.in');
    await click(page, 'Mask and paste');
    await expect.poll(() => content(page, '#editor textarea, #editor [contenteditable=true]')).toBe('[EMAIL_1]');
  });
}

test('send: asks the user to send again when the page ignores scripts', async ({ page }) => {
  await page.goto(`${SITES.textarea.url}#ignores-scripted-send`);
  await page.keyboard.type('ravi@acme.in');
  await page.keyboard.press('Enter');
  await click(page, 'Send anyway');
  await expect(page.locator('pastesafe-notice')).toBeAttached();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sent')).toHaveText('ravi@acme.in');
});

test('send: does not warn about safe text or a new line', async ({ page }) => {
  await page.goto(SITES.textarea.url);
  await page.keyboard.type('ravi@acme.in');
  await page.keyboard.press('Shift+Enter');
  await expect(dialog(page)).not.toBeAttached();
  await page.locator('textarea').fill('just a question');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sent')).toHaveText('just a question');
});

/** Sends real, trusted events. Playwright's own setInputFiles sends scripted ones. */
async function addFiles(page: Page, how: 'choose' | 'drop', files: string[]): Promise<void> {
  const session = await page.context().newCDPSession(page);
  if (how === 'choose') {
    const { root } = await session.send('DOM.getDocument');
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
    await session.send('DOM.setFileInputFiles', { nodeId, files });
    return;
  }
  const box = (await page.locator('h1').boundingBox())!;
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await session.send('Input.dispatchDragEvent', {
      type, x: box.x + 5, y: box.y + 5, data: { items: [], files, dragOperationsMask: 1 },
    });
  }
}

for (const how of ['choose', 'drop'] as const) {
  test(`file: masks, keeps or cancels (${how})`, async ({ page }, info) => {
    const env = info.outputPath('.env');
    const notes = info.outputPath('notes.txt');
    const photo = info.outputPath('photo.png');
    writeFileSync(env, 'MAIL=ravi@acme.in\nPORT=3000\n');
    writeFileSync(notes, 'nothing to see');
    writeFileSync(photo, 'ravi@acme.in');
    const received = page.locator('#files');
    await page.goto(SITES.textarea.url);

    await addFiles(page, how, [env, notes]);
    await click(page, 'Mask and attach');
    await expect(received).toHaveText('.env: MAIL=[EMAIL_1] PORT=3000 notes.txt: nothing to see');

    await page.reload();
    await addFiles(page, how, [env]);
    await expect(dialog(page)).toBeAttached();
    await expect(received).toBeEmpty();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).not.toBeAttached();
    await expect(received).toBeEmpty();

    await addFiles(page, how, [env]);
    await click(page, 'Attach anyway');
    await expect(received).toHaveText('.env: MAIL=ravi@acme.in PORT=3000');

    // Safe files and images go straight through, once.
    await page.reload();
    await addFiles(page, how, [notes]);
    await expect(received).toHaveText('notes.txt: nothing to see');
    await addFiles(page, how, [photo]);
    await expect(received).toHaveText('notes.txt: nothing to see photo.png: ravi@acme.in');
    await expect(dialog(page)).not.toBeAttached();
    await expect(page.locator('pastesafe-notice')).not.toBeAttached();
  });
}

test('drop: ignores text dragged from the same page', async ({ page }) => {
  await page.goto(SITES.textarea.url);
  await page.locator('h1').evaluate((node) => {
    (node as HTMLElement).draggable = true;
    node.addEventListener('dragstart', (event) => (event as DragEvent).dataTransfer!.setData('text/plain', 'ravi@acme.in'));
  });
  await page.locator('h1').dragTo(page.locator('textarea'));
  await expect.poll(() => content(page, 'textarea')).toContain('ravi@acme.in');
  await expect(dialog(page)).not.toBeAttached();

  // A later drop from outside is still checked.
  await page.mouse.move(5, 5);
  await drop(page, 'textarea', 'asha@acme.in', 'start');
  await expect(dialog(page)).toBeAttached();
});

test('popup settings apply to a chat that is already open', async ({ page, context }) => {
  await page.goto(SITES.textarea.url);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
  await popup.getByLabel('Email addresses').uncheck();
  await page.bringToFront();
  await paste(page, 'ravi@acme.in');
  await expect.poll(() => content(page, 'textarea')).toBe('ravi@acme.in');

  await paste(page, ' ABCPK1234L');
  await expect(dialog(page)).toBeAttached();
  await page.keyboard.press('Escape');

  await popup.reload();
  await expect(popup.getByLabel('Email addresses')).not.toBeChecked();
  await popup.getByLabel('PasteSafe is on').uncheck();
  await page.bringToFront();
  await paste(page, ' ABCPK1234L');
  await expect.poll(() => content(page, 'textarea')).toBe('ravi@acme.in ABCPK1234L');
});
