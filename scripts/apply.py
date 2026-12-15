#!/usr/bin/env python3
"""#10 のタスクの結果を検査して語ファイルに書く（docs/data-model.md 11章）。語ファイルに書くのはこのスクリプトだけ。

実行:
    uv run --with jsonschema==4.26.0 python3 scripts/apply.py .tasks/{task_id}.out.json
    uv run --with jsonschema==4.26.0 python3 scripts/apply.py --dry-run .tasks/{task_id}.out.json

流れ:
    1. タスク全体の検査（T01〜T04）。当たれば何も書かない
    2. 前提の検査: validate.py にエラーが無い・data/words/ にコミットしていない変更が無い（--allow-dirty で外せる）・
       ほかの apply.py が動いていない（.tasks/.lock）
    3. 項目ごとの検査（R01〜R07）。当たった項目だけを却下し、ほかは書く
    4. 変わった語を正規形で書く
    5. 書いたあとの検査（id・retired・next_id をメモリの中で比べ、validate.run() で全部の語ファイル）。
       エラーがあれば書いた語を全部もとのバイト列に戻す
    6. タスクを applied にし、.tasks/{task_id}.report.json を書き、保留を .tasks/holds.jsonl に足す

--dry-run は検査だけをして、何も書かず状態も変えない（書いたあとの validate.run() は動かさない）。
コミットはしない（1つのタスクを1つのコミットにする。コミットの文の案を出す）。ネットワークは使わない。

終了コード:
    0 = 全部受け付けた（skip と保留は却下でない）
    1 = タスク全体の誤り（T01〜T04）・却下した項目がある（受け付けた項目は書いた）・書いたあとの検査で戻した
    2 = 前提が満たされない（validate.py のエラー・コミットしていない変更・ロック・読めないファイル）
"""

import argparse
import copy
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

from jsonschema import Draft202012Validator  # noqa: E402

import tasklib as tl  # noqa: E402
import validate as vw  # noqa: E402
import wordlib as wl  # noqa: E402

WARN_CODES = {"W02", "W03", "W04", "W05", "W06"}  # 増えたら R07（W01 は注記、W07 は legacy の印なので見ない）


class Stop(Exception):
    """apply.py を止める。code は終了コード、lines は出す行。"""

    def __init__(self, code: int, lines: list[str]):
        super().__init__("\n".join(lines))
        self.code = code
        self.lines = lines


# ---------------------------------------------------------------- 1. タスク全体の検査

def read_result(path: Path) -> dict:
    """T03: JSON として読めるか・外側の形。"""
    try:
        data = wl.parse(path.read_bytes())
    except OSError as e:
        raise Stop(2, [f"{path}: 読めない: {e}"]) from None
    except UnicodeDecodeError as e:
        raise Stop(1, [f"{path}: T03: UTF-8 として読めない（{e.start} バイト目）"]) from None
    except ValueError as e:
        lineno = getattr(e, "lineno", None)
        detail = f"{lineno} 行 {e.colno} 列: {e.msg}" if lineno else str(e)
        raise Stop(1, [f"{path}: T03: JSON として読めない（{detail}）"]) from None
    root_schema = tl.load_result_schema()
    errors = sorted(Draft202012Validator(root_schema).iter_errors(data), key=lambda e: list(map(str, e.absolute_path)))
    if errors:
        raise Stop(1, [f"{path}: T03: 結果の外側の形が違う: {vw._schema_message(root_schema, e)}" for e in errors[:20]])
    return data


def load_task(root: Path, result: dict, path: Path) -> dict:
    task_id = result["task_id"]
    tpath = tl.task_file(root, task_id, "task") if tl.TASK_ID_RE.match(task_id) else None
    if tpath is None or not tpath.is_file():
        raise Stop(1, [f"{path}: T01: タスク {task_id!r} は発行していない（{tl.TASKS_DIR}/ に無い）"])
    task = tl.read_json(tpath)
    if task.get("state") != "open":
        raise Stop(1, [f"{path}: T02: タスク {task_id} はもう {task.get('state')}（同じ結果を2回書かない）"])
    return task


def check_keys(task: dict, result: dict, path: Path) -> None:
    """T04: キーの集まりがタスクと完全に同じか。足りない・余分・重なりを全部出す。"""
    want = task["keys"]
    got = Counter(item["key"] for item in result["items"])
    missing = [k for k in want if k not in got]
    extra = sorted(k for k in got if k not in set(want))
    dup = sorted(k for k, n in got.items() if n > 1)
    lines = []
    if missing:
        lines.append(f"{path}: T04: 足りないキー {len(missing)} 個: {', '.join(missing)}")
    if extra:
        lines.append(f"{path}: T04: タスクに無いキー {len(extra)} 個: {', '.join(extra)}")
    if dup:
        lines.append(f"{path}: T04: 2回以上あるキー {len(dup)} 個: {', '.join(dup)}")
    if lines:
        raise Stop(1, lines)


# ---------------------------------------------------------------- 2. 前提の検査

def dirty_words(root: Path) -> list[str]:
    r = subprocess.run(
        ["git", "-C", str(root), "status", "--porcelain=v1", "--untracked-files=all", "--", vw.WORDS_REL],
        capture_output=True, text=True,
    )
    if r.returncode != 0:
        raise Stop(2, [f"git の状態を確かめられない（{r.stderr.strip()}）。確かめずに進めるなら --allow-dirty"])
    return [line for line in r.stdout.splitlines() if line.strip()]


def check_valid(root: Path) -> None:
    try:
        problems, _, _ = vw.run(None, root)
    except vw.CannotRun as e:
        raise Stop(2, [f"validate.py が動かない: {e}"]) from None
    errors = [p for p in problems if p.code[0] in "ED"]
    if errors:
        raise Stop(2, ["validate.py にエラーがあるので書かない（先に直す）:"] + [p.line() for p in errors[:20]])


class Lock:
    def __init__(self, root: Path):
        self.path = tl.tasks_dir(root) / tl.LOCK_FILE
        self.held = False

    def __enter__(self):
        if not tl.create_exclusive(self.path, f"{os.getpid()}\n"):
            raise Stop(2, [f"ほかの apply.py が動いている（{tl.TASKS_DIR}/{tl.LOCK_FILE}。動いていないなら消してからやり直す）"])
        self.held = True
        return self

    def __exit__(self, *exc):
        if self.held:
            self.path.unlink(missing_ok=True)


# ---------------------------------------------------------------- 3. 項目ごとの検査

class Checker:
    def __init__(self, kind: str):
        self.kind = kind
        self.result_schema = tl.load_result_schema()
        self.word_schema = wl.load_schema()
        self.word_validator = Draft202012Validator(self.word_schema)
        tr_props = self.word_schema["$defs"]["sense"]["properties"]["tr"]["properties"]
        self.genders = {}
        for lang, ref in tr_props.items():
            d = self.word_schema["$defs"][ref["$ref"].removeprefix("#/$defs/")]
            if "gender" in d["properties"]:
                self.genders[lang] = d["properties"]["gender"]["enum"]

    # R01
    def shape(self, item: dict) -> list[tuple[str, str]]:
        kind = self.kind
        if "skip" in item:
            name = "skip"
        elif kind == "senses":
            name = {"promote": "senses_promote", "discard": "senses_discard"}.get(item.get("action"))
            if name is None:
                return [("R01", f"action は promote か discard（{vw._short(item.get('action'))}）")]
        elif kind == "verify":
            name = {"ok": "verify_ok", "fix": "verify_fix", "sense_problem": "verify_sense_problem"}.get(item.get("verdict"))
            if name is None:
                return [("R01", f"verdict は ok・fix・sense_problem のどれか（{vw._short(item.get('verdict'))}）")]
        else:
            name = kind
        schema = {"$ref": f"#/$defs/{name}", "$defs": self.result_schema["$defs"]}
        out = []
        for e in sorted(Draft202012Validator(schema).iter_errors(item), key=lambda e: list(map(str, e.absolute_path))):
            if e.validator == "anyOf" and "plural_only" in str(e.validator_value):
                out.append(("R01", "gender か plural_only のどちらかが要る"))
            else:
                out.append(("R01", vw._schema_message(schema, e).replace("schema に合わない", f"{kind} の結果の形に合わない", 1)))
        return out

    # R02
    def gender(self, lang: str, item: dict) -> list[tuple[str, str]]:
        allowed = self.genders[lang]
        if "gender" in item:
            if item["gender"] not in allowed:
                return [("R02", f"{lang} の性に {item['gender']!r} は使えない（使える値: {'・'.join(allowed)}）")]
            return []
        if item.get("plural_only") is True and lang in wl.PLURAL_NO_GENDER_LANGS:
            return []
        return [("R02", f"{lang} の訳には gender が要る（gender を省けるのは de・ru の plural_only だけ）")]

    def text(self, item: dict, field: str) -> list[tuple[str, str]]:
        msg = tl.text_problem(item[field])
        return [("R03", f"{field}: {msg}")] if msg else []

    # R07
    def word_problems(self, before: dict, after: dict) -> list[tuple[str, str]]:
        out = []
        for e in sorted(self.word_validator.iter_errors(after), key=lambda e: list(map(str, e.absolute_path))):
            out.append(("R07", vw._schema_message(self.word_schema, e)))
        if out:
            return out
        out += [("R07", f"{code}: {msg}") for code, msg in wl.word_problems(after) + wl.value_problems(after)]
        old = {(c, m) for c, m in vw.word_warnings(before) if c in WARN_CODES}
        out += [("R07", f"警告が増える {c}: {m}") for c, m in vw.word_warnings(after) if c in WARN_CODES and (c, m) not in old]
        return out


def _nfc_item(item: dict) -> dict:
    return {k: tl.nfc(v) if isinstance(v, str) else v for k, v in item.items()}


def apply_item(ck: Checker, task: dict, word: dict, item: dict) -> tuple[str, list[tuple[str, str]], dict | None, str | None]:
    """1つの項目を語に当てる。(結果の種類, 問題, 新しい語, 注記) を返す。

    結果の種類: accepted・rejected・skipped・held。新しい語は accepted のときだけ。
    """
    kind = task["kind"]
    key = item["key"]
    probs = ck.shape(item)
    if probs:
        return "rejected", probs, None, None
    item = _nfc_item(item)
    if "skip" in item:
        return "skipped", [], None, item["skip"]
    stored = task["snapshots"][key]
    k = tl.parse_key(key)
    cur = tl.snapshot(kind, word, key, stored.get("draft") if kind == "senses" else None)
    if cur != stored:
        what = "書く先が無くなった" if cur is None else "書く先の欄の値が変わった"
        return "rejected", [("R06", f"タスクを作ったあとで{what}（上書きしない）")], None, None

    new = copy.deepcopy(word)
    probs = []
    note = None
    lang = k.get("lang")
    if kind == "senses":
        draft = stored["draft"]
        if item["action"] == "promote":
            if "gloss_en" in item:
                probs += ck.text(item, "gloss_en")
                gloss = item["gloss_en"]
            else:
                gloss = draft[:1].upper() + draft[1:]
            if not probs:
                probs += [(c, f"gloss_en: {m}") for c, m in tl.check_english(gloss, capital=True)]
            if any(s["gloss_en"] == gloss for s in word["senses"]):
                probs.append(("R07", f"gloss_en {gloss!r} が今ある意味の gloss_en と同じ"))
            new["senses"].append({"id": new["next_id"], "gloss_en": gloss, "tr": {}})
            new["next_id"] += 1
        new["draft_senses"].remove(draft)
    elif kind == "example_en":
        probs += ck.text(item, "example_en") or tl.check_english(item["example_en"])
        tl.find_sense(new, k["id"])["example_en"] = item["example_en"]
    else:
        s = tl.find_sense(new, k["id"])
        tr = s["tr"].get(lang)
        if kind == "label":
            probs += ck.text(item, "word") or tl.check_label(lang, item["word"])
            s["tr"][lang] = {"word": item["word"], "status": "filled"}
        elif kind in ("gloss", "example"):
            probs += ck.text(item, kind) or tl.check_sentence(lang, item[kind])
            tr[kind] = item[kind]
        elif kind == "word_gender" or (kind == "verify" and item["verdict"] == "fix"):
            probs += ck.text(item, "word") or tl.check_word(lang, item["word"])
            probs += ck.gender(lang, item)
            entry = {"word": item["word"]}
            for f in ("gender", "plural_only"):
                if f in item:
                    entry[f] = item[f]
            for f in ("gloss", "example"):  # verify の fix: 説明文・例文は残す（status は訳語と性の印）
                if tr is not None and f in tr:
                    entry[f] = tr[f]
            entry["status"] = "filled"
            s["tr"][lang] = entry
        elif kind == "verify" and item["verdict"] == "ok":
            tr["status"] = "filled"
        elif kind == "verify":  # sense_problem: 書かずに保留
            probs += ck.text(item, "note")
            if probs:
                return "rejected", probs, None, None
            return "held", [], None, item["note"]
    if probs:
        return "rejected", probs, None, None
    probs = ck.word_problems(word, new)
    if probs:
        return "rejected", probs, None, None
    return "accepted", [], new, note


# ---------------------------------------------------------------- 4・5. 書く・書いたあとの検査

def _replace_bytes(path: Path, data: bytes) -> None:
    tmp = path.with_name(f".{path.name}.apply-tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def history_problems(slug: str, old: dict, new: dict) -> list[str]:
    """D01〜D03 と同じ規則をメモリの中で（浅い clone でも動くように --base は使わない）。"""
    out = []
    old_all = {s["id"] for s in old["senses"]} | {r["id"] for r in old["retired"]}
    new_all = {s["id"] for s in new["senses"]} | {r["id"] for r in new["retired"]}
    if lost := sorted(old_all - new_all):
        out.append(f"{slug}: D01: id {lost} が senses にも retired にも無い")
    if unretired := sorted({r["id"] for r in old["retired"]} - {r["id"] for r in new["retired"]}):
        out.append(f"{slug}: D02: retired の id {unretired} が retired に無い")
    if new["next_id"] < old["next_id"]:
        out.append(f"{slug}: D03: next_id が {old['next_id']} から {new['next_id']} に減った")
    return out


def w01_notes(before: dict[str, dict], after: dict[str, dict]) -> list[str]:
    old = tl.conflict_groups(before)
    out = []
    for (lang, w), by_gender in sorted(tl.conflict_groups(after).items()):
        if (lang, w) in old:
            continue
        parts = "、".join(f"{g}（{'・'.join(sorted(refs))}）" for g, refs in sorted(by_gender.items()))
        out.append(f"W01 が増えた: {lang} の訳語 {w!r} に違う性: {parts}（同形異性語なら正しい）")
    return out


# ---------------------------------------------------------------- 本体

def run(root: Path, out_path: Path, dry_run: bool, allow_dirty: bool) -> int:
    result = read_result(out_path)
    task = load_task(root, result, out_path)
    check_keys(task, result, out_path)
    kind = task["kind"]
    task_id = task["task_id"]

    if not allow_dirty:
        dirty = dirty_words(root)
        if dirty:
            raise Stop(2, [f"{vw.WORDS_REL}/ にコミットしていない変更がある（1つのタスクを1つのコミットにするため。外すなら --allow-dirty）:"] + dirty[:20])
    check_valid(root)

    words = tl.load_words(root)
    before_all = copy.deepcopy(words)
    ck = Checker(kind)
    by_key = {item["key"]: item for item in result["items"]}
    accepted, skipped, held, rejected = [], [], [], []
    changed: set[str] = set()
    for key in task["keys"]:
        slug = tl.parse_key(key)["slug"]
        if slug not in words:
            rejected.append((key, "R06", "語ファイルが無くなった"))
            continue
        outcome, probs, new, note = apply_item(ck, task, words[slug], by_key[key])
        if outcome == "accepted":
            words[slug] = new
            changed.add(slug)
            accepted.append(key)
        elif outcome == "skipped":
            skipped.append({"key": key, "skip": note})
        elif outcome == "held":
            held.append({"key": key, "task_id": task_id, "note": note, "at": tl.now_utc().isoformat().replace("+00:00", "Z")})
        else:
            rejected += [(key, code, msg) for code, msg in probs]

    notes = w01_notes(before_all, words)
    hist = [line for slug in sorted(changed) for line in history_problems(slug, before_all[slug], words[slug])]
    if hist:  # apply.py の誤りでしか起きない（id を消す・next_id を減らす書き方をしない）
        raise Stop(1, ["書く前の検査で止めた（何も書いていない）:"] + hist)

    rejected_keys = sorted({k for k, _, _ in rejected})
    lines = [f"{k}: {c}: {m}" for k, c, m in rejected]
    for line in lines:
        print(line)
    for s in skipped:
        print(f"{s['key']}: skip: {s['skip']}")
    for h in held:
        print(f"{h['key']}: 保留: {h['note']}")
    for n in notes:
        print(f"注記: {n}")

    report = {
        "task_id": task_id,
        "kind": kind,
        "langs": task["langs"],
        "dry_run": dry_run,
        "accepted": accepted,
        "rejected": [{"key": k, "code": c, "message": m} for k, c, m in rejected],
        "skipped": skipped,
        "held": [{"key": h["key"], "note": h["note"]} for h in held],
        "notes": notes,
        "changed_files": [tl.word_path(Path("."), s).as_posix() for s in sorted(changed)],
    }
    n_words = len({tl.parse_key(k)["slug"] for k in accepted})
    lang_label = ",".join(task["langs"]) or "en"
    commit = f"chore(data): {kind}（{lang_label}）を{n_words}語に書く（{task_id}）（#10）"

    if not dry_run:
        originals: dict[Path, bytes] = {}
        try:
            for slug in sorted(changed):
                path = tl.word_path(root, slug)
                originals[path] = path.read_bytes()
                _replace_bytes(path, wl.canonicalize(words[slug]).encode("utf-8"))
            problems, _, _ = vw.run(None, root)
            errors = [p for p in problems if p.code[0] in "ED"]
        except vw.CannotRun as e:
            for path, raw in originals.items():
                _replace_bytes(path, raw)
            report["outcome"] = "rolled_back"
            report["errors"] = [f"validate.py が動かない: {e}"]
            tl.write_json_atomic(tl.task_file(root, task_id, "report"), report)
            raise Stop(2, [f"書いたあとの validate.py が動かなかったので、書いた語ファイルを全部もとに戻した: {e}"]) from None
        except BaseException:
            for path, raw in originals.items():
                _replace_bytes(path, raw)
            raise
        if errors:
            for path, raw in originals.items():
                _replace_bytes(path, raw)
            report["outcome"] = "rolled_back"
            report["errors"] = [p.line() for p in errors]
            tl.write_json_atomic(tl.task_file(root, task_id, "report"), report)
            raise Stop(1, ["書いたあとの validate.py にエラーがあったので、書いた語ファイルを全部もとに戻した:"] + [p.line() for p in errors[:20]])
        tl.append_holds(root, held)
        task["state"] = "applied"
        task["applied"] = tl.now_utc().isoformat().replace("+00:00", "Z")
        report["outcome"] = "applied"
        report["commit_message"] = commit
        tl.write_json_atomic(tl.task_file(root, task_id, "task"), task)
        tl.write_json_atomic(tl.task_file(root, task_id, "report"), report)

    print()
    print(f"タスク {task_id}（{kind} {lang_label}）" + (": 試しに検査しただけ（--dry-run。何も書いていない）" if dry_run else ""))
    print(f"受け付けた: {len(accepted)} 個（語ファイル {len(changed)} 件）")
    print(f"却下した: {len(rejected_keys)} 個" + (f"（{', '.join(f'{c} {n}' for c, n in sorted(Counter(c for _, c, _ in rejected).items()))}）" if rejected else ""))
    print(f"skip: {len(skipped)} 個、保留: {len(held)} 個、注記: {len(notes)} 個")
    if not dry_run:
        print(f"報告: {tl.TASKS_DIR}/{task_id}.report.json")
        if changed:
            print(f"コミットの文の案: {commit}")
    else:
        print("書いたあとの validate.py の検査は --dry-run では動かさない")
    return 1 if rejected else 0


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except AttributeError:
        pass
    ap = argparse.ArgumentParser(description="#10 のタスクの結果を検査して語ファイルに書く（docs/data-model.md 11章）")
    ap.add_argument("out", type=Path, help=".tasks/{task_id}.out.json")
    ap.add_argument("--dry-run", action="store_true", help="検査だけをして、何も書かず状態も変えない")
    ap.add_argument("--allow-dirty", action="store_true", help="data/words/ にコミットしていない変更があっても書く")
    ap.add_argument("--root", type=Path, default=wl.ROOT, help="リポジトリの根（既定はこのスクリプトのリポジトリ）")
    args = ap.parse_args(argv)
    root = args.root.resolve()
    try:
        if args.dry_run:
            return run(root, args.out, True, args.allow_dirty)
        tl.tasks_dir(root).mkdir(exist_ok=True)
        with Lock(root):
            return run(root, args.out, False, args.allow_dirty)
    except Stop as e:
        for line in e.lines:
            print(line)
        return e.code
    except tl.TaskError as e:
        print(f"できない: {e}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
