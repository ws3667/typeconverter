# TypeConverter technical guide

How the code works today, why it is built this way, and what to watch for when changing it. For setup commands see the [README](../README.md).

**Keep this current:** any change to behaviour, structure, dependencies or hosting updates this file in the same commit, and adds a line to the [change log](#change-log).

Last checked against the code: 2026-12-25, version 0.1.0.

## Status

| Part | State |
|---|---|
| Web converter, <https://typeconverter.gammahouse.net> | Live |
| Mac and Windows tray app with a global hotkey | Planned, no code yet |
| Pattachote keyboard layout | Planned, no code yet |

## System overview

The site is static. Conversion runs entirely in the browser, and typed text is never sent to a server. There is no database, account system or analytics.

```text
Browser                                        Cloudflare Worker (worker/index.ts)
  index.html + src/main.ts (UI)   <-- files --   1. /robots.txt        -> generated text
    -> src/engine/convert.ts                     2. AI crawler agent   -> 403
         -> layouts.ts (key map)                 3. everything else    -> static files in dist/
         -> thai.ts (spelling, dictionary)
    -> public/dict/*.txt (word lists)
  public/sw.js (offline cache)
```

| Tool | Used for |
|---|---|
| TypeScript, no UI framework | All code. There are no runtime npm dependencies. |
| Vite | Dev server and build |
| Vitest | Engine tests |
| Cloudflare Workers static assets, Wrangler | Hosting and deploy |
| Google Fonts (IBM Plex) | The only third-party request the page makes |

## File map

| Path | Responsibility |
|---|---|
| `src/engine/layouts.ts` | Kedmanee table and the lookup maps built from it |
| `src/engine/thai.ts` | Thai spelling-order check, dictionary coverage score |
| `src/engine/convert.ts` | Splitting text, deciding what to flip, public API |
| `src/main.ts` | UI strings (Thai and English), state, rendering, events |
| `src/styles.css` | Design tokens, light and dark themes, layout |
| `index.html` | Page markup, Thai text shown before JavaScript runs, early theme script |
| `public/dict/th.txt`, `en.txt` | Word lists, one word per line (60,547 Thai, 9,868 English) |
| `public/sw.js` | Offline cache |
| `public/_headers` | Cache, noindex and security headers |
| `worker/index.ts`, `bots.ts` | robots.txt, AI crawler blocking |
| `test/engine.test.ts` | Engine tests, run against the real word lists |
| `wrangler.jsonc` | Worker name, static files, custom domain |

## Conversion engine

`src/engine` has no DOM or network access, so the desktop app can reuse it unchanged. Keep it that way. The caller loads the word lists and passes them in.

### Public API

```ts
convert(text, mode = 'auto', dict = { th: null, en: null }): Result
summarize(segments): Result   // recompute after the user flips a word
```

- `mode` is `'auto'`, `'en-th'` or `'th-en'`.
- `Result` holds `output`, `direction` (`en-th`, `th-en`, `mixed`, `none`), `changedCount` and `segments`.
- Each `Segment` holds `original`, `alt` (the other reading), `applied` (whether `alt` is in the output) and `dir`. `dir` is null for whitespace and for text with no other reading.
- Joining every segment's `original` gives back the input exactly. The click-to-undo feature depends on this.

### Key mapping

Each row in `KEDMANEE` is one physical key: US base, US shift, Thai base, Thai shift. Both directions come from this one table.

- The grave key is left out, because on Thai Windows it switches language instead of typing.
- The Thai layout also types some ASCII, such as `"`, `,`, `.`, `(`, `)` and `?`. Going Thai to English, `thaiToEn` converts these only between two Thai characters, because elsewhere they are probably real punctuation.

### Auto mode, step by step

1. **`tokenize`** splits on whitespace. A token mixing Thai with Latin letters or digits is split again by script.
2. **`splitEdges`** (Latin runs) sets aside opening `"` `(` and closing `. ! ? " )` so sentence punctuation survives.
3. **`decideEn`** (Latin run, should it be Thai?) says no if the run is under 2 characters, a URL, email, hashtag or number, a known English word, or if the Thai reading breaks spelling order or contains non-Thai characters. Otherwise:
   - With the Thai list: flip if real words cover at least 60% of the Thai reading, or at least 30% when the original does not look English.
   - Without it: flip if the original does not look English.
4. **`decideTh`** (Thai run, should it be English?) flips if the Thai breaks spelling order. If the spelling order is fine, it flips only when the run is not in the Thai list and its English reading is a known word.
5. **`applyContext`** runs when the text has at least 3 words. If at least 3 words share a direction and 60% of them were flipped, the borderline ones in that direction are flipped too.

The forced modes skip these decisions and convert every run of the source script, including URLs and edge punctuation.

### Thresholds

These were tuned by hand. Change them only with new test cases that show the improvement.

| Value | Where | Effect of raising it |
|---|---|---|
| 0.6 coverage | `decideEn` | Fewer wrong flips, more missed fixes |
| 0.3 coverage | `decideEn`, original does not look English | Same |
| 3 words, 0.6 share | `applyContext` | Context applies less often |
| 0.8 coverage | `applyContext`, Thai runs | More Thai words get flipped by context |

### Accuracy baseline

Measured 2026-12-25 by running every word in each list through auto mode on its own:

- English: 0 of 9,868 words wrongly changed.
- Thai: 18 of 60,547 words wrongly changed.

This shows how well correct words are left alone. It does not measure how many mistyped words get fixed, and no such test set exists yet.

## Web interface

- **State** is a few variables in `main.ts`: `lang`, `mode`, `dict`, `result`. Every input event reruns `convert` on the whole text and redraws the result.
- **Word lists** load in the background (about 330 KB gzipped). Until they arrive, or if they fail, the engine runs on spelling rules alone. When they arrive, the text is converted again.
- **Undo a word:** each convertible word is a button. Clicking flips `applied` and calls `summarize`. Editing the input discards these manual choices.
- **Languages:** text lives in `STRINGS`, matched to `data-i18n`, `data-i18n-label` and `data-i18n-placeholder` attributes. Add each string to both languages, and to `index.html` for the Thai first paint. Strings are inserted as HTML, so never put user text in them.
- **Saved in localStorage:** `tc.lang`, `tc.mode`, `tc.theme`. Typed text is never saved.
- **Themes** follow the system until the user picks one. Dark values appear twice in `styles.css` (system and manual), so change both.
- **Shortcuts:** Ctrl/⌘+Enter copies, Esc clears.
- **Copyright line** stays in English in both languages. Its year is filled in at load.

### Offline use

`public/sw.js` makes the site work offline after one visit.

- **Pages** come from the network first. Each successful load refreshes the saved copy. The JavaScript and CSS files that page uses are saved before the page itself, so the two always match.
- **Word lists, hashed files, icons and fonts** come from the cache first.
- **Raise `CACHE` (now `tc-v2`)** after changing a word list or an icon. Otherwise returning users keep the old file.
- Cache lookups ignore the `Vary` header. Without that, saved JavaScript is not found on servers that send `Vary: Origin`, such as `vite preview`.
- The service worker runs only in production builds. To test it, use `npm run build && npm run preview`, load the page once, then go offline in the browser's developer tools.

## Hosting

- Cloudflare builds the GitHub repo. **Every push to `main` deploys to the live site.** Build command `npm run build`, deploy command `npx wrangler deploy`.
- Pull requests get a Cloudflare build and preview (`npx wrangler preview`), which needs the `previews` block in `wrangler.jsonc`. It runs the type check and build, but not the tests. Run `npm test` before merging.
- `run_worker_first` sends every request through the Worker. Without it, crawler blocking would not cover static files.

### Search engines and AI bots

The owner wants the site out of search results and closed to AI bots. Several layers do this:

| Layer | Where |
|---|---|
| `noindex` meta tag | `index.html` |
| `X-Robots-Tag` header | `public/_headers`, and the Cloudflare rule "noindex app subdomains" |
| robots.txt refusing AI crawlers | `worker/index.ts`, from the list in `bots.ts` |
| 403 for AI crawler user agents | `worker/index.ts` |
| AI crawler blocking for all of gammahouse.net | Cloudflare dashboard, not in this repo |

robots.txt still allows ordinary crawlers on purpose: a search engine has to open the page to see `noindex`.

## Known issues and limits

By design, or not handled yet:

- Only Kedmanee is supported. The macOS Thai layout has not been compared with the Windows table.
- Single characters are never fixed from English to Thai.
- Very short words can be missed: `dH` (ก็) stays as it is.
- A mistyped word stuck to a correct one in the same script is treated as one word: `l;ylfuiPhone` is not fixed.
- Offline, text uses system fonts until the web fonts have been loaded on a second visit.
- Tests cover the engine only, not the UI, Worker or service worker.

## How to make common changes

**Fix a wrong or missed conversion**
1. Add the exact text to `test/engine.test.ts` and see it fail.
2. Fix the rule in `thai.ts` or `convert.ts`, or the word list.
3. Run `npm test`. For a rule or threshold change, repeat the accuracy baseline and update it here.

**Add a keyboard layout**
1. Add a second table in `layouts.ts` and build it the same way.
2. `enToThai`, `thaiToEn` and `THAI_LAYOUT_ASCII` use Kedmanee directly. Pass the layout through `convert` instead.
3. Add a picker to the UI and round-trip tests for the new table.

**Block another AI crawler:** add its user-agent name to `worker/bots.ts`. robots.txt and the 403 both use that list.

**Build the desktop app:** the plan is Tauri 2, reusing `src/engine`, with Ctrl+Shift+Space to fix selected text in any program. Copying, pasting and switching the keyboard language need separate native code for each system.

## Decisions

| Decision | Reason |
|---|---|
| Web first, desktop second | A web page cannot fix text inside other apps, but it is a cheap way to prove the engine |
| Rules and word lists, not an AI model | Fast, works offline, and keeps text private |
| Flip a word only when the other reading is clearly better | Damaging correct text is worse than missing a fix, and a missed word can be fixed with one click |
| No UI framework | One screen with little state; the JavaScript is about 6 KB gzipped |
| Tauri over Electron for desktop | Much smaller download |

## Change log

Newest first. One line for each change that affects how the app works.

| Date | Change |
|---|---|
| 2026-12-25 | Fixed offline use: it works after one visit, and the saved page updates after each deploy |
| 2026-12-25 | Enabled Cloudflare previews for pull requests |
| 2026-12-25 | Added this guide and the rule to keep it updated |
| 2026-12-25 | Added the Gamma House copyright line |
| 2026-12-17 | Added the Worker that blocks AI crawlers |
| 2026-12-17 | Hid the site from search engines |
| 2026-12-17 | First version of the web converter |
