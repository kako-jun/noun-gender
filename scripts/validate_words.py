#!/usr/bin/env python3
"""語ファイル（data/words/{slug の先頭1文字}/{slug}.json）の検査。規則は docs/data-model.md 5章。

実行:
    uv run --with jsonschema==4.26.0 python3 scripts/validate_words.py                 # data/words/ の全部
    uv run --with jsonschema==4.26.0 python3 scripts/validate_words.py PATH ...        # ファイルやディレクトリを指定
    uv run --with jsonschema==4.26.0 python3 scripts/validate_words.py --base origin/main   # D01〜D04 も

検査すること:
    E01〜E14（エラー）: 読み込み・schema・正規形・ファイルの場所・id と rep と retired の関係・form・NFC・整数
    W01〜W07（警告）  : 性の食い違い・見出し語と例文や説明文・訳語の文字の種類など
    D01〜D04（エラー）: --base を付けたときだけ。merge-base（--base の参照と HEAD の共通の祖先）の
                        data/words/ と、作業ツリーの data/words/ を比べる

引数のディレクトリは「語ファイルの根」（data/words/ と同じ並び）として、下を全部読む。
引数のファイルは、data/words/ の中にあればその並び（E04）も確かめ、外にあればファイル名と slug だけを確かめる
（例: data/schema/examples/*.json）。
シンボリックリンク（ファイルもディレクトリも）は E04 にして、たどらない・読まない。

終了コード:
    0 = エラーなし（警告は一覧を出すだけ。--strict のときは警告があれば 1）
    1 = エラー（E・D）がある
    2 = 検査できなかった（引数のパスが無い、--base の参照や共通の祖先が見つからない、--base で浅い clone など）
"""

import argparse
import json
import os
import re
import subprocess
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

from jsonschema import Draft202012Validator  # noqa: E402

import wordlib as wl  # noqa: E402

WORDS_REL = "data/words"
SLUG_RE = re.compile(r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$")
DIR_RE = re.compile(r"^[a-z0-9]$")


class CannotRun(Exception):
    """検査そのものができない（終了コード 2）。"""


@dataclass(frozen=True)
class Problem:
    path: str
    code: str
    message: str

    def line(self) -> str:
        return f"{self.path}: {self.code}: {self.message}"


def _short(value, limit: int = 80) -> str:
    r = repr(value) if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return r if len(r) <= limit else r[: limit - 1] + "…"


# ---------------------------------------------------------------- E02（schema）

def _schema_message(schema: dict, e) -> str:
    loc = wl.schema_location(schema, e.absolute_schema_path)
    where = "/".join(str(p) for p in e.absolute_path) or "(root)"
    kw = e.validator
    inst = e.instance
    if kw == "required":
        missing = [k for k in e.validator_value if isinstance(inst, dict) and k not in inst]
        what = f"必須のキー {', '.join(missing)} が無い"
    elif kw == "additionalProperties":
        allowed = e.schema.get("properties", {})
        extra = [k for k in inst if k not in allowed] if isinstance(inst, dict) else []
        what = f"置けないキー {', '.join(_short(k) for k in extra)} がある"
    elif kw == "type":
        what = f"型が違う（{e.validator_value} であること）: {_short(inst)}"
    elif kw == "enum":
        what = f"値 {_short(inst)} は使えない（使える値: {', '.join(map(str, e.validator_value))}）"
    elif kw == "const":
        what = f"値 {_short(inst)} は使えない（{_short(e.validator_value)} だけ）"
    elif kw == "pattern":
        what = f"値 {_short(inst)} が形に合わない"
    elif kw == "not" and loc.endswith("/noControl/not"):
        what = f"制御文字・目に見えない文字・文字の向きを変える制御文字・対になっていないサロゲートのどれかを含む: {_short(inst)}"
    elif kw == "not" and loc == "#/properties/en/allOf/1/not":
        what = f"Windows の予約名 {_short(inst)} は使えない"
    elif kw == "minimum":
        what = f"値 {_short(inst)} が小さい（{e.validator_value} 以上）"
    elif kw == "minItems":
        what = f"要素が足りない（{e.validator_value} 個以上）"
    elif kw == "minLength":
        what = "空の文字列は書けない"
    elif kw == "uniqueItems":
        what = "同じ値が2回ある"
    else:
        what = e.message
    return f"schema に合わない: {where}: {what}（{loc}）"


# ---------------------------------------------------------------- 警告

LATIN_LANGS = {"fr", "de", "es", "it", "pt"}
COMMON_CHARS = set(" -'’")
MIDDLE_DOTS = {"・", "·"}


def _is_han(ch: str) -> bool:
    name = unicodedata.name(ch, "")
    return name.startswith("CJK UNIFIED IDEOGRAPH") or name.startswith("CJK COMPATIBILITY IDEOGRAPH")


def char_ok(lang: str, ch: str) -> bool:
    """W04: 訳語の1文字がその言語の文字か（docs/data-model.md 5.4）。"""
    if ch in COMMON_CHARS:
        return True
    cp = ord(ch)
    if lang in ("ja", "zh"):
        if ch in MIDDLE_DOTS or _is_han(ch):
            return True
        if lang == "ja":
            return (
                0x3041 <= cp <= 0x3096  # ひらがな
                or 0x30A1 <= cp <= 0x30FA  # カタカナ（ヶ U+30F6 を含む）
                or cp in (0x30FC, 0x3005)  # ー・々
            )
        return False
    cat = unicodedata.category(ch)
    name = unicodedata.name(ch, "")
    if lang in LATIN_LANGS:
        # アクセント付きの文字（合成済み）と、合成済みの形が無いときのアクセント記号
        return (cat[0] == "L" and name.startswith("LATIN ")) or 0x0300 <= cp <= 0x036F
    if lang == "ru":
        return cat[0] in "LM" and name.startswith("CYRILLIC ")
    if lang == "ar":
        return cat[0] in "LM" and name.startswith("ARABIC ")
    if lang == "hi":
        return (cat[0] in "LM" and name.startswith("DEVANAGARI ")) or cp in (0x200C, 0x200D)
    return True


def _heads(word: dict, sense: dict) -> list[str]:
    heads = [word["en"]]
    if "form" in sense:
        heads.append(sense["form"])
    return [h.replace("’", "'") for h in heads]


def word_warnings(word: dict) -> list[tuple[str, str]]:
    """W02〜W07（1つの語ファイルの中で決まるもの）。schema に合う語を前提にする。"""
    out = []
    glosses = {}
    for s in word["senses"]:
        sid = s["id"]
        glosses.setdefault(s["gloss_en"], sid)
        heads = _heads(word, s)
        if "example_en" in s:
            t = s["example_en"].replace("’", "'")
            if not any(re.search(rf"\b{re.escape(h)}(?:s|es|'s|s')?(?!\w)", t, re.IGNORECASE) for h in heads):
                out.append(("W02", f"意味 {sid} の example_en が見出し語（{' / '.join(heads)}）を含まない"))
        t = s["gloss_en"].replace("’", "'")
        hit = [h for h in heads if re.search(rf"\b{re.escape(h)}(?!\w)", t, re.IGNORECASE)]
        if hit:
            out.append(("W03", f"意味 {sid} の gloss_en が見出し語 {hit[0]!r} を含む（循環定義の疑い）"))
        legacy = []
        for lang, tr in s["tr"].items():
            bad = sorted({ch for ch in tr["word"] if not char_ok(lang, ch)})
            if bad:
                chars = "、".join(f"{ch!r}（U+{ord(ch):04X}）" for ch in bad)
                out.append(("W04", f"意味 {sid} の {lang} の訳語 {tr['word']!r} に {lang} の文字でないものがある: {chars}"))
            if lang in wl.PLURAL_NO_GENDER_LANGS and tr.get("plural_only") is True and "gender" in tr:
                out.append(("W05", f"意味 {sid} の {lang} の訳に plural_only: true と gender の両方がある（gender は省く）"))
            if tr["status"] == "legacy":
                legacy.append(lang)
        if "form" in s and legacy:
            out.append(("W07", f"意味 {sid} は form {s['form']!r} を持つのに、訳 {', '.join(legacy)} が legacy（意味が混ざっていないか確かめる）"))
    for d in word["draft_senses"]:
        if d in glosses:
            out.append(("W06", f"draft_senses の {d!r} が意味 {glosses[d]} の gloss_en と同じ"))
    return out


def gender_conflicts(words: list[tuple[str, dict]]) -> list[Problem]:
    """W01: 同じ言語の同じ訳語に違う性（全ファイルを横断）。de・ru の性の無い plural_only は pl とみなす。"""
    seen: dict[tuple[str, str], dict[str, list[tuple[str, str]]]] = defaultdict(lambda: defaultdict(list))
    for shown, word in words:
        slug = wl.slug_of(word["en"])
        for s in word["senses"]:
            for lang, tr in s["tr"].items():
                if lang not in wl.GENDER_LANGS:
                    continue
                g = tr.get("gender", "pl" if tr.get("plural_only") else None)
                if g is None:
                    continue
                seen[(lang, tr["word"])][g].append((f"{slug}#{s['id']}", shown))
    out = []
    for (lang, w), by_gender in sorted(seen.items()):
        if len(by_gender) < 2:
            continue
        parts = []
        for g in sorted(by_gender):
            refs = by_gender[g]
            names = "・".join(r for r, _ in refs[:3]) + (f" ほか {len(refs) - 3}" if len(refs) > 3 else "")
            parts.append(f"{g}（{names}）")
        first = min(p for refs in by_gender.values() for _, p in refs)
        out.append(Problem(first, "W01", f"{lang} の訳語 {w!r} に違う性: {'、'.join(parts)}"))
    return out


# ---------------------------------------------------------------- ファイルを集める

@dataclass
class Target:
    path: Path
    shown: str  # 出力に使うパス（リポジトリの根からの相対パス。根の外なら引数のまま）


def _real(path: Path) -> Path:
    """親のディレクトリだけを実際のパスにする（最後の部分がシンボリックリンクでも、たどらない）。"""
    path = Path(os.path.abspath(path))
    return path.parent.resolve() / path.name


def _shown(path: Path, root: Path) -> str:
    try:
        return _real(path).relative_to(root).as_posix()
    except ValueError:
        return path.as_posix()


SYMLINK_MSG = "シンボリックリンクを置かない（検査はリンクの先をたどらない・読まない）"


def _walk_tree(top: Path, root: Path, problems: list[Problem]) -> list[Target]:
    targets = []
    for dirpath, dirnames, filenames in os.walk(top):
        d = Path(dirpath)
        depth = len(d.relative_to(top).parts)
        dirnames.sort()
        for name in list(dirnames):
            sub = d / name
            if sub.is_symlink():  # os.walk は下に入らないので、ここで止めないと中身が黙って検査から漏れる
                problems.append(Problem(_shown(sub, root), "E04", SYMLINK_MSG))
                dirnames.remove(name)
                continue
            if depth == 0 and DIR_RE.match(name):
                continue
            if depth == 0:
                problems.append(Problem(_shown(sub, root), "E04", "ディレクトリ名は slug の先頭1文字（a〜z・0〜9）だけ"))
            else:
                problems.append(Problem(_shown(sub, root), "E04", "語ファイルのディレクトリの下にディレクトリを置かない"))
            dirnames.remove(name)  # 下には入らない
        for name in sorted(filenames):
            f = d / name
            shown = _shown(f, root)
            if f.is_symlink():
                problems.append(Problem(shown, "E04", SYMLINK_MSG))
                continue
            if depth == 0:
                problems.append(Problem(shown, "E04", "語ファイルの根の直下にファイルを置かない（{slug の先頭1文字}/{slug}.json に置く）"))
                if name.endswith(".json"):
                    targets.append(Target(f, shown))
                continue
            if not name.endswith(".json"):
                problems.append(Problem(shown, "E04", ".json でないファイルを置かない"))
                continue
            stem = name[: -len(".json")]
            if not SLUG_RE.match(stem):
                problems.append(Problem(shown, "E04", f"ファイル名 {stem!r} が slug の形（{SLUG_RE.pattern}）でない"))
            elif stem[0] != d.name:
                problems.append(Problem(shown, "E04", f"ディレクトリが slug の先頭1文字 {stem[0]!r} でない"))
            targets.append(Target(f, shown))
    return targets


def _entries(top: Path) -> list[Path]:
    """top の下のファイルとシンボリックリンク（ディレクトリへのリンクも）。リンクの先には入らない。"""
    out = []
    for dirpath, dirnames, filenames in os.walk(top):
        d = Path(dirpath)
        out += [d / n for n in dirnames if (d / n).is_symlink()]
        out += [d / n for n in filenames]
    return sorted(out)


def collect(paths: list[Path], root: Path) -> tuple[list[Target], list[Problem]]:
    problems: list[Problem] = []
    targets: list[Target] = []
    words_dir = (root / WORDS_REL).resolve()
    expanded: list[Path] = []
    for p in paths:
        rp = _real(p)
        if not p.is_symlink() and p.is_dir() and rp != words_dir and rp.is_relative_to(words_dir):
            # data/words/ の中のディレクトリ（data/words/b など）は、下のファイルを1つずつ data/words/ の並びで確かめる
            expanded += _entries(p)
        else:
            expanded.append(p)
    for p in expanded:
        if p.is_symlink():
            problems.append(Problem(_shown(p, root), "E04", SYMLINK_MSG))
        elif p.is_dir():
            targets += _walk_tree(p, root, problems)
        elif p.is_file():
            rp = _real(p)
            shown = _shown(p, root)
            if rp.is_relative_to(words_dir):
                rel = rp.relative_to(words_dir).parts
                stem = p.name[: -len(".json")] if p.name.endswith(".json") else p.name
                if len(rel) != 2 or not p.name.endswith(".json") or not SLUG_RE.match(stem) or rel[0] != stem[0]:
                    problems.append(Problem(shown, "E04", "data/words/{slug の先頭1文字}/{slug}.json の形の場所でない"))
                if not p.name.endswith(".json"):
                    continue
            targets.append(Target(p, shown))
        else:
            raise CannotRun(f"{p} が無い")
    # 同じファイルを2回数えない
    uniq, seen = [], set()
    for t in targets:
        key = t.path.resolve()
        if key not in seen:
            seen.add(key)
            uniq.append(t)
    # E05: 小文字にすると重なるファイル名
    groups = defaultdict(list)
    for t in uniq:
        groups[str(t.path.resolve()).lower()].append(t.shown)
    for t in uniq:
        others = [s for s in groups[str(t.path.resolve()).lower()] if s != t.shown]
        if others:
            problems.append(Problem(t.shown, "E05", f"小文字にすると {', '.join(others)} と同じ名前になる"))
    return uniq, problems


# ---------------------------------------------------------------- 1ファイルの検査

def check_file(t: Target, validator: Draft202012Validator) -> tuple[list[Problem], dict | None]:
    """E01〜E04・E06〜E14 と W02〜W07。schema に合えば語を返す（W01 に使う）。"""
    out: list[Problem] = []
    seen: set[tuple[str, str]] = set()

    def add(code: str, msg: str) -> None:
        # 同じ行を2回出さない（schema の oneOf の枝ごとに同じ「必須のキー … が無い」が出るなど）
        if (code, msg) not in seen:
            seen.add((code, msg))
            out.append(Problem(t.shown, code, msg))

    try:
        raw = t.path.read_bytes()
    except OSError as e:
        add("E01", f"読めない: {e}")
        return out, None
    try:
        word = wl.parse(raw)
    except UnicodeDecodeError as e:
        add("E01", f"UTF-8 として読めない（{e.start} バイト目）")
        return out, None
    except ValueError as e:  # JSONDecodeError・BOM・キーの重複・NaN
        lineno = getattr(e, "lineno", None)
        detail = f"{lineno} 行 {e.colno} 列: {e.msg}" if lineno else str(e)
        add("E01", f"JSON として読めない（{detail}）")
        return out, None

    for code, msg in wl.value_problems(word):
        add(code, msg)
    schema_errors = sorted(
        validator.iter_errors(word), key=lambda e: ([str(p) for p in e.absolute_path], e.validator)
    )
    for e in schema_errors:
        add("E02", _schema_message(validator.schema, e))
    try:
        canonical = wl.canonicalize(word).encode("utf-8")
    except (KeyError, TypeError, AttributeError, ValueError):
        canonical = None  # 形が崩れていて正規形を作れない（E02 が出ている。対になっていないサロゲートも UTF-8 にできない）
    if canonical is not None and canonical != raw:
        add("E03", "正規形でない（scripts/fmt.py で直せる）")
    if schema_errors:
        return out, None

    stem = t.path.name[: -len(".json")] if t.path.name.endswith(".json") else t.path.name
    slug = wl.slug_of(word["en"])
    if slug != stem:
        add("E04", f"ファイル名 {stem!r} が slug {slug!r}（en の半角空白を _ にしたもの）と違う")
    for code, msg in wl.word_problems(word):
        add(code, msg)
    for code, msg in word_warnings(word):
        add(code, msg)
    return out, word


# ---------------------------------------------------------------- D01〜D04（--base）

def _git(root: Path, *args: str, stdin: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(root), *args], input=stdin, capture_output=True)


def merge_base(root: Path, ref: str) -> str:
    # 浅い clone では、merge-base が見つかっても、切られた履歴の上で違うコミットになることがある。
    # 見つかったかどうかにかかわらず、信用せずに止める
    if _git(root, "rev-parse", "--is-shallow-repository").stdout.strip() == b"true":
        raise CannotRun(
            "浅い clone では merge-base を信用できない（履歴が切られている）。"
            "CI では actions/checkout に fetch-depth: 0 を指定する。手元では git fetch --unshallow"
        )
    if _git(root, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}").returncode != 0:
        raise CannotRun(f"--base の参照 {ref!r} が見つからない")
    r = _git(root, "merge-base", ref, "HEAD")
    if r.returncode != 0:
        raise CannotRun(f"{ref!r} と HEAD の共通の祖先（merge-base）が見つからない")
    return r.stdout.decode().strip()


def _base_files(root: Path, commit: str) -> dict[str, bytes]:
    """commit の data/words/ の下の .json ファイルを {リポジトリの根からのパス: 中身} で返す。"""
    # パス（pathspec）で絞らず全部を出して、ここで絞る（何にも当たらないパスの扱いを git の版に頼らない）
    r = _git(root, "ls-tree", "-r", "-z", commit)
    if r.returncode != 0:
        raise CannotRun(f"git ls-tree に失敗した: {r.stderr.decode(errors='replace').strip()}")
    entries = []
    for item in r.stdout.split(b"\0"):
        if not item:
            continue
        meta, path = item.split(b"\t", 1)
        mode, kind, sha = meta.split()
        name = path.decode("utf-8", errors="surrogateescape")
        if not name.startswith(f"{WORDS_REL}/"):
            continue
        if kind == b"blob" and mode != b"120000" and name.endswith(".json"):  # 120000 はシンボリックリンク
            entries.append((name, sha.decode()))
    if not entries:
        return {}
    r = _git(root, "cat-file", "--batch", stdin="".join(f"{sha}\n" for _, sha in entries).encode())
    if r.returncode != 0:
        raise CannotRun(f"git cat-file に失敗した: {r.stderr.decode(errors='replace').strip()}")
    out, pos, data = {}, 0, r.stdout
    for name, _sha in entries:
        nl = data.index(b"\n", pos)
        size = int(data[pos:nl].split()[2])
        out[name] = data[nl + 1 : nl + 1 + size]
        pos = nl + 1 + size + 1
    return out


def _as_int(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return None


def _ids(word, key: str) -> set[int]:
    items = word.get(key) if isinstance(word, dict) else None
    out = set()
    for x in items if isinstance(items, list) else []:
        i = _as_int(x.get("id")) if isinstance(x, dict) else None
        if i is not None:
            out.add(i)
    return out


def _first_symlink(root: Path, rel: str) -> str | None:
    """rel（リポジトリの根からのパス）の途中か最後で、最初にシンボリックリンクになっている部分。無ければ None。"""
    parts = rel.split("/")
    for i in range(1, len(parts) + 1):
        prefix = "/".join(parts[:i])
        if (root / prefix).is_symlink():
            return prefix
    return None


def _under_link(path: Path, link: Path) -> bool:
    """path がリンク link そのものか link を通る場所か。

    まずシンボリックリンクを解決せずに比べる。リポジトリの根がリンクを通る別の名前で渡されたとき
    （macOS の /tmp → /private/tmp など）は字面では比べられないので、両方の実際のパスでも比べる。
    """
    p = Path(os.path.abspath(path))
    if p == link or p.is_relative_to(link):
        return True
    return Path(os.path.realpath(p)).is_relative_to(Path(os.path.realpath(link)))


def compare_with_base(root: Path, mb: str, base: dict[str, bytes], reported: set[tuple[str, str]]) -> list[Problem]:
    """D01〜D04。reported は通常の検査で出た (パス, 規則の番号)。

    head のファイルが読めず比べられないときは、通常の検査がそのファイルに E01・E04 を出していなければ
    （引数でファイルを絞ったとき）、ここで出す（D01〜D03 を黙って飛ばさない）。
    """
    out = []
    short = mb[:12]
    links = set()
    for rel, raw in sorted(base.items()):
        try:
            old = wl.parse(raw)
        except ValueError:
            continue  # base で読めないファイルは比べられない
        head_path = root / rel
        link = _first_symlink(root, rel)
        if link is not None:  # data/words/ やその下のディレクトリ、ファイルそのものがリンク。たどらない
            if (link, "E04") not in reported and link not in links:
                links.add(link)
                out.append(Problem(link, "E04", f"{SYMLINK_MSG}。base（{short}）と比べられない（D01〜D03 を確かめていない）"))
            continue
        if not head_path.is_file():
            out.append(Problem(rel, "D04", f"base（{short}）にあった語ファイルが消えた、または名前が変わった（語の削除・改名の手順はまだ決めていない）"))
            continue
        try:
            new = wl.parse(head_path.read_bytes())
        except (OSError, ValueError) as e:
            if (rel, "E01") not in reported:
                out.append(Problem(rel, "E01", f"読めないので base（{short}）と比べられない（D01〜D03 を確かめていない）: {e}"))
            continue
        old_all = _ids(old, "senses") | _ids(old, "retired")
        new_all = _ids(new, "senses") | _ids(new, "retired")
        lost = sorted(old_all - new_all)
        if lost:
            out.append(Problem(rel, "D01", f"base（{short}）にあった id {lost} が senses にも retired にも無い（id を消すときは retired に記録する）"))
        unretired = sorted(_ids(old, "retired") - _ids(new, "retired"))
        if unretired:
            out.append(Problem(rel, "D02", f"base（{short}）の retired にあった id {unretired} が retired に無い（retired の記録は消さない・senses に戻さない）"))
        old_next = _as_int(old.get("next_id")) if isinstance(old, dict) else None
        new_next = _as_int(new.get("next_id")) if isinstance(new, dict) else None
        if old_next is not None and new_next is not None and new_next < old_next:
            out.append(Problem(rel, "D03", f"next_id が base（{short}）の {old_next} から {new_next} に減った（next_id は減らさない）"))
    return out


# ---------------------------------------------------------------- 本体

def run(paths: list[Path] | None, root: Path, base: str | None = None) -> tuple[list[Problem], int, list[str]]:
    """検査して (問題の一覧, 検査したファイルの数, 前置きの文) を返す。検査できないときは CannotRun。"""
    root = root.resolve()
    notes = []
    problems: list[Problem] = []
    base_files: dict[str, bytes] = {}
    mb = None
    if base is not None:  # 検査できないなら先に止める
        mb = merge_base(root, base)
        base_files = _base_files(root, mb)
        notes.append(f"変更前との比較の基準: {mb[:12]}（{base} と HEAD の merge-base）")
    link = _first_symlink(root, WORDS_REL)
    if link is not None:
        # data/ や data/words/ そのものがリンク。--base の有無にかかわらずここで E04 にして、たどらない・読まない
        # （compare_with_base() は同じ E04 を二重に出さない）。リンクを通る引数も読まない
        problems.append(Problem(link, "E04", SYMLINK_MSG))
        inside = root / link
        paths = [p for p in paths or [] if not _under_link(p, inside)]
    elif paths is None:
        words = root / WORDS_REL
        if words.is_dir():
            paths = [words]
        elif base_files:
            notes.append(
                f"{WORDS_REL}/ が無い（base にはあった語ファイル {len(base_files)} 件が消えている。D04 に出す）。検査する語ファイルは 0 件。"
            )
            paths = []
        else:
            notes.append(f"{WORDS_REL}/ がまだ無い（PR 3 の移行で作る）。検査する語ファイルは 0 件。")
            paths = []
    schema = wl.load_schema()
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)

    targets, found = collect(paths, root)
    problems += found
    good: list[tuple[str, dict]] = []
    for t in sorted(targets, key=lambda t: t.shown):
        found, word = check_file(t, validator)
        problems += found
        if word is not None:
            good.append((t.shown, word))
    problems += gender_conflicts(good)
    if mb is not None:
        problems += compare_with_base(root, mb, base_files, {(p.path, p.code) for p in problems})
    problems.sort(key=lambda p: (p.path, p.code))
    return problems, len(targets), notes


def _counts(problems: list[Problem]) -> str:
    c = Counter(p.code for p in problems)
    return "、".join(f"{k} {v}" for k, v in sorted(c.items()))


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except AttributeError:
        pass
    ap = argparse.ArgumentParser(description="語ファイルの検査（docs/data-model.md 5章）")
    ap.add_argument("paths", nargs="*", type=Path, help="検査するファイルかディレクトリ（既定は data/words/）")
    ap.add_argument("--base", metavar="REF", help="この git の参照と HEAD の merge-base と比べる（D01〜D04）")
    ap.add_argument("--strict", action="store_true", help="警告があっても終了コード 1 にする")
    ap.add_argument("--root", type=Path, default=wl.ROOT, help="リポジトリの根（既定はこのスクリプトのリポジトリ）")
    args = ap.parse_args(argv)

    try:
        problems, nfiles, notes = run(args.paths or None, args.root, args.base)
    except CannotRun as e:
        print(f"検査できない: {e}")
        return 2
    for n in notes:
        print(n)
    for p in problems:
        print(p.line())
    errors = [p for p in problems if p.code[0] in "ED"]
    warnings = [p for p in problems if p.code[0] == "W"]
    print()
    print(f"検査した語ファイル: {nfiles} 件")
    print(f"エラー: {len(errors)} 件" + (f"（{_counts(errors)}）" if errors else ""))
    print(f"警告: {len(warnings)} 件" + (f"（{_counts(warnings)}）" if warnings else ""))
    if errors:
        print("結果: FAIL")
        return 1
    if warnings and args.strict:
        print("結果: FAIL（--strict で警告あり）")
        return 1
    print("結果: PASS" + ("（警告あり）" if warnings else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
