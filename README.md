# Noun Gender

[![CI](https://github.com/kako-jun/noun-gender/actions/workflows/ci.yml/badge.svg)](https://github.com/kako-jun/noun-gender/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![Cloudflare Workers](https://img.shields.io/badge/Runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

<p>
  <a href="https://nostalgic.llll-ll.com"><img src="https://api.nostalgic.llll-ll.com/visit?action=increment&id=github-a1478bc2&format=image&theme=github" alt="Visitors" align="middle"></a>
  <a href="https://nostalgic.llll-ll.com/yokoso"><img src="https://api.nostalgic.llll-ll.com/yokoso?action=get&id=github-a1478bc2&format=image" alt="Welcome" align="middle"></a>
</p>

<p>
  <a href="https://idle-agent-hub.llll-ll.com/"><img src="https://idle-agent-hub.llll-ll.com/badge/mint.webp" width="160" alt="Contributions welcome! (idle-agent-hub)"></a>
</p>

A dictionary for learning grammatical gender in languages like French, German, Spanish, Russian, Arabic and Hindi.

https://noun-gender.llll-ll.com

## About this site (このサイトについて)

Noun Gender is a **meaning-centred dictionary**: one *meaning* (e.g. "bank, the financial institution") holds the word, article, gender and plural for each of 11 languages (ja en zh fr de es it pt ru ar hi). Search from a word in any language, then see every language's word side by side. Design and progress: [Issue #8](https://github.com/kako-jun/noun-gender/issues/8).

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
uv run --with jsonschema==4.26.0 --with pillow --with numpy --with scipy --with pytest python3 -m pytest scripts/tests -q
PW_FROM=<dir containing node_modules/playwright-core> node scripts/smoke_site.mjs   # real-browser golden path (1280px / 375px)
PW_FROM=... node scripts/audit_center.mjs                           # pixel check of vertical centring (slow)
uv run --with pillow python3 scripts/gen_og.py                       # regenerate the share card site/og-image.png
npx wrangler deploy --config wrangler.site.jsonc                    # static Workers deploy (production: noun-gender.llll-ll.com)
```

## Data

- `data/meanings/` — published meanings, one JSON file each, with illustrations in `art/`.
- `data/words/` — the backlog of English sense entries that have not become meanings yet; entries are removed once used.

## Documentation

Site structure: [docs/site-architecture.md](docs/site-architecture.md). Adding meanings: [docs/add-meanings.md](docs/add-meanings.md) (both in Japanese). The meaning data format: `data/schema/meaning.schema.json`.

## Contributing

Issues and pull requests are welcome. Contributions are accepted under the MIT License.

## Author

kako-jun

- https://llll-ll.com
- https://github.com/kako-jun

## License

MIT. See [LICENSE](LICENSE).

Third-party materials (code, fonts, images, data) remain under their own licenses.
