# Noun Gender

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Cloudflare Workers](https://img.shields.io/badge/Runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

A web app for learning grammatical gender in languages like French, German, Spanish, and more. Search 4,600+ words across 8 languages with their translations and genders.

## About this site (このサイトについて)

The new Noun Gender is a **meaning-centred dictionary**: one *meaning* (e.g. "bank, the financial institution") holds the word, article, gender and plural for each of 11 languages (ja en zh fr de es it pt ru ar hi). Search from a word in any language, then see every language's word side by side. Design and progress: [Issue #8](https://github.com/kako-jun/noun-gender/issues/8). The site currently holds 101 meanings (1,349 words, 101 illustrations).

- **Static site** — plain HTML/CSS/JS in `site/`, no framework, no database, no API. The build (`scripts/build_site.py`) validates `data/meanings/*.json` and writes `dist/` (with `meanings.json`); the browser fetches that one file and renders everything.
- **Closeness in three steps** — each word is `same` / `near` / `related` to its meaning, shown by the bar's thickness, length and colour (no numbers). Words whose gender is not yet backed by independent sources carry an "unverified" stamp.
- **Search** — every language's word, with or without its article or plural, and the definitions. Pressing a word that belongs to several meanings (`+N`) shows the others. `/` focuses the search box, `Esc` clears it.
- **Shareable URLs** — `#/m/m001` (one meaning), `#/q/bank` (search); Back/Forward work. `#/about` is the About page (what the site is, how to use it, gender colours and marks, how the data is made and how far to trust it, limits, sources, author), linked from the footer. A *Random* button jumps to a random meaning.
- **Saved meanings (“覚えたい / Saved”)** — a star in each meaning’s heading saves it; “Saved N” next to the search box opens `#/fav`, listing them like normal results (newest first). Stored only in this browser (`localStorage['ng.fav']`, an array of meaning IDs in the order added); no server, no account, no view counting. If storage is unavailable or the value is broken, the feature quietly turns itself off.
- **UI language and dictionary languages are separate settings** — the UI language (top-right switch; for now en and ja are published, English on the left, the other nine are prepared; English is the fallback) is remembered in `ng.ui`; the dictionary languages (which words to show in each card) are independent chips remembered in `ng.dict`, always in the order en ja zh fr de es it pt ru ar hi, with “All on” / “Reset to English” buttons.
- **Gender quiz (`#/quiz`)** — guess the gender (m / f / n) of a word, ten words per set. **After each answer the result shows right away** (not at the end): correct/wrong with text and an icon, the correct word with its article, your answer, the evidence (Wiktionary / Claude / Codex), read-aloud, a link to the meaning's card and a save star; keys `m` `f` `n` answer and `Enter` goes next. Streak and best score; the end screen lists the words you missed. Only checked words of the eight gendered languages (no `mf`, no plural-only words) are asked, with the genders drawn evenly. The languages to ask are chips remembered in `ng.quiz` (separate from `ng.dict` and `ng.ui`). Entry: beside the search box and next to About in the footer.
- **Light / auto / dark theme** — three buttons at the top right (sun, half circle, moon). Auto follows the OS setting (`prefers-color-scheme`); the choice is kept in `localStorage['ng.theme']` and nothing is written until you touch it. Independent of the UI and dictionary languages. Dark reuses the existing ink-and-paper images through a CSS filter; no extra images.
- **Read aloud and copy** — Web Speech API for words and examples.

```bash
uv run --with jsonschema==4.26.0 --with pillow python3 scripts/build_site.py      # validate data, build dist/
uv run --with jsonschema==4.26.0 --with pillow --with pytest python3 -m pytest scripts/tests/test_build_site.py
PW_FROM=<dir containing node_modules/playwright-core> node scripts/smoke_site.mjs   # real-browser golden path (1280px / 375px)
PW_FROM=... node scripts/audit_center.mjs                           # pixel check of vertical centring (representative meanings x published languages; add --all-langs for all 11; all 100 take hours)
uv run --with pillow python3 scripts/gen_og.py                       # regenerate the share card site/og-image.png
npx wrangler deploy --config wrangler.site.jsonc                    # static Workers deploy (production: noun-gender.llll-ll.com)
```

Build, deploy and the data flow: [docs/site-architecture.md](docs/site-architecture.md) (Japanese). The meaning data format: `data/schema/meaning.schema.json`.

> **The sections below describe the old site (Next.js + D1, until the switch-over).** They stay accurate for the production site until it is replaced by the new one.

## Old site: Features

- **Multi-language Search** — Find words in English or any of the 8 supported languages
- **Gender Quiz** — Test your knowledge with interactive quizzes
- **A-Z Browse** — Explore the dictionary alphabetically
- **Audio Pronunciation** — Listen to native pronunciation via Web Speech API
- **Word Pages** — One page per word with its English definition, example and translations
- **Dark/Light Theme** — Solarized color scheme with theme toggle
- **11 UI Languages** — Interface available in English, Japanese, Chinese, and more

## Old site: Supported Languages

| Language | Gender System |
|----------|---------------|
| 🇫🇷 French | Masculine / Feminine |
| 🇩🇪 German | Masculine / Feminine / Neuter |
| 🇪🇸 Spanish | Masculine / Feminine |
| 🇮🇹 Italian | Masculine / Feminine |
| 🇵🇹 Portuguese | Masculine / Feminine |
| 🇷🇺 Russian | Masculine / Feminine / Neuter |
| 🇸🇦 Arabic | Masculine / Feminine |
| 🇮🇳 Hindi | Masculine / Feminine |

## Old site: How to Use

### Search

Type any word in the search box. Results show:
- The English word and its translations in your selected languages
- Gender indicator (m/f/n)
- Audio playback button

The top 50 results are shown first; press "Show more" for the next 50. Open a word to see its English definition and example.

### Browse

Click any letter (A-Z) to browse all words starting with that letter. Scroll down for infinite loading.

### Quiz

Select a language and test yourself:
1. A word appears in English
2. Choose the correct gender
3. See your score and streak

## Old site: Data

The dictionary data lives in `data/words/`: one JSON file per English headword (4,592 files, e.g. `data/words/b/bank.json`). Each word has one or more senses, and translations and genders belong to a sense. The format, the rules and the checks are specified in [docs/data-model.md](docs/data-model.md) (Japanese).

```bash
uv run python3 scripts/fmt.py                                        # rewrite word files into canonical form
uv run --with jsonschema==4.26.0 python3 scripts/validate.py         # check word files (exit 1 on errors)
```

The word files replaced the old CSV files in `data/` (still in git history at commit `bd080d1`). The app has no database and no HTTP API. At build time, `scripts/build-data.ts` turns the word files into one search index (`public/data/index.{hash}.json`), which the browser loads for search, browse, the quiz and the stats; and every word page (`/word/{slug}`) is generated statically from its word file. Building needs Node 22.18 or later.

```bash
npm ci
npm run build      # builds the search index, then the Next.js app
npm run preview    # runs the Cloudflare Worker locally
```

The rebuild is tracked in [Issue #8](https://github.com/kako-jun/noun-gender/issues/8).

## License

MIT License — feel free to use, modify, and distribute.

---

Made with ❤️ for language learners
