"""テストの共通の部品。一時ディレクトリにリポジトリの形（data/words/）を作って検査する。"""

import copy
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import validate as vw  # noqa: E402
import wordlib as wl  # noqa: E402

EXAMPLES = wl.ROOT / "data" / "schema" / "examples"
GIT_ENV = {
    **os.environ,
    "GIT_CONFIG_NOSYSTEM": "1",
    "GIT_CONFIG_GLOBAL": os.devnull,
    "GIT_AUTHOR_NAME": "test",
    "GIT_AUTHOR_EMAIL": "test@example.invalid",
    "GIT_COMMITTER_NAME": "test",
    "GIT_COMMITTER_EMAIL": "test@example.invalid",
}


def example(name: str) -> dict:
    return json.loads((EXAMPLES / f"{name}.json").read_text(encoding="utf-8"))


def bank() -> dict:
    return copy.deepcopy(example("bank"))


def word(en: str, gloss: str = "A thing used in tests", tr: dict | None = None, **sense) -> dict:
    """意味1つの語。tr の既定は fr だけ。"""
    s = {"id": 1, **sense, "gloss_en": gloss, "tr": tr if tr is not None else {"fr": {"word": "chose", "gender": "f", "status": "filled"}}}
    s = wl._ordered(s, wl.SENSE_KEYS)
    return {"en": en, "rep": 1, "next_id": 2, "senses": [s], "draft_senses": [], "retired": []}


def sense(i: int, gloss: str = "A thing used in tests", **extra) -> dict:
    return wl._ordered({"id": i, "gloss_en": gloss, "tr": {}, **extra}, wl.SENSE_KEYS)


def tr(word_: str, gender: str | None = "f", status: str = "legacy", **extra) -> dict:
    """訳1つ（既定は legacy）。gender=None なら性を書かない（de・ru の plural_only 用）。"""
    out = {"word": word_, "status": status, **extra}
    if gender is not None:
        out["gender"] = gender
    return wl._ordered(out, wl.TR_KEYS)


def run_cli(root: Path, script: str, *args: str) -> subprocess.CompletedProcess:
    """scripts/{script} を --root root で別のプロセスとして動かす（終了コードと出力を確かめる）。"""
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    return subprocess.run(
        [sys.executable, str(SCRIPTS / script), "--root", str(root), *args],
        capture_output=True, text=True, encoding="utf-8", env=env,
    )


class RepoCase(unittest.TestCase):
    """self.root がリポジトリの根、self.words が data/words/。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.words = self.root / "data" / "words"

    def tearDown(self):
        self._tmp.cleanup()

    def put(self, w: dict | None = None, rel: str | None = None, raw: bytes | None = None) -> Path:
        """語を正規形で data/words/{slug[0]}/{slug}.json に書く（rel でリポジトリの根からの場所、raw で中身を指定）。"""
        if rel is None:
            slug = wl.slug_of(w["en"])
            rel = f"data/words/{slug[0]}/{slug}.json"
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw if raw is not None else wl.canonicalize(w).encode("utf-8"))
        return path

    def problems(self, paths=None, base=None) -> list:
        return vw.run(paths, self.root, base)[0]

    def codes(self, paths=None, base=None) -> set[str]:
        return {p.code for p in self.problems(paths, base)}

    def check(self, w: dict) -> set[str]:
        """語を1つだけ書いて検査し、出た規則の番号の集合を返す。"""
        self.put(w)
        return self.codes()

    def cli(self, script: str, *args: str) -> subprocess.CompletedProcess:
        return run_cli(self.root, script, *args)

    def git(self, *args: str, cwd: Path | None = None) -> str:
        r = subprocess.run(
            ["git", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", *args],
            cwd=cwd or self.root, capture_output=True, text=True, env=GIT_ENV,
        )
        if r.returncode != 0:
            raise AssertionError(f"git {' '.join(args)}: {r.stderr}")
        return r.stdout

    def commit_data(self, msg: str = "c") -> None:
        """一時リポジトリの変更（消したファイルを含む）を全部コミットする。

        パス（pathspec）を渡さない。git の版によっては、追跡しているファイルが全部消えたときなどに
        何にも当たらないパスをエラーにする（git 2.56 は `git add --update -- .` を
        "pathspec '.' did not match any file(s) known to git" で止める）。
        """
        self.git("add", "--all")
        self.git("commit", "--quiet", "--allow-empty", "-m", msg)


class TaskCase(RepoCase):
    """#10 のタスク（tasks.py make → out.json → apply.py）を一時のリポジトリで動かす部品。"""

    def init_repo(self) -> None:
        """一時のリポジトリを git 管理にして、いまの語ファイルをコミットする（apply.py は未コミットの変更で止まる）。"""
        self.git("init", "--quiet")
        (self.root / ".gitignore").write_text("/.tasks/\n", encoding="utf-8")
        self.commit_data("init")

    def make(self, kind: str, lang: str | None = None, *args: str) -> str:
        """tasks.py make を動かしてタスクの id を返す。"""
        extra = ["--lang", lang] if lang else []
        r = self.cli("tasks.py", "make", "--kind", kind, *extra, *args)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        m = re.search(r"タスク (\S+) を作った", r.stdout)
        self.assertIsNotNone(m, r.stdout)
        return m.group(1)

    def tpath(self, task_id: str, suffix: str) -> Path:
        return self.root / ".tasks" / f"{task_id}.{suffix}.json"

    def task_in(self, task_id: str) -> dict:
        return json.loads(self.tpath(task_id, "in").read_text(encoding="utf-8"))

    def task_meta(self, task_id: str) -> dict:
        return json.loads(self.tpath(task_id, "task").read_text(encoding="utf-8"))

    def report(self, task_id: str) -> dict:
        return json.loads(self.tpath(task_id, "report").read_text(encoding="utf-8"))

    def write_out(self, task_id: str, items: list, **top) -> Path:
        path = self.tpath(task_id, "out")
        path.write_text(json.dumps({"task_id": task_id, "items": items, **top}, ensure_ascii=False), encoding="utf-8")
        return path

    def apply(self, out: Path, *args: str) -> subprocess.CompletedProcess:
        return self.cli("apply.py", *args, str(out))

    def word_bytes(self, slug: str) -> bytes:
        return (self.words / slug[0] / f"{slug}.json").read_bytes()

    def snapshot_words(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.words.glob("*/*.json"))}
