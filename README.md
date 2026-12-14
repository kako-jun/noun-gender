# Noun Gender

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Cloudflare Pages](https://img.shields.io/badge/Deployed%20on-Cloudflare%20Pages-F38020?logo=cloudflare&logoColor=white)](https://pages.cloudflare.com/)

A web app for learning grammatical gender in languages like French, German, Spanish, and more. Search 4,600+ words across 8 languages with translations, meanings, and memory tricks.

## Features

- **Multi-language Search** — Find words in English or any of the 8 supported languages
- **Gender Quiz** — Test your knowledge with interactive quizzes
- **A-Z Browse** — Explore the dictionary alphabetically
- **Audio Pronunciation** — Listen to native pronunciation via Web Speech API
- **Memory Tricks** — Helpful hints to remember word genders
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
- The word in your selected language
- Gender indicator (m/f/n)
- English meaning
- Audio playback button

### Browse

Click any letter (A-Z) to browse all words starting with that letter. Scroll down for infinite loading.

### Quiz

Select a language and test yourself:
1. A word appears in English
2. Choose the correct gender
3. See your score and streak

## API Access

The app exposes a simple REST API for programmatic access:

```
GET /api/search?q=house&lang=de
```

Returns:
```json
{
  "results": [
    {
      "en": "house",
      "translation": "Haus",
      "gender": "n",
      "meaning": "A building for human habitation"
    }
  ]
}
```

## Data

The dictionary data lives in `data/words/`: one JSON file per English headword (4,592 files, e.g. `data/words/b/bank.json`). Each word has one or more senses, and translations and genders belong to a sense. The format, the rules and the checks are specified in [docs/data-model.md](docs/data-model.md) (Japanese).

```bash
uv run python3 scripts/fmt.py                                        # rewrite word files into canonical form
uv run --with jsonschema==4.26.0 python3 scripts/validate.py         # check word files (exit 1 on errors)
```

The word files replaced the old CSV files in `data/` (still in git history at commit `bd080d1`). The app does not read the word files yet: it still reads the Cloudflare D1 database loaded from the old CSV files, and that database can no longer be reloaded. A build step and the app wiring that read the word files come next ([Issue #8](https://github.com/kako-jun/noun-gender/issues/8)).

## License

MIT License — feel free to use, modify, and distribute.

---

Made with ❤️ for language learners
