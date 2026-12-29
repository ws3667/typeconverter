# TypeConverter technical guide

How the code works today, why it is built this way, and what to watch for when changing it. For setup commands see the [README](../README.md).

**Keep this current:** any change to behaviour, structure, dependencies or hosting updates this file in the same commit, and adds a line to the [change log](#change-log).

Last checked against the code: 2026-12-29, version 0.1.0.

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
         -> thai.ts (spelling, dictionary)                               (404 for a missing /assets/ or /dict/ file)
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
| `src/engine/thai.ts` | Thai spelling-order check, repair of common typing slips, dictionary coverage score |
| `src/engine/convert.ts` | Splitting text, deciding what to flip, public API |
| `src/main.ts` | UI strings (Thai and English), state, rendering, events |
| `src/styles.css` | Design tokens, light and dark themes, layout |
| `index.html` | Page markup, Thai text shown before JavaScript runs, early theme script |
| `public/dict/th.txt`, `en.txt` | Word lists, one word per line (60,547 Thai, 9,868 English) |
| `public/sw.js` | Offline cache |
| `public/_headers` | Cache, noindex and security headers |
| `worker/index.ts`, `bots.ts` | robots.txt, AI crawler blocking, 404 for missing files |
| `test/engine.test.ts` | Engine tests, run against the real word lists |
| `test/worker.test.ts` | Worker tests: missing files, crawler blocking |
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
- The Thai layout also types some ASCII: `"`, `,`, `.`, `(`, `)`, `?`, `/`, `-` and `+`. Going Thai to English, `thaiToEn(s)` converts these only between two Thai characters, because elsewhere they are probably real punctuation. `thaiToEn(s, true)` converts them everywhere.
- In auto mode, `readThaiRun` converts the ones at the edges only when that spells an English word, so `"้ฟะ` reads as `What`. It can keep up to 3 closing characters as punctuation. A reading that would end in a lone capital (`atM`) is rejected. A lone `"` before an unlisted lowercase name is read as W (`"รแ้ฟร` is `Wichai`), because the Thai layout types `"` for nothing else.

### Auto mode, step by step

"Listed" means found in the word list. A "common short word" is one of the two-letter words in `SHORT`, or `a` or `I`, because `en.txt` also lists many two-letter codes. "Coverage" is the share of a Thai string that listed words can cover.

1. **`tokenize`** splits on whitespace. A token mixing Thai with Latin letters or digits is split again by script.
2. **`splitEdges`** (Latin runs) sets aside opening `"` `(` and closing `. ! ? " )` so sentence punctuation survives. With the Thai list, it also sets aside closing `, ; :` (the keys for ม ว ซ) when only the rest spells listed Thai words. So `l;ylfu,` becomes `สวัสดี,`, while `z,` is still `ผม`.
3. **`decideEn`** (Latin run, should it be Thai?) says no when any of these is true:
   - The run is under 2 characters, a URL, email, hashtag, number, or a label such as `A4`, `F5` or `C:`.
   - The run is one word in single quotes, such as `'ok'`, unless the whole reading is a listed Thai word.
   - The Thai reading breaks spelling order or contains non-Thai characters.
   - It reads as English: a listed word or contraction; a listed word of 3 or more letters (or a common short word before `, ; :`) with punctuation around it, as in `password,`; or real words joined by punctuation, at least one of 3 or more letters (`follow-up`, `and/or`). A run ending in `[`, `=`, `\` or an unpaired `]` gets only the first of these tests, because those are Thai keys (`div[` is กรอบ).
4. If it is still undecided, `decideEn` needs proof:
   - **With the Thai list:** flip if the Thai reading is listed. If words of 3 or more characters cover at least 60% of it, flip when words of any length cover all of it, or when the run does not look English. Otherwise keep a run made only of letters. A run with digits or punctuation flips when coverage is complete, or at least 60% and its letter groups do not look English.
   - **Without it:** flip only when a key appears where English would not put it: `;` `=` `,` `[` `]` `\` inside the run, a digit or `^ { } |` between lowercase letters, or `[` at the end.
5. **`decideTh`** (Thai run, should it be English?), in this order:
   - Keep it if the English reading is under 2 characters or has no letters, or if the Thai is listed.
   - Flip it if the reading is a listed English word, or (with the Thai list) a common short word followed by `, ; :`.
   - Keep it if the Thai follows spelling order.
   - The spelling order is broken. `normalizeThai` repairs slips that readers do not notice: split ำ, เเ for แ, a tone mark typed too early, doubled marks, stretched vowels and zero-width characters. Flip only if the repaired text has coverage under 60%. Without the list, flip only if it still breaks spelling order.
6. **`applyContext`** runs when the text has at least 3 words. If at least 3 words share a direction and 60% of them were flipped, the rest in that direction are tested again with weaker proof:
   - **To Thai** (`leansThai`): the run has a letter, could be Thai and does not read as English, and its Thai reading is listed, or does not look English and has at least 30% coverage. Without the list, the first part is enough.
   - **To English** (`leansEnglish`): the reading is a number, a real word (3 or more letters and listed, or a common short word, even when the Thai is also a word, as นพ = `or`), or a plain English-looking word whose repaired Thai has coverage under 80%.

The forced modes skip these decisions. `en-th` converts every Latin run, including URLs and edge punctuation. `th-en` converts every Thai run, including all the punctuation the Thai layout can type, so `ทำ?` becomes `meM`.

### Thresholds

These were tuned by hand. Change them only with new test cases that show the improvement.

| Value | Where | Effect of raising it |
|---|---|---|
| 3 characters, shortest word counted as strong proof | `decideEn` | Fewer wrong flips, more missed fixes |
| 0.6 coverage by those words | `decideEn` | Same |
| 0.6 coverage, runs with digits or punctuation | `decideEn` | Same |
| 0.6 coverage, misspelled Thai flips below it | `decideTh` | More misspelled or mistyped runs flip |
| 3 words, 0.6 share | `applyContext` | Context applies less often |
| 0.3 coverage | `leansThai` | Context pulls in fewer words |
| 0.8 coverage | `leansEnglish` | Context pulls in more words |

### Accuracy baseline

Measured 2026-12-29 in auto mode. The scripts and texts used are not in the repo, so measure the same way after changing a rule.

**Every word in each list, one at a time** (9,868 English, 60,547 Thai):

| | With word lists | Before they load |
|---|---|---|
| Correct English words wrongly changed (also Capitalised and UPPERCASE) | 0 | 0 |
| Correct Thai words wrongly changed | 0 | 18 |
| English typed on the Thai layout, fixed | 98.74% | 64.99% |
| The same, Capitalised | 99.38% | 53.98% |
| Thai typed on the English layout, fixed | 99.50% | 64.46% |

**Real text:** the Thai and English interface strings of Chromium. Mistyped text was made by pressing the same keys on the other layout, using only strings made of letters and spaces.

| | With word lists | Before they load |
|---|---|---|
| Thai sentences wrongly changed, of 10,442 | 10 (0.10%) | 26 (0.25%) |
| English sentences wrongly changed, of 11,560 | 7 (0.06%) | 9 (0.08%) |
| Mistyped Thai sentences fixed exactly, of 6,792 | 6,710 (98.79%) | 6,116 (90.05%) |
| Mistyped English sentences fixed exactly, of 6,944 | 6,536 (94.12%) | 3,305 (47.60%) |

Of the 10 Thai ones, 8 have a menu marker `&` inside a word.

**Text not used for tuning,** with word lists: 20 of 2,991 English sentences from Perl module documentation were wrongly changed (0.67%). Of 4,120 Thai emoji names from GTK, none were wrongly changed, and 97.28% were fixed when typed on the English layout. Most misses are rare loanwords.

## Web interface

- **State** is a few variables in `main.ts`: `lang`, `mode`, `dict`, `result`, `found` (words the converter changed by itself) and `choices` (the user's flips). Every input event reruns `convert` on the whole text and redraws the result.
- **Word lists** load in the background (about 330 KB gzipped). Until they arrive, or if they fail, the engine runs on spelling rules alone and fixes less. When they arrive, the text is converted again.
- **Undo a word:** each convertible word is a button. Clicking flips `applied` and calls `summarize`. The flips are remembered by segment index and put back after any reconversion of the same text in the same mode, such as when the word lists arrive. This works because `tokenize` does not use the lists. Changing the text or the mode forgets them. A focused word keeps focus when the result is redrawn.
- **Selecting text:** the word buttons allow text selection. A mouse click is ignored while part of the result is selected, so that dragging to select does not flip a word. Keyboard presses still flip.
- **Status line:** the number of fixed words and the direction. With no changes it says "Looks right already" only when auto mode found nothing to fix, and "No words changed" otherwise.
- **Mode switch:** a radio group with one tab stop. The arrow keys move and choose.
- **Languages:** text lives in `STRINGS`, matched to `data-i18n`, `data-i18n-label` and `data-i18n-placeholder` attributes. Add each string to both languages, and to `index.html` if it shows before JavaScript runs. Strings are inserted as HTML, so never put user text in them.
- **Saved in localStorage:** `tc.lang`, `tc.mode`, `tc.theme`. An unknown value falls back to the default. Typed text is never saved.
- **Themes** follow the system until the user picks one. Dark values appear twice in `styles.css` (system and manual), so change both.
- **Shortcuts:** Ctrl/⌘+Enter copies, Esc clears.
- **Copyright line** stays in English in both languages. Its year is filled in at load.

### Offline use

`public/sw.js` makes the site work offline after one visit.

- **Pages** come from the network first. The saved copy is used when the network fails or the server answers with a 5xx error. Each successful load refreshes the saved copy. The JavaScript and CSS files that page uses are saved before the page itself, so the two always match.
- **Word lists, hashed files, icons and fonts** come from the cache first.
- **Only good files are saved.** An error response or an HTML page is never saved as a file. Files saved at install, or with a page, are fetched with `cache: 'reload'`, so an old copy in the browser's HTTP cache is not used.
- **Opaque responses are not saved,** because their status cannot be checked. That is why the Google Fonts stylesheet link in `index.html` has `crossorigin`.
- **Raise `CACHE` (now `tc-v3`)** after changing a word list or an icon. Otherwise returning users keep the old file.
- Cache lookups ignore the `Vary` header. Without that, saved JavaScript is not found on servers that send `Vary: Origin`, such as `vite preview`.
- The service worker runs only in production builds. To test it, use `npm run build && npm run preview`, load the page once, then go offline in the browser's developer tools.

## Hosting

- Cloudflare builds the GitHub repo. **Every push to `main` deploys to the live site.** Build command `npm run build`, deploy command `npx wrangler deploy`.
- Pull requests get a Cloudflare build and preview (`npx wrangler preview`), which needs the `previews` block in `wrangler.jsonc`. It runs the type check and build, but not the tests. Run `npm test` before merging.
- `run_worker_first` sends every request through the Worker. Without it, crawler blocking would not cover static files.
- Unknown paths get the page with a 200 (`single-page-application`). Under `/assets/` and `/dict/` the Worker turns that into a 404 with `Cache-Control: no-store`, so a file that is briefly missing during a deploy is not remembered as HTML.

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
- A single character is not fixed on its own. Context can still turn ฟ into `a`.
- Very short words can be missed: `dH` (ก็) stays as it is.
- A mistyped word stuck to a correct one in the same script is treated as one word: `l;ylfuiPhone` is not fixed.
- Some correct English is still converted to Thai: `w/o`, `a:b`, `TikTok`, `okok`, `5k`, `PDFs,`, `.png,` and short code such as `a=b` or `i,j`. So are some unlisted names whose keys spell real Thai words, such as `glob`, `mkdir` and `start.sh`. Before the word lists load, `a[0]` and `x=y` are converted too.
- Pali and Sanskrit spellings with ฺ that are not in the Thai list are converted to Latin: `พุทฺโธ`.
- A capital letter with digits is treated as a label and stays as typed, even when Thai was meant: `F9` is not changed to โต.
- A capital W or M typed on the Thai layout (`"` and `?`) is recovered when the word is in the English list. A W is also recovered at the start of an unlisted name (`Wichai`), but an M is not.
- Thai words missing from the list, such as rare loanwords, may not be fixed.
- In the moment before the word lists load, fewer mistyped words are fixed.
- Clicking a word inside selected text only clears the selection. Click again to flip it.
- Offline, text uses system fonts until the web fonts have been loaded on a second visit.
- Tests cover the engine and the Worker, not the UI or service worker.
- Before the word lists load, a comma after a mistyped word is converted too: `l;ylfu,` shows สวัสดีม until they arrive.

## How to make common changes

**Fix a wrong or missed conversion**
1. Add the exact text to `test/engine.test.ts` and see it fail.
2. Fix the rule in `thai.ts` or `convert.ts`, or the word list.
3. Run `npm test`. For a rule, threshold or word list change, repeat the accuracy baseline and update it here.

**Add a keyboard layout**
1. Add a second table in `layouts.ts` and build it the same way.
2. `enToThai`, `thaiToEn` and `THAI_LAYOUT_ASCII` use Kedmanee directly. Pass the layout through `convert` instead. The key tests in `decideEn` and `isEnglishText` (such as `[` and `;`) also assume Kedmanee.
3. Add a picker to the UI and round-trip tests for the new table.

**Block another AI crawler:** add its user-agent name to `worker/bots.ts`. robots.txt and the 403 both use that list.

**Build the desktop app:** the plan is Tauri 2, reusing `src/engine`, with Ctrl+Shift+Space to fix selected text in any program. Copying, pasting and switching the keyboard language need separate native code for each system.

## Decisions

| Decision | Reason |
|---|---|
| Web first, desktop second | A web page cannot fix text inside other apps, but it is a cheap way to prove the engine |
| Rules and word lists, not an AI model | Fast, works offline, and keeps text private |
| Flip a word only when the other reading is clearly better | Damaging correct text is worse than missing a fix, and a missed word can be fixed with one click |
| No UI framework | One screen with little state; the JavaScript is about 7 KB gzipped |
| Tauri over Electron for desktop | Much smaller download |
| Without word lists, flip only on clear proof | That moment is short, and a wrong change costs more than a late fix |

## Change log

Newest first. One line for each change that affects how the app works.

| Date | Change |
|---|---|
| 2026-12-29 | Auto mode damages far less correct English and Thai, and handles punctuation next to words; context pulls in fewer words |
| 2026-12-29 | Before the word lists load, only clear mistakes are changed |
| 2026-12-29 | Flipped words are kept when the word lists arrive, result text can be selected by dragging, and the mode switch works as one keyboard control |
| 2026-12-29 | Status says "No words changed" when nothing was changed but "Looks right already" would be wrong; bad saved settings are ignored |
| 2026-12-29 | Missing files now return 404, and the offline cache (`tc-v3`) never saves a page or an unchecked response as a file |
| 2026-12-25 | Fixed offline use: it works after one visit, and the saved page updates after each deploy |
| 2026-12-25 | Enabled Cloudflare previews for pull requests |
| 2026-12-25 | Added this guide and the rule to keep it updated |
| 2026-12-25 | Added the Gamma House copyright line |
| 2026-12-17 | Added the Worker that blocks AI crawlers |
| 2026-12-17 | Hid the site from search engines |
| 2026-12-17 | First version of the web converter |
