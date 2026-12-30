# TypeConverter

Fix text typed on the wrong keyboard layout, Thai ⇄ English.
`l;ylfu` → `สวัสดี`, `้ำสสน` → `hello`.

This is the web converter (phase 0 of the plan). A Mac/Windows tray app that fixes text in any program with one hotkey comes next and will reuse `src/engine`.

For architecture, known issues and how to change things, see the [technical guide](docs/TECHNICAL.md).

## How it works

- **Mapping:** characters are mapped by physical key position between US QWERTY and Thai Kedmanee (TIS 820-2538 / Windows KBDTH0). See `src/engine/layouts.ts`.
- **Auto mode:** the text is split into runs (Thai script, Latin, whitespace). Each run is converted only if the other reading is clearly better:
  - Thai output must follow Thai spelling order (no tone mark or vowel without a consonant, leading vowels followed by a consonant, no rare characters). See `src/engine/thai.ts`.
  - English words from a 10k common-word list are left alone (context can override two-letter codes), as are URLs, e-mails and numbers.
  - A Thai dictionary (loaded lazily) measures how much of a candidate is made of real words.
  - When most of a text was mistyped, borderline words in it are fixed too.
- **Forced modes:** `EN → ไทย` and `ไทย → EN` convert every run of that script.
- Click any highlighted word in the result to switch it back.

Everything runs in the browser. Nothing is sent to a server.

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # engine tests
npm run build   # static site in dist/
```

## Deploy (Cloudflare Workers, static assets)

`worker/index.ts` runs first on every request: it serves `robots.txt` (AI crawlers disallowed) and answers known AI crawlers with 403. Every page also sends `noindex`. `wrangler.jsonc` serves `dist/` and binds the custom domain `typeconverter.gammahouse.net` (the `gammahouse.net` zone must be in the same Cloudflare account).

- **Git-connected (recommended):** Cloudflare dashboard → Workers & Pages → Create → Import a repository → pick this repo. Build command `npm run build`, deploy command `npx wrangler deploy`. Every push to `main` deploys.
- **Manual:** `npx wrangler login && npm run deploy`.

## Credits

- Thai word list: [PyThaiNLP](https://github.com/PyThaiNLP/pythainlp) `words_th.txt` (Apache-2.0).
- English word list: [google-10000-english](https://github.com/first20hours/google-10000-english) (no-swears list).
- Fonts: IBM Plex Sans Thai / Looped (OFL), loaded from Google Fonts.
