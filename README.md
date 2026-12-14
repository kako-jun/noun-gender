# Noun Gender

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Cloudflare Workers](https://img.shields.io/badge/Runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

A web app for learning grammatical gender in languages like French, German, Spanish, and more. Search 4,600+ words across 8 languages with their translations and genders.

## Features

- **Multi-language Search** — Find words in English or any of the 8 supported languages
- **Gender Quiz** — Test your knowledge with interactive quizzes
- **A-Z Browse** — Explore the dictionary alphabetically
- **Audio Pronunciation** — Listen to native pronunciation via Web Speech API
- **Word Pages** — One page per word with its English definition, example and translations
- **Dark/Light Theme** — Solarized color scheme with theme toggle
- **11 UI Languages** — Interface available in English, Japanese, Chinese, and more

## Supported Languages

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

## How to Use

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

## Data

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
