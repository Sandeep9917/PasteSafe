# PasteSafe

[![CI](https://github.com/Sandeep9917/PasteSafe/actions/workflows/ci.yml/badge.svg)](https://github.com/Sandeep9917/PasteSafe/actions/workflows/ci.yml)

It's easy to paste a config file into ChatGPT and only then notice your API key was in it. PasteSafe is a Chrome extension that steps in before you share it. It checks what you paste, drop, type and attach.

![PasteSafe warning about an API key, an email address and a PAN number](docs/warning.png)

Click **Mask and paste** and the real values become labels. The AI can still follow the question, but it never gets the key:

![The same text after masking](docs/masked.png)

**Built with** TypeScript, Chrome Manifest V3, esbuild, Vitest and Playwright. The extension ships with no third-party runtime code, and nothing you paste leaves your browser through it.

## The interesting problems

Finding an API key with a regex is the easy part. These took more thought.

### Getting text back into the chat box

Chat sites use rich editors like ProseMirror, Quill and Lexical, which keep their own copy of the document. If you change the HTML directly, the editor and the page disagree and things break.

So PasteSafe stops the original paste or drop, then sends the editor a new paste event with the masked text. The editor handles it like any other paste, and I don't need separate code for each site.

Some pages ignore pastes made by scripts, so it also checks that the text box changed. If not, it inserts the text as if typed. If that isn't possible either, it puts the text on the clipboard and asks the user to press Ctrl+V.

### Checking typed messages and files

There's no standard "send" event, so PasteSafe watches for Enter and for clicks on the send button. If it finds something, it masks only those words inside the editor and leaves the message there for you to read and send.

Files are harder, because reading one takes a moment and the page won't wait. PasteSafe always stops the upload first, reads the file, then repeats the original action with the same file or a masked copy.

### Avoiding false alarms

A tool that keeps crying wolf gets switched off. Card and Aadhaar numbers have to pass their checksums (Luhn and Verhoeff), and `password = process.env.PASSWORD` is recognised as code, not a leaked password.

Some values only make sense in context. "The password is mangotree" is a leak, but "the password is incorrect" isn't. A 10-digit number could be a phone number or an order ID. For these, the rules also look at the words around the value.

### Not trusting the page

The warning runs inside someone else's website. It lives in a closed shadow root, so the page's scripts can't read or change it, and scripted clicks are ignored.

### Staying fast on huge pastes

A badly written regex can freeze a tab. Every pattern here is written to run in linear time, and unit tests run the detector on texts of around 1 MB to keep it that way.

## How it fits together

```
paste, drop, ──> content script ──> detector ──> nothing found: carries on as normal
send, attach     (runs before          │
                  the site does)       └──> dialog ──> Masker ──> masked text or file
```

| Path | What's there |
|---|---|
| [`src/detector`](src/detector) | Rules, checksums and masking. No browser APIs, so it's easy to test. |
| [`src/content`](src/content) | Catches pastes, drops, sends and file uploads, shows the dialog and puts the result back. |
| [`src/popup`](src/popup) | The settings popup. |

Short on time? Start with [`insert.ts`](src/content/insert.ts), which handles the editor problem, and [`detect.ts`](src/detector/detect.ts), which finds and masks values.

## Testing

Every push to `main` runs the type check, unit tests, accuracy report and browser tests on GitHub Actions.

The browser tests load the real extension in Chromium and paste, drop, type and send in a plain text box, ProseMirror, Quill and Lexical. They also attach real files. They cover awkward cases too, such as a page that ignores scripted pastes or rebuilds its text box while the warning is open. They run against a local fake page, not the live sites.

The detector is also measured against 67 labelled samples:

| Precision | Recall |
|---|---|
| 94.1% (32 of 34 alerts were correct) | 94.1% (32 of 34 values were found) |

It's a small set, written by hand alongside the rules, so I use it to see whether a change helps or hurts, not to predict real-world results. The four samples it gets wrong are kept in on purpose.

## What it finds

It checks text you paste or drop, messages when you send them, and text files such as `.env`, `.csv`, `.json`, logs and source code (up to 10 MB):

- **Secrets:** private keys, passwords in URLs, `password=` style values, JWTs, and keys from AWS, GitHub, Google, Slack, Stripe, Razorpay, OpenAI and Anthropic
- **Personal data:** email addresses, Indian phone numbers, Aadhaar, PAN, UPI IDs and payment cards

## Where it works

Pasting is tested by hand on ChatGPT, Claude and Gemini (December 2026). Drag and drop, typed messages and files are newer, and so far only the automated tests cover them.

It's also enabled on Microsoft Copilot, Perplexity, Grok, DeepSeek, Meta AI, Mistral, Qwen, Kimi, Poe, Duck.ai and Google AI Studio, but I haven't tested those by hand yet.

## Privacy

PasteSafe makes no network requests, and its only permission is `storage`, for your on/off choices. Your text and files are never saved. Masked values stay in the tab's memory until you reload, so `[EMAIL_1]` always means the same address.

Typed text is checked when you send it. Until then it's already in the site's text box, where the page can read it.

## What's next

- [ ] **PDF, Word and Excel files:** these need a parser to get the text out.
- [ ] **Images and screenshots:** these need text recognition that runs on the device.

For now, those files go through unchecked, and so do folders.

## Known limits

- The send button is recognised by its name or label, so an unusual or translated one can be missed. Enter is still checked.
- On sites where Enter only starts a new line, the warning can appear before you're ready to send.
- Some sites open a file picker that extensions can't see. Files chosen that way aren't checked.
- It misses passwords worded in other ways, like "use mangotree as the password", and passphrases with spaces.
- A 10-digit number starting with 6 to 9 is treated as a phone number unless the text around it suggests an ID or amount. "Shipment 9876543210" is a false alarm.
- About 1 in 10 random 12-digit numbers pass the Aadhaar checksum, so the odd tracking number gets flagged.
- A paste or drop in the first moments of a page load may use the default settings, with every check on.

It's a safety net. If a real key has leaked, replace it.

## Try it

You'll need Node.js 22 or later.

```bash
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `dist` folder. Reload any chat tabs you already had open. The toolbar icon lets you choose what it checks for.

## Development

```bash
npm test                          # unit tests
npm run typecheck
npm run accuracy                  # precision and recall
npx playwright install chromium   # only needed once
npm run test:e2e                  # browser tests
```

- **Add a rule:** edit `src/detector/rules.ts`, then add a sample that should match and one that shouldn't to `tests/samples.ts`.
- **Add a site:** add its address to `matches` in `public/manifest.json`. The browser tests pick it up automatically.


