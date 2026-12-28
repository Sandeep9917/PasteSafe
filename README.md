# PasteSafe

A Chrome extension that stops you from pasting API keys, passwords and personal data into AI chats.

![PasteSafe warning about an API key, an email address and a PAN number](docs/warning.png)

Choose **Mask and paste**, and the chat gets labels in place of the real values. The AI can still follow your question:

![The same text after masking](docs/masked.png)

## What it finds

- **Secrets:** private keys, passwords in URLs, `password=` style values, JWTs, and keys from AWS, GitHub, Google, Slack, Stripe, Razorpay, OpenAI and Anthropic
- **Personal data:** email addresses, Indian phone numbers, Aadhaar, PAN, UPI IDs and payment cards

Aadhaar and card numbers must pass their checksum, which removes most false alarms from order IDs and timestamps.

## Install

You need Node.js 22 or later.

```bash
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist` folder.
3. Reload any chat tabs that were already open.

Click the toolbar icon to choose what it checks for.

## Supported sites

| Status | Sites |
|---|---|
| Tested by hand (December 2026) | ChatGPT, Claude, Gemini |
| Enabled, not yet tested by hand | Microsoft Copilot, Perplexity, Grok, DeepSeek, Meta AI, Mistral, Qwen, Kimi, Poe, Duck.ai, Google AI Studio |

To add a site, add its address to `matches` in `public/manifest.json`. The browser tests pick it up automatically.

## Privacy

- All checks run in your browser. The extension makes no network requests.
- Its only permission is `storage`, which saves your on/off choices.
- Pasted text is never saved. Values are kept in the tab's memory, so `[EMAIL_1]` means the same address until you reload.

## Accuracy

`npm run accuracy` checks the detector against 46 labelled samples:

| Precision | Recall |
|---|---|
| 95.8% (23 of 24 alerts were correct) | 88.5% (23 of 26 values were found) |

This is a small, hand-written set, so use it to compare changes, not to predict real-world results. The four failures are kept in the set on purpose.

## Known limitations

- It checks pasted text only, not typing, drag and drop, images or uploaded files.
- It misses passwords in plain sentences, such as "the password is mangotree".
- It misses 10-digit phone numbers without `+91` or a word like "mobile" before them.
- About 1 in 10 random 12-digit numbers pass the Aadhaar checksum, so some tracking numbers are flagged.
- A paste within the first moments of a page load uses the default settings, with every check on.

PasteSafe is a safety net. If a real key has leaked, replace it.

## How it works

```
paste ──> content script ──> detector ──> nothing found: normal paste
          (runs before          │
           the site does)       └──> dialog ──> Masker ──> replayed paste
```

| Path | Purpose |
|---|---|
| `src/detector` | Rules, checksums and masking. No browser APIs, so it's easy to test. |
| `src/content` | Catches the paste, shows the dialog and inserts the result. |
| `src/popup` | Settings. |

Four design decisions:

- **Replay a paste event instead of editing the page.** Rich editors such as ProseMirror, Quill and Lexical keep their own copy of the document, so changing the HTML directly would break them. There is no site-specific code.
- **Check that the paste arrived.** Some pages ignore pastes made by scripts. If the text box doesn't change, PasteSafe inserts the text as if typed. If that fails too, it puts the text on the clipboard and asks you to press Ctrl+V.
- **Keep the dialog in a closed shadow root.** Scripts on the page can't read or change it, and scripted clicks are ignored.
- **Keep every pattern linear.** Large pastes must not freeze the tab, so unit tests run the detector on texts of around 1 MB.

## Development

```bash
npm test                          # unit tests
npm run typecheck
npx playwright install chromium   # once
npm run test:e2e                  # loads the extension in Chromium
```

The browser tests use a local fake page with a plain text box, ProseMirror, Quill and Lexical. They don't visit the real sites.

To add a rule, edit `src/detector/rules.ts` and add samples to `tests/samples.ts`: at least one that should match and one that should not.

## License

MIT
