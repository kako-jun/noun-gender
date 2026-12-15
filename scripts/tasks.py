#!/usr/bin/env python3
"""#10 のタスクを作る・一覧にする・取り消す（docs/data-model.md 11章）。

実行:
    uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind verify --lang fr --limit 50
    uv run --with jsonschema==4.26.0 python3 scripts/tasks.py make --kind senses --slug bank,ash
    uv run --with jsonschema==4.26.0 python3 scripts/tasks.py list
    uv run --with jsonschema==4.26.0 python3 scripts/tasks.py drop 20261215-093012-verify-fr-3fa9

make は「埋める語と欄」を選び、.tasks/ に3つのファイルを作る（git に入れない）:
    {id}.task.json  状態（open・applied・dropped）とキーごとの作ったときの欄の値（tasks.py と apply.py だけが読む）
    {id}.in.json    エージェントが読むもの（決まりの文・結果の schema・keys・items）
    （エージェントが {id}.out.json を書き、scripts/apply.py が検査して語ファイルに書く）

語は組 A → B → C、組の中は slug の順に選ぶ。--limit は語の数（既定 50）。同じ種類の開いているタスクに入っている
キーと、保留（.tasks/holds.jsonl）のキーは選ばない。作るものが無ければ何も書かずに終了コード 0。
ネットワークは使わない。

終了コード:
    0 = できた（作るものが無かったときも）
    2 = できなかった（引数の誤り・語ファイルを読めない・タスクが無いなど）
"""

import argparse
import sys
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

import tasklib as tl  # noqa: E402
import wordlib as wl  # noqa: E402


def make(root: Path, kind: str, lang: str | None, limit: int, slugs: list[str] | None) -> int:
    langs = tl.task_langs(kind, lang)
    if limit < 1:
        raise tl.TaskError("--limit は1以上")
    words = tl.load_words(root)
    order = tl.ordered_slugs(words)
    if slugs is not None:
        unknown = [s for s in slugs if s not in words]
        if unknown:
            raise tl.TaskError(f"語が無い: {', '.join(unknown)}")
        want = set(slugs)
        order = [s for s in order if s in want]
    busy_keys, busy_drafts = tl.busy(root, kind)

    chosen: list[tuple[str, list[tuple[str, str | None]]]] = []
    for slug in order:
        word = words[slug]
        keys = [
            (key, draft)
            for key, draft in tl.targets(kind, word, langs)
            if key not in busy_keys and (draft is None or (slug, draft) not in busy_drafts)
        ]
        if keys:
            chosen.append((slug, keys))
            if len(chosen) >= limit:
                break
    if not chosen:
        print(f"作るものが無い（{kind}" + (f" {lang}" if lang else "") + "）。何も書かなかった。")
        return 0

    when = tl.now_utc()
    keys = [key for _, ks in chosen for key, _ in ks]
    snapshots = {
        key: tl.snapshot(kind, words[slug], key, draft) for slug, ks in chosen for key, draft in ks
    }
    items = [item for slug, ks in chosen for item in tl.items_for(kind, words[slug], ks)]
    d = tl.tasks_dir(root)
    d.mkdir(exist_ok=True)
    for _ in range(20):  # 同じ秒・同じ乱数の id はファイルを排他で作って避ける
        task_id = tl.new_task_id(kind, lang, when)
        task = {
            "task_id": task_id,
            "kind": kind,
            "langs": langs,
            "created": when.isoformat().replace("+00:00", "Z"),
            "head": tl.git_head(root),
            "state": "open",
            "keys": keys,
            "snapshots": snapshots,
        }
        if tl.create_exclusive(tl.task_file(root, task_id, "task"), tl.dump_json(task)):
            break
    else:
        raise tl.TaskError("タスクの id を作れない（同じ id が続いた）")
    task_in = {
        "task_id": task_id,
        "kind": kind,
        "langs": langs,
        "rules": tl.rules_text(kind, langs),
        "result_schema": tl.kind_schema(kind, task_id),
        "keys": keys,
        "items": items,
    }
    tl.write_json_atomic(tl.task_file(root, task_id, "in"), task_in)
    rel = tl.TASKS_DIR
    print(f"タスク {task_id} を作った: 語 {len(chosen)} 個、キー {len(keys)} 個")
    print(f"  エージェントが読む: {rel}/{task_id}.in.json")
    print(f"  エージェントが書く: {rel}/{task_id}.out.json")
    print(f"  書き込み: uv run --with jsonschema==4.26.0 python3 scripts/apply.py {rel}/{task_id}.out.json")
    return 0


def list_tasks(root: Path) -> int:
    tasks = [t for t in tl.all_tasks(root) if t.get("state") == "open"]
    holds = tl.read_holds(root)
    if not tasks:
        print("開いているタスクは無い。")
    for t in tasks:
        langs = ",".join(t["langs"]) or "-"
        print(f"{t['task_id']}  {t['kind']}  {langs}  キー {len(t['keys'])} 個  {t['created']}")
    print(f"保留（{tl.TASKS_DIR}/{tl.HOLDS_FILE}）: {len(holds)} 個")
    for h in holds:
        print(f"  {h['key']}: {h.get('note', '')}（{h.get('task_id', '')}）")
    return 0


def drop(root: Path, task_id: str) -> int:
    if not tl.TASK_ID_RE.match(task_id):
        raise tl.TaskError(f"タスクの id の形でない: {task_id!r}")
    path = tl.task_file(root, task_id, "task")
    if not path.is_file():
        raise tl.TaskError(f"タスク {task_id} は無い")
    task = tl.read_json(path)
    if task.get("state") != "open":
        raise tl.TaskError(f"タスク {task_id} はもう {task.get('state')}")
    task["state"] = "dropped"
    task["dropped"] = tl.now_utc().isoformat().replace("+00:00", "Z")
    tl.write_json_atomic(path, task)
    print(f"タスク {task_id} を取り消した（キー {len(task['keys'])} 個が次の make でまた選ばれる）")
    return 0


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except AttributeError:
        pass
    ap = argparse.ArgumentParser(description="#10 のタスクを作る・一覧にする・取り消す（docs/data-model.md 11章）")
    ap.add_argument("--root", type=Path, default=wl.ROOT, help="リポジトリの根（既定はこのスクリプトのリポジトリ）")
    sub = ap.add_subparsers(dest="cmd", required=True)
    mk = sub.add_parser("make", help="タスクを作る")
    mk.add_argument("--kind", required=True, choices=tl.KINDS)
    mk.add_argument("--lang", help="訳の種類の言語（verify は gl8 で性のある8言語まとめて）。senses・example_en では書かない")
    mk.add_argument("--limit", type=int, default=50, help="語の数（既定 50）")
    mk.add_argument("--slug", help="語を名指しする（a,b,c）")
    sub.add_parser("list", help="開いているタスクと保留")
    dr = sub.add_parser("drop", help="タスクを取り消してキーを空ける")
    dr.add_argument("task_id")
    args = ap.parse_args(argv)

    try:
        if args.cmd == "make":
            slugs = [s.strip() for s in args.slug.split(",") if s.strip()] if args.slug is not None else None
            return make(args.root, args.kind, args.lang, args.limit, slugs)
        if args.cmd == "list":
            return list_tasks(args.root)
        return drop(args.root, args.task_id)
    except tl.TaskError as e:
        print(f"できない: {e}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
