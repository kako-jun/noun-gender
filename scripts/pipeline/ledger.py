"""パイプラインの共通部品: 旧データ（data/words/。作る意味の在庫＝キュー）と意味ファイルの読み書き。

語義のキー: `slug#3`（senses の id 3）・`slug#d2`（draft_senses の 2 番目。1 始まり）。
draft_senses から消すときは要素を null に置き換える（後ろの番号がずれないように）。
senses が空で draft_senses が全部 null になったファイルは消す。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import validate_meanings as vm  # noqa: E402

LANGS = vm.LANGS
GENDERED = "fr de es it pt ru ar hi".split()
REASONS = ("not_noun", "duplicate", "other")
KEY_RE = re.compile(r"^([a-z0-9_-]+)#(d?)([1-9][0-9]*)$")


def words_dir(root):
    return Path(root) / "data" / "words"


def meanings_dir(root):
    return Path(root) / "data" / "meanings"


def pending_dir(root):
    return Path(root) / "data" / "pending"


def discarded_path(root):
    return Path(root) / "data" / "discarded.jsonl"


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, data):
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def parse_key(key):
    m = KEY_RE.match(key)
    if not m:
        raise ValueError(f"語義のキーの形が違う: {key!r}（slug#3 か slug#d2）")
    return m.group(1), bool(m.group(2)), int(m.group(3))


def word_path(root, slug):
    return words_dir(root) / slug[0] / f"{slug}.json"


def queue_files(root):
    return sorted(words_dir(root).glob("*/*.json"))


def remaining(data, slug):
    """その語ファイルに残っている語義のキー（senses を id 順、次に下書きを番号順）。"""
    keys = [f"{slug}#{s['id']}" for s in sorted(data.get("senses", []), key=lambda s: s["id"])]
    keys += [f"{slug}#d{n}" for n, t in enumerate(data.get("draft_senses", []), 1) if t is not None]
    return keys


def find_sense(root, key):
    """キーの語義を返す。(語ファイルの中身, 語義)。無ければ None。下書きは {"gloss_en": …}。"""
    slug, draft, n = parse_key(key)
    path = word_path(root, slug)
    if not path.is_file():
        return None
    data = read_json(path)
    if draft:
        drafts = data.get("draft_senses", [])
        if n > len(drafts) or drafts[n - 1] is None:
            return None
        return data, {"gloss_en": drafts[n - 1]}
    for s in data.get("senses", []):
        if s["id"] == n:
            return data, s
    return None


def remove_senses(root, keys, dry_run=False):
    """キューから語義を消す。実際に消した（消す）キーを返す。無いキーは何もしない（2回実行しても壊れない）。"""
    done = []
    for key in sorted(set(keys)):
        if find_sense(root, key) is None:
            continue
        done.append(key)
        if dry_run:
            continue
        slug, draft, n = parse_key(key)
        path = word_path(root, slug)
        data = read_json(path)
        if draft:
            data["draft_senses"][n - 1] = None
        else:
            data["senses"] = [s for s in data["senses"] if s["id"] != n]
        if remaining(data, slug):
            write_json(path, data)
        else:
            path.unlink()
            if not any(path.parent.iterdir()):
                path.parent.rmdir()
    return done


def cited_keys(meaning):
    """意味ファイルが使った旧語義のキー（source と、語の old-data[-person]:キー）。"""
    keys = {meaning["source"]}
    for ws in meaning["words"].values():
        for w in ws:
            if w["source"].startswith(("old-data:", "old-data-person:")):
                keys.add(w["source"].split(":", 1)[1])
    return keys


def meaning_files(directory):
    """m001.json … を番号順に。"""
    return sorted(Path(directory).glob("m*.json"), key=lambda p: (len(p.stem), p.stem))


def load_meanings(directory):
    return [read_json(f) for f in meaning_files(directory)]


def text_errors(meaning):
    """挿絵を除く完成検査のエラー。空なら文章・語は完成。"""
    from jsonschema import Draft202012Validator

    validator = Draft202012Validator(vm.load_schema())
    errors, _ = vm.check_meaning(meaning, f"{meaning.get('id')}.json", validator, complete=True, art=False)
    return errors


STAGES = ("gender", "review")  # 性の確定（手順3）と言語面レビュー（手順4）。data/pending/ だけが持つ


def missing_work(meaning):
    """data/pending/ の意味に残っている作業。空なら挿絵を待つだけ。"""
    todo = ["patch"] if text_errors(meaning) else []
    return todo + [s for s in STAGES if s not in meaning.get("stage", [])]


def used_keys(root):
    """使い終わった語義: 公開済みの全部と、data/pending/ の作業が終わった分。"""
    used = set()
    for m in load_meanings(meanings_dir(root)):
        used |= cited_keys(m)
    for m in load_meanings(pending_dir(root)):
        if not missing_work(m):
            used |= cited_keys(m)
    return used


def read_discarded(root):
    p = discarded_path(root)
    if not p.is_file():
        return []
    return [json.loads(line) for line in p.read_text(encoding="utf-8").splitlines() if line.strip()]


def next_id(root):
    ids = [int(f.stem[1:]) for d in (meanings_dir(root), pending_dir(root)) for f in meaning_files(d)]
    return max(ids, default=0) + 1


def mid(n):
    return f"m{n:03d}"
