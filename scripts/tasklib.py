"""#10 のタスク（tasks.py）と結果の書き込み（apply.py）の共通の部品。規則は docs/data-model.md 11章。

ここに置くもの: タスクの種類の定義（対象・入力・決まりの文）、キー（呼び名）の読み書き、組 A・B・C の分け方、
対象の選び方、作ったときの欄の値（古くなったかを見るため）、文字の検査（R03〜R05）、`.tasks/` の状態のファイル。

標準ライブラリと scripts/wordlib.py・scripts/validate.py だけを使う（validate を読むので jsonschema が要る）。
ネットワークは使わない。
"""

import json
import os
import re
import secrets
import subprocess
import sys
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

import validate as vw  # noqa: E402
import wordlib as wl  # noqa: E402

RESULT_SCHEMA_PATH = wl.ROOT / "data" / "schema" / "tasks" / "result.schema.json"
TASKS_DIR = ".tasks"
HOLDS_FILE = "holds.jsonl"
LOCK_FILE = ".lock"

# 1つの語の中で勧める順（docs/data-model.md 11.2）。tasks.py が強制するのは「訳があってから gloss」
# 「legacy でなくなってから example」だけ
KINDS = ["senses", "verify", "word_gender", "label", "example_en", "gloss", "example"]
TR_KINDS = {"verify", "word_gender", "label", "gloss", "example"}
KIND_LANGS = {
    "senses": [],
    "example_en": [],
    "verify": wl.GENDER_LANGS,  # legacy の訳は性のある8言語にしか無い
    "word_gender": wl.GENDER_LANGS,
    "label": ["ja", "zh"],
    "gloss": wl.LANGS,
    "example": wl.LANGS,
}
ALL_GENDER = "gl8"  # verify だけ。性のある8言語をまとめた1つのタスク

# 長さの上限（文字数。NFC にしてから数える）
WORD_MAX = 40
LABEL_MAX = 12
SENTENCE_MAX = 300
ENGLISH_MAX = 250

TASK_ID_RE = re.compile(r"^(\d{8})-(\d{6})-([a-z_]+)-([a-z]{2}|gl8)-([0-9a-f]{4})$")
_SLUG = r"[a-z0-9]+(?:[-_][a-z0-9]+)*"
SENSE_KEY_RE = re.compile(rf"^({_SLUG})#([1-9][0-9]*)$")
TR_KEY_RE = re.compile(rf"^({_SLUG})#([1-9][0-9]*):([a-z]{{2}})$")
DRAFT_KEY_RE = re.compile(rf"^({_SLUG})~([1-9][0-9]*)$")


class TaskError(Exception):
    """タスクを作れない・読めない（終了コード 2）。"""


# ---------------------------------------------------------------- キー

def sense_key(slug: str, sid: int) -> str:
    return f"{slug}#{sid}"


def tr_key(slug: str, sid: int, lang: str) -> str:
    return f"{slug}#{sid}:{lang}"


def draft_key(slug: str, n: int) -> str:
    return f"{slug}~{n}"


def parse_key(key) -> dict | None:
    """キーを {"type": "sense"|"tr"|"draft", "slug", "id"|"n", "lang"} にする。形が違えば None。"""
    if not isinstance(key, str):
        return None
    if m := TR_KEY_RE.match(key):
        if m.group(3) not in wl.LANGS:
            return None
        return {"type": "tr", "slug": m.group(1), "id": int(m.group(2)), "lang": m.group(3)}
    if m := SENSE_KEY_RE.match(key):
        return {"type": "sense", "slug": m.group(1), "id": int(m.group(2))}
    if m := DRAFT_KEY_RE.match(key):
        return {"type": "draft", "slug": m.group(1), "n": int(m.group(2))}
    return None


def key_type(kind: str) -> str:
    if kind == "senses":
        return "draft"
    if kind == "example_en":
        return "sense"
    return "tr"


# ---------------------------------------------------------------- 語ファイルを読む

def word_path(root: Path, slug: str) -> Path:
    return root / vw.WORDS_REL / slug[0] / f"{slug}.json"


def load_words(root: Path) -> dict[str, dict]:
    """data/words/ の全部の語を {slug: 語} で読む。読めないファイルがあれば TaskError。"""
    words = {}
    top = root / vw.WORDS_REL
    if not top.is_dir():
        raise TaskError(f"{vw.WORDS_REL}/ が無い")
    for path in sorted(top.glob("*/*.json")):
        try:
            _, word = wl.load(path)
        except (OSError, ValueError) as e:
            raise TaskError(f"{path.relative_to(root).as_posix()} を読めない（validate.py で確かめる）: {e}") from None
        if not isinstance(word, dict) or not isinstance(word.get("en"), str):
            raise TaskError(f"{path.relative_to(root).as_posix()} の形が崩れている（validate.py で確かめる）")
        words[wl.slug_of(word["en"])] = word
    return words


def find_sense(word: dict, sid: int) -> dict | None:
    return next((s for s in word.get("senses", []) if s.get("id") == sid), None)


# ---------------------------------------------------------------- 組 A・B・C

def conflict_groups(words: dict[str, dict]) -> dict[tuple[str, str], dict[str, set[str]]]:
    """W01 の組（同じ言語の同じ訳語に違う性）: {(言語, 訳語): {性: {呼び名 slug#id}}}。

    判定は validate.gender_conflicts() と同じ（de・ru の性の無い plural_only は pl とみなす）。
    """
    seen: dict[tuple[str, str], dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for slug, word in words.items():
        for s in word["senses"]:
            for lang, tr in s["tr"].items():
                if lang not in wl.GENDER_LANGS:
                    continue
                g = tr.get("gender", "pl" if tr.get("plural_only") else None)
                if g is not None:
                    seen[(lang, tr["word"])][g].add(sense_key(slug, s["id"]))
    return {k: dict(v) for k, v in seen.items() if len(v) >= 2}


def conflict_slugs(words: dict[str, dict]) -> set[str]:
    """W01 の組に関わる語の slug 全部。"""
    return {
        ref.split("#")[0]
        for by_gender in conflict_groups(words).values()
        for refs in by_gender.values()
        for ref in refs
    }


def group_a(words: dict[str, dict]) -> set[str]:
    """組 A: W01 に関わる語・form を持つ語・W03・W04 の語。"""
    out = conflict_slugs(words)
    for slug, word in words.items():
        if any("form" in s for s in word["senses"]):
            out.add(slug)
        elif any(code in ("W03", "W04") for code, _ in vw.word_warnings(word)):
            out.add(slug)
    return out


def groups(words: dict[str, dict]) -> dict[str, str]:
    """{slug: "A"|"B"|"C"}。B は A のほかで draft_senses がある語、C は残り。"""
    a = group_a(words)
    return {slug: "A" if slug in a else ("B" if word["draft_senses"] else "C") for slug, word in words.items()}


def ordered_slugs(words: dict[str, dict]) -> list[str]:
    """作業の順序: 組 A → B → C、組の中は slug の順。"""
    g = groups(words)
    return sorted(words, key=lambda slug: (g[slug], slug))


# ---------------------------------------------------------------- 対象と、作ったときの欄の値

def _tr_view(tr: dict) -> dict:
    return {k: tr[k] for k in ("word", "gender", "plural_only") if k in tr}


def snapshot(kind: str, word: dict, key: str, draft: str | None = None) -> dict | None:
    """キーの「作ったときの欄の値」。apply.py は今の値と比べて、違えば R06（タスクを作ったあとで変わった）。

    書く先が無い（意味・訳が消えた）ときは None。senses は draft（作ったときの文字列）が今の draft_senses に
    あるかだけを見る。
    """
    k = parse_key(key)
    if kind == "senses":
        return {"draft": draft} if draft in word["draft_senses"] else None
    s = find_sense(word, k["id"])
    if s is None:
        return None
    if kind == "example_en":
        return {"gloss_en": s["gloss_en"], "example_en": s.get("example_en")}
    tr = s["tr"].get(k["lang"])
    if kind in ("word_gender", "label"):
        return {"gloss_en": s["gloss_en"], "tr": None if tr is None else _tr_view(tr)}
    if tr is None:
        return None
    if kind == "gloss":
        # gloss は gloss_en の訳なので、訳語や status が変わっても古くならない
        return {"gloss_en": s["gloss_en"], "gloss": tr.get("gloss")}
    if kind == "example":
        return {"example_en": s.get("example_en"), **_tr_view(tr), "legacy": tr["status"] == "legacy", "example": tr.get("example")}
    if kind == "verify":
        return {"gloss_en": s["gloss_en"], **_tr_view(tr), "status": tr["status"]}
    raise ValueError(kind)


def targets(kind: str, word: dict, langs: list[str]) -> list[tuple[str, str | None]]:
    """この語でまだ要る (キー, senses の候補の文字列) の一覧（キーの順）。"""
    slug = wl.slug_of(word["en"])
    out = []
    if kind == "senses":
        return [(draft_key(slug, n), d) for n, d in enumerate(word["draft_senses"], 1)]
    for s in word["senses"]:
        if kind == "example_en":
            if "example_en" not in s:
                out.append((sense_key(slug, s["id"]), None))
            continue
        for lang in langs:
            tr = s["tr"].get(lang)
            need = {
                "verify": tr is not None and tr["status"] == "legacy",
                "word_gender": tr is None,
                "label": tr is None,
                "gloss": tr is not None and "gloss" not in tr,
                "example": tr is not None and tr["status"] != "legacy" and "example_en" in s and "example" not in tr,
            }[kind]
            if need:
                out.append((tr_key(slug, s["id"], lang), None))
    return out


def task_langs(kind: str, lang: str | None) -> list[str]:
    """--lang の値を言語の一覧にする。合わなければ TaskError。"""
    if kind not in KINDS:
        raise TaskError(f"種類 {kind!r} は無い（{', '.join(KINDS)}）")
    allowed = KIND_LANGS[kind]
    if not allowed:
        if lang is not None:
            raise TaskError(f"{kind} は言語を持たない（--lang を書かない）")
        return []
    if lang is None:
        raise TaskError(f"{kind} は --lang が要る（{', '.join(allowed)}" + ("、gl8" if kind == "verify" else "") + "）")
    if lang == ALL_GENDER:
        if kind != "verify":
            raise TaskError("gl8（性のある8言語まとめて）は verify だけ")
        return list(wl.GENDER_LANGS)
    if lang not in allowed:
        raise TaskError(f"{kind} の言語は {', '.join(allowed)} のどれか" + ("、または gl8" if kind == "verify" else ""))
    return [lang]


# ---------------------------------------------------------------- エージェントに渡す items

def _sense_context(word: dict, s: dict) -> dict:
    out = {"en": word["en"]}
    if "form" in s:
        out["form"] = s["form"]
    out["gloss_en"] = s["gloss_en"]
    if "example_en" in s:
        out["example_en"] = s["example_en"]
    return out


def items_for(kind: str, word: dict, keys: list[tuple[str, str | None]]) -> list[dict]:
    """1つの語の、選んだキーの items（エージェントが読むもの）。訳の種類は意味ごとにまとめる。"""
    slug = wl.slug_of(word["en"])
    if kind == "senses":
        senses = [{k: s[k] for k in ("id", "form", "gloss_en") if k in s} for s in word["senses"]]
        return [{"key": key, "en": word["en"], "senses": senses, "draft": draft} for key, draft in keys]
    if kind == "example_en":
        out = []
        for key, _ in keys:
            s = find_sense(word, parse_key(key)["id"])
            ctx = _sense_context(word, s)
            ctx.pop("example_en", None)
            out.append({"key": key, **ctx})
        return out
    by_sense: dict[int, list[str]] = {}
    for key, _ in keys:
        k = parse_key(key)
        by_sense.setdefault(k["id"], []).append(k["lang"])
    out = []
    for sid, langs in by_sense.items():
        s = find_sense(word, sid)
        item = {"sense": sense_key(slug, sid), **_sense_context(word, s)}
        if kind == "verify" and word["draft_senses"]:
            item["draft_senses"] = list(word["draft_senses"])
        tr = {}
        for lang in langs:
            entry = {"key": tr_key(slug, sid, lang)}
            if kind in ("verify", "gloss", "example"):
                entry.update(_tr_view(s["tr"][lang]))
            tr[lang] = entry
        item["tr"] = tr
        out.append(item)
    return out


# ---------------------------------------------------------------- 決まりの文（in.json の rules）

def rules_text(kind: str, langs: list[str]) -> list[str]:
    """エージェントに渡す短い決まりの文。検査（check_*）と同じ値をここから出す。"""
    common = [
        "keys にあるキーごとに、items の結果を1つずつ返す（足りない・余分・同じキーが2つは全部を止める）。",
        "結果は {\"task_id\": …, \"items\": [{\"key\": …, …}]} の JSON だけ。形は result_schema。",
        "できない・分からない項目は {\"key\": …, \"skip\": \"理由\"} を返す（推測で埋めない）。",
        "文字列は1行。空にしない。前後に空白を置かない。改行・タブ・制御文字を入れない。",
    ]
    word_rule = (
        f"訳語（word）は訳の言語の文字と半角空白・ハイフン・アポストロフィだけ（数字・記号は不可）。{WORD_MAX}文字まで。"
        "冠詞を付けない（fr・de・es・it・pt）。de は大文字で始める。"
        "性（gender）は fr・es・it・pt・ar・hi が m・f・mf、de・ru が m・f・n・mf（mf は通性）。"
        "複数形だけの名詞は plural_only: true。de・ru は plural_only のとき gender を省く。ほかの言語は plural_only でも gender が要る。"
    )
    sentence_rule = (
        f"文は訳の言語の文字・ASCII の数字・その言語の句読点だけで書く（ラテン文字を使わない言語に英語を混ぜない）。{SENTENCE_MAX}文字まで。"
    )
    english_rule = (
        f"英語の文は ASCII の英数字・半角空白・. , ' - ( ) ? ! : ; \" とアクセント付きのラテン文字だけ。{ENGLISH_MAX}文字まで。"
    )
    per = {
        "senses": [
            "draft は語の意味の候補（英語の説明文）。今の意味（senses）と別の本当の意味なら action: promote、"
            "言い換え・動詞（to …）・今の意味と同じなら action: discard。",
            "promote のとき gloss_en（新しい意味の英語の説明文）を書いてよい。大文字で始め、見出し語を含めず、今の意味の gloss_en と同じにしない。"
            "省けば draft の先頭を大文字にして使う。",
            english_rule,
        ],
        "word_gender": [
            "意味（gloss_en）に合う訳語 word と性 gender を返す。",
            word_rule,
        ],
        "label": [
            f"意味（gloss_en）に合う短い見出し訳 word を返す（例 bank の金融機関の意味は ja 銀行）。{LABEL_MAX}文字まで。"
            "ja は漢字・かな・ー・々・ヶ・中黒、zh は漢字・中黒だけ。",
        ],
        "gloss": [
            "gloss_en を訳の言語に訳した説明文 gloss を返す。",
            sentence_rule,
        ],
        "example_en": [
            "見出し語（en か form。複数形・所有格はよい）を含む英語の例文 example_en を返す。",
            english_rule,
        ],
        "example": [
            "example_en を訳の言語に訳した例文 example を返す。訳語（word）を使う。",
            sentence_rule,
        ],
        "verify": [
            "今の訳語と性（tr）が、この意味（gloss_en・example_en）のものかを確かめる。",
            "正しければ verdict: ok。訳語か性が違えば verdict: fix と正しい word・gender（と plural_only）。"
            "fix では plural_only も書いたとおりになる（書かなければ消える）。",
            "意味そのものが混ざっている（gloss_en と訳が別の意味を指す・form と説明が合わないなど）なら verdict: sense_problem と note（説明）。人が直す。",
            word_rule,
        ],
    }
    return common + per[kind] + ([f"言語: {', '.join(langs)}"] if langs else [])


# ---------------------------------------------------------------- 文字の検査（R03〜R05）

CONTROL_RE = re.compile(
    "[\u0000-\u001f\u007f-\u009f​‎‏ -‮⁠⁦-⁩﻿\ud800-\udfff]"
)
ARTICLES = {
    "fr": ("le ", "la ", "les ", "l'", "l’", "un ", "une ", "des "),
    "de": ("der ", "die ", "das ", "den ", "dem ", "des ", "ein ", "eine "),
    "es": ("el ", "la ", "los ", "las ", "un ", "una ", "unos ", "unas "),
    "it": ("il ", "lo ", "la ", "i ", "gli ", "le ", "l'", "l’", "un ", "uno ", "una ", "un'", "un’"),
    "pt": ("o ", "a ", "os ", "as ", "um ", "uma ", "uns ", "umas "),
}
_LATIN_PUNCT = set(". , ; : ! ? ( ) \" « » “ ” „ ‘ ’ – — …".split()) | {" "}
SENTENCE_PUNCT = {
    **{lang: _LATIN_PUNCT for lang in ("fr", "de", "it", "pt", "ru")},
    "es": _LATIN_PUNCT | {"¿", "¡"},
    "ar": set("، ؛ ؟ . ! ( ) « »".split()) | {" "} | {chr(c) for c in range(0x0660, 0x066A)},
    "hi": set("। ॥ , . ? ! ( ) \"".split()) | {" "} | {chr(c) for c in range(0x0966, 0x0970)},
    "ja": set("。、「」『』（）！？…") | {chr(c) for c in range(0xFF10, 0xFF1A)},
    "zh": set("。，、；：！？「」“”（）《》…") | {chr(c) for c in range(0xFF10, 0xFF1A)},
}
ENGLISH_PUNCT = set(" .,'-()?!:;\"")


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def _chars(chars) -> str:
    return "、".join(f"{ch!r}（U+{ord(ch):04X}）" for ch in sorted(set(chars)))


def text_problem(s: str) -> str | None:
    """R03: 空・前後の空白・改行・タブ・制御文字。無ければ None。"""
    if s == "":
        return "空の文字列"
    if CONTROL_RE.search(s):
        bad = sorted({ch for ch in s if CONTROL_RE.match(ch)})
        return "改行・タブ・制御文字・目に見えない文字を含む: " + "、".join(f"U+{ord(ch):04X}" for ch in bad)
    if s != s.strip() or s[0].isspace() or s[-1].isspace():
        return "前後に空白がある"
    return None


def _letter_of(lang: str, ch: str) -> bool:
    """訳の言語の文字か（char_ok() から半角空白・ハイフン・アポストロフィを除いたもの）。"""
    return ch not in vw.COMMON_CHARS and vw.char_ok(lang, ch)


def check_word(lang: str, s: str) -> list[tuple[str, str]]:
    """訳語（性のある8言語）: R04（文字・冠詞・de の大文字）と R05（長さ）。"""
    out = []
    bad = [ch for ch in s if not vw.char_ok(lang, ch)]
    if bad:
        out.append(("R04", f"{lang} の訳語に使えない文字がある: {_chars(bad)}"))
    low = s.casefold()
    art = next((a for a in ARTICLES.get(lang, ()) if low.startswith(a) and len(s) > len(a)), None)
    if art:
        out.append(("R04", f"訳語が冠詞 {art.strip()!r} で始まる（冠詞を付けない）"))
    if lang == "de" and not s[:1].isupper():
        out.append(("R04", "de の訳語は大文字で始める"))
    if len(s) > WORD_MAX:
        out.append(("R05", f"訳語が {len(s)} 文字（{WORD_MAX} 文字まで）"))
    return out


def check_label(lang: str, s: str) -> list[tuple[str, str]]:
    """見出し訳（ja・zh）。"""
    out = []
    bad = [ch for ch in s if not vw.char_ok(lang, ch)]
    if bad:
        out.append(("R04", f"{lang} の見出し訳に使えない文字がある: {_chars(bad)}"))
    if len(s) > LABEL_MAX:
        out.append(("R05", f"見出し訳が {len(s)} 文字（{LABEL_MAX} 文字まで）"))
    return out


def check_sentence(lang: str, s: str) -> list[tuple[str, str]]:
    """訳の言語の文（gloss・example）。"""
    out = []
    punct = SENTENCE_PUNCT[lang]
    bad = [ch for ch in s if not (vw.char_ok(lang, ch) or ch in punct or "0" <= ch <= "9")]
    if bad:
        out.append(("R04", f"{lang} の文に使えない文字がある: {_chars(bad)}"))
    elif not any(_letter_of(lang, ch) for ch in s):
        out.append(("R04", f"{lang} の文字を1つも含まない"))
    if len(s) > SENTENCE_MAX:
        out.append(("R05", f"文が {len(s)} 文字（{SENTENCE_MAX} 文字まで）"))
    return out


def _english_ok(ch: str) -> bool:
    if ch.isascii():
        return ch.isalnum() or ch in ENGLISH_PUNCT
    return unicodedata.category(ch)[0] == "L" and unicodedata.name(ch, "").startswith("LATIN ")


def check_english(s: str, capital: bool = False) -> list[tuple[str, str]]:
    """英語の文（example_en・senses の gloss_en）。capital は大文字で始まること（gloss_en）。"""
    out = []
    bad = [ch for ch in s if not _english_ok(ch)]
    if bad:
        out.append(("R04", f"英語の文に使えない文字がある: {_chars(bad)}"))
    if capital and not s[:1].isupper():
        out.append(("R04", "大文字で始める"))
    if len(s) > ENGLISH_MAX:
        out.append(("R05", f"英語の文が {len(s)} 文字（{ENGLISH_MAX} 文字まで）"))
    return out


# ---------------------------------------------------------------- 結果の schema

def load_result_schema() -> dict:
    return json.loads(RESULT_SCHEMA_PATH.read_text(encoding="utf-8"))


def _refs(node) -> set[str]:
    if isinstance(node, dict):
        out = set()
        for k, v in node.items():
            if k == "$ref" and isinstance(v, str) and v.startswith("#/$defs/"):
                out.add(v.removeprefix("#/$defs/"))
            else:
                out |= _refs(v)
        return out
    if isinstance(node, list):
        return set().union(*(_refs(v) for v in node)) if node else set()
    return set()


def def_closure(schema: dict, names) -> dict:
    """$defs のうち names と、そこから $ref でたどれるもの。"""
    defs = schema["$defs"]
    todo, done = list(names), {}
    while todo:
        n = todo.pop()
        if n in done:
            continue
        done[n] = defs[n]
        todo += sorted(_refs(defs[n]) - set(done))
    return {n: done[n] for n in defs if n in done}


def kind_schema(kind: str, task_id: str | None = None) -> dict:
    """種類 kind の結果の schema（in.json に入れ、例の検査にも使う）。task_id を渡すとその値だけを通す。"""
    base = load_result_schema()
    item = {"oneOf": [{"$ref": f"#/$defs/{kind}"}, {"$ref": "#/$defs/skip"}]}
    return {
        "$schema": base["$schema"],
        "title": f"noun-gender #10 result ({kind})",
        "type": "object",
        "additionalProperties": False,
        "required": ["task_id", "items"],
        "properties": {
            "task_id": {"const": task_id} if task_id else {"$ref": "#/$defs/taskId"},
            "items": {"type": "array", "items": item},
        },
        "$defs": def_closure(base, [kind, "skip"] + ([] if task_id else ["taskId"])),
    }


def kind_of_task_id(task_id: str) -> str | None:
    m = TASK_ID_RE.match(task_id) if isinstance(task_id, str) else None
    return m.group(3) if m and m.group(3) in KINDS else None


# ---------------------------------------------------------------- .tasks/ の状態のファイル

def tasks_dir(root: Path) -> Path:
    return root / TASKS_DIR


def task_file(root: Path, task_id: str, suffix: str) -> Path:
    return tasks_dir(root) / f"{task_id}.{suffix}.json"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def write_json_atomic(path: Path, value) -> None:
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_text(dump_json(value), encoding="utf-8")
    os.replace(tmp, path)


def all_tasks(root: Path) -> list[dict]:
    d = tasks_dir(root)
    if not d.is_dir():
        return []
    out = []
    for p in sorted(d.glob("*.task.json")):
        try:
            out.append(read_json(p))
        except (OSError, ValueError) as e:
            raise TaskError(f"{p.relative_to(root).as_posix()} を読めない: {e}") from None
    return out


def read_holds(root: Path) -> list[dict]:
    p = tasks_dir(root) / HOLDS_FILE
    if not p.is_file():
        return []
    out = []
    for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
        if line.strip():
            try:
                out.append(json.loads(line))
            except ValueError as e:
                raise TaskError(f"{TASKS_DIR}/{HOLDS_FILE} の {n} 行目を読めない: {e}") from None
    return out


def append_holds(root: Path, holds: list[dict]) -> None:
    if not holds:
        return
    tasks_dir(root).mkdir(exist_ok=True)
    with (tasks_dir(root) / HOLDS_FILE).open("a", encoding="utf-8") as f:
        for h in holds:
            f.write(json.dumps(h, ensure_ascii=False) + "\n")


def busy(root: Path, kind: str) -> tuple[set[str], set[tuple[str, str]]]:
    """選ばないもの: (同じ種類の開いているタスクのキーと、保留のキー, 開いている senses タスクの (slug, 候補の文字列))。

    違う種類のタスクは同じキーを持ってよい（書く欄が違い、作ったときの欄の値も互いの欄を見ないため。
    word_gender・label と gloss・example、verify と example は対象が重ならない）。
    保留のキーはどの種類でも選ばない（意味が混ざっている訳に説明文や例文を書かない）。
    """
    keys, drafts = set(), set()
    for t in all_tasks(root):
        if t.get("state") != "open" or t["kind"] != kind:
            continue
        for key in t["keys"]:
            if kind == "senses":
                drafts.add((parse_key(key)["slug"], t["snapshots"][key]["draft"]))
            else:
                keys.add(key)
    keys |= {h["key"] for h in read_holds(root)}
    return keys, drafts


def git_head(root: Path) -> str | None:
    r = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def new_task_id(kind: str, lang: str | None, when: datetime) -> str:
    return f"{when:%Y%m%d}-{when:%H%M%S}-{kind}-{lang or 'en'}-{secrets.token_hex(2)}"


def create_exclusive(path: Path, text: str) -> bool:
    """path を排他で作る（O_EXCL）。もうあれば False。"""
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    except FileExistsError:
        return False
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    return True
