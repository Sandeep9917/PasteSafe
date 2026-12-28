# PasteSafe

It's easy to paste a config file into ChatGPT and only then notice your API key was in it. PasteSafe is a Chrome extension that catches this before the chat sees it.

![PasteSafe warning about an API key, an email address and a PAN number](docs/warning.png)

Click **Mask and paste** and the real values are swapped for labels like `[EMAIL_1]`. The rest of your text stays the same, so the AI can still follow your question:

![The same text after masking](docs/masked.png)

## What it finds

- **Secrets:** private keys, passwords in URLs, `password=` style values, JWTs, and keys from AWS, GitHub, Google, Slack, Stripe, Razorpay, OpenAI and Anthropic
- **Personal data:** email addresses, Indian phone numbers, Aadhaar, PAN, UPI IDs and payment cards

Aadhaar and card numbers have a built-in checksum, and PasteSafe checks it. That way, most order IDs and timestamps don't set it off.

## Install

You'll need Node.js 22 or later to build it.

```bash
npm install
npm run build
```

Then load it into Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist` folder.
3. Reload any chat tabs you already had open.

If you don't want it to check for everything, click the toolbar icon and turn off what you don't need.

## Where it works

ChatGPT, Claude and Gemini have been tested by hand (December 2026).

It's also switched on for Microsoft Copilot, Perplexity, Grok, DeepSeek, Meta AI, Mistral, Qwen, Kimi, Poe, Duck.ai and Google AI Studio. Those haven't been tested by hand yet, so try a fake key there before you rely on it.

To add another site, put its address in `matches` in `public/manifest.json`. The browser tests will pick it up on their own.

## Privacy

Everything runs in your browser, and the extension makes no network requests. The only permission it asks for is `storage`, which it uses to remember your on/off choices.

Your pasted text is never saved. PasteSafe does keep the masked values in the tab's memory, so that `[EMAIL_1]` keeps meaning the same address, but they're gone once you reload.

## How accurate is it?

On a set of 46 labelled samples:

- 23 of its 24 alerts were correct (95.8% precision).
- It found 23 of the 26 sensitive values (88.5% recall).

The samples are few and written by hand, so don't read these numbers as a promise about real-world pastes. They're mainly there to show whether a change made things better or worse. The four mistakes are left in on purpose. Run `npm run accuracy` to see the results yourself.

## What it misses

- Anything that isn't pasted text: typing, drag and drop, images and uploaded files.
- Passwords in plain sentences, like "the password is mangotree".
- 10-digit phone numbers, unless they have `+91` or a word like "mobile" before them.

It also gets some things wrong. About 1 in 10 random 12-digit numbers happen to pass the Aadhaar checksum, so you'll see the odd tracking number flagged. And if you paste in the first moments of a page load, your settings may not have loaded yet, so every check is on.

Think of PasteSafe as a safety net. If a real key has already leaked, replace it.

## How it works

```
paste ──> content script ──> detector ──> nothing found: normal paste
          (runs before          │
           the site does)       └──> dialog ──> Masker ──> replayed paste
```

| Path | What's there |
|---|---|
| `src/detector` | Rules, checksums and masking. It uses no browser APIs, so it's easy to test. |
| `src/content` | Catches the paste, shows the dialog and inserts the result. |
| `src/popup` | The settings popup. |

A few choices that might look odd in the code:

- **It replays a paste event instead of editing the page.** Rich editors like ProseMirror, Quill and Lexical keep their own copy of the document, and changing the HTML behind their back would break them. This also means there's no site-specific code.
- **It checks that the paste arrived.** Some pages ignore pastes made by scripts. If the text box doesn't change, PasteSafe inserts the text as if you'd typed it. If that fails too, it puts the text on your clipboard and asks you to press Ctrl+V.
- **The dialog lives in a closed shadow root.** Scripts on the page can't read or change it, and scripted clicks are ignored.
- **Every pattern has to run in linear time.** A huge paste shouldn't freeze your tab, so the unit tests run the detector on texts of around 1 MB.

## Development

```bash
npm test                          # unit tests
npm run typecheck
npx playwright install chromium   # only needed once
npm run test:e2e                  # loads the extension in Chromium
```

The browser tests don't visit the real sites. They use a local fake page with a plain text box, ProseMirror, Quill and Lexical.

Want to add a rule? Edit `src/detector/rules.ts`, then add at least two samples to `tests/samples.ts`: one that should match and one that shouldn't.

## License

MIT
