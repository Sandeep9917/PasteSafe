import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  <h1>Fake chat page</h1><div id="editor"></div><script>${editors.replaceAll('</script', '<\\/script')}</script>`;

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
