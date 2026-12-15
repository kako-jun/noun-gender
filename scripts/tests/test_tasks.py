"""scripts/tasks.py のテスト（make・list・drop。docs/data-model.md 11章）。"""

import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator
from support import TaskCase, bank, run_cli, sense, tr, word, wl

import tasklib as tl

ID_RE = re.compile(r"^\d{8}-\d{6}-[a-z_]+-(?:[a-z]{2}|gl8)-[0-9a-f]{4}$")


def legacy_word(en: str, fr: str = "mot") -> dict:
    return word(en, tr={"fr": tr(fr, "f")})


class TasksCase(TaskCase):
    def setUp(self):
        super().setUp()
        for en in ("cloud", "river", "stone"):
            self.put(legacy_word(en))
        self.put(bank())
        self.init_repo()

    def keys(self, task_id: str) -> list[str]:
        return self.task_meta(task_id)["keys"]


class MakeTest(TasksCase):
    def test_id_shape_and_files(self):
        tid = self.make("verify", "fr")
        self.assertRegex(tid, ID_RE)
        self.assertTrue(tid.split("-")[2] == "verify" and tid.split("-")[3] == "fr")
        self.assertTrue(self.tpath(tid, "task").is_file())
        self.assertTrue(self.tpath(tid, "in").is_file())
        self.assertFalse(self.tpath(tid, "out").exists())  # out.json はエージェントが書く
        meta = self.task_meta(tid)
        self.assertEqual((meta["task_id"], meta["kind"], meta["langs"], meta["state"]), (tid, "verify", ["fr"], "open"))
        self.assertEqual(meta["head"], self.git("rev-parse", "HEAD").strip())
        self.assertEqual(sorted(meta["snapshots"]), sorted(meta["keys"]))
        self.assertEqual(meta["keys"], ["bank#1:fr", "cloud#1:fr", "river#1:fr", "stone#1:fr"])

    def test_senses_and_example_en_ids_use_en(self):
        self.assertEqual(self.make("senses").split("-")[3], "en")
        self.assertEqual(self.make("example_en").split("-")[3], "en")

    def test_limit_counts_words(self):
        tid = self.make("verify", "fr", "--limit", "2")
        self.assertEqual(self.keys(tid), ["bank#1:fr", "cloud#1:fr"])  # slug の順

    def test_limit_counts_words_not_keys(self):
        w = legacy_word("zebra")
        w["senses"].append(sense(2, tr={"fr": tr("rayé", "m")}))
        w["next_id"] = 3
        self.put(w)
        self.commit_data()
        tid = self.make("verify", "fr", "--slug", "zebra", "--limit", "1")
        self.assertEqual(self.keys(tid), ["zebra#1:fr", "zebra#2:fr"])
        items = self.task_in(tid)["items"]
        self.assertEqual([i["sense"] for i in items], ["zebra#1", "zebra#2"])

    def test_slug_names_words(self):
        tid = self.make("verify", "fr", "--slug", "stone,cloud")
        self.assertEqual(self.keys(tid), ["cloud#1:fr", "stone#1:fr"])

    def test_unknown_slug_fails(self):
        r = self.cli("tasks.py", "make", "--kind", "verify", "--lang", "fr", "--slug", "nope")
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertIn("nope", r.stdout)
        self.assertFalse((self.root / ".tasks").exists())

    def test_bad_arguments_exit_2(self):
        for args in [("--kind", "verify"), ("--kind", "senses", "--lang", "fr"), ("--kind", "verify", "--lang", "ja"),
                     ("--kind", "verify", "--lang", "fr", "--limit", "0")]:
            r = self.cli("tasks.py", "make", *args)
            self.assertEqual(r.returncode, 2, (args, r.stdout, r.stderr))
        self.assertEqual(self.cli("tasks.py", "make", "--kind", "bogus").returncode, 2)  # argparse
        self.assertFalse((self.root / ".tasks").exists())

    def test_twice_does_not_repeat_keys(self):
        first = self.make("verify", "fr", "--limit", "2")
        second = self.make("verify", "fr", "--limit", "2")
        self.assertEqual(self.keys(first), ["bank#1:fr", "cloud#1:fr"])
        self.assertEqual(self.keys(second), ["river#1:fr", "stone#1:fr"])
        self.assertTrue(set(self.keys(first)).isdisjoint(self.keys(second)))

    def test_nothing_to_make_writes_nothing(self):
        self.make("verify", "fr")
        before = sorted(p.name for p in (self.root / ".tasks").iterdir())
        r = self.cli("tasks.py", "make", "--kind", "verify", "--lang", "fr")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("作るものが無い", r.stdout)
        self.assertEqual(sorted(p.name for p in (self.root / ".tasks").iterdir()), before)

    def test_nothing_to_make_does_not_create_tasks_dir(self):
        # 語が全部 filled なら verify の対象が無い
        for en in ("cloud", "river", "stone", "bank"):
            w = self.words / en[0] / f"{en}.json"
            w.write_text(w.read_text(encoding="utf-8").replace("legacy", "filled"), encoding="utf-8")
        r = self.cli("tasks.py", "make", "--kind", "verify", "--lang", "fr")
        self.assertEqual((r.returncode, "作るものが無い" in r.stdout), (0, True))
        self.assertFalse((self.root / ".tasks").exists())

    def test_different_kinds_coexist_on_same_keys(self):
        v = self.make("verify", "fr", "--slug", "cloud")
        g = self.make("gloss", "fr", "--slug", "cloud")
        self.assertEqual(self.keys(v), self.keys(g))

    def test_ids_are_unique(self):
        ids = {self.make("verify", "fr", "--slug", "cloud") if i == 0 else self.make("gloss", "fr", "--slug", "cloud") for i in range(2)}
        self.assertEqual(len(ids), 2)
        self.assertEqual(len(list((self.root / ".tasks").glob("*.task.json"))), 2)

    def test_create_exclusive_refuses_existing(self):
        p = self.root / "x.json"
        self.assertTrue(tl.create_exclusive(p, "a"))
        self.assertFalse(tl.create_exclusive(p, "b"))
        self.assertEqual(p.read_text(), "a")

    def test_words_are_not_changed(self):
        before = self.snapshot_words()
        self.make("verify", "gl8")
        self.make("senses")
        self.assertEqual(self.snapshot_words(), before)
        self.assertEqual(self.git("status", "--porcelain", "--", "data").strip(), "")


class KindContentTest(TasksCase):
    def test_verify_gl8_keys_fr_to_hi(self):
        tid = self.make("verify", "gl8", "--slug", "bank")
        self.assertEqual(tid.split("-")[3], "gl8")
        want = [f"bank#1:{lang}" for lang in ("fr", "de", "es", "it", "pt", "ru", "ar", "hi")]
        self.assertEqual(self.keys(tid), want)
        inp = self.task_in(tid)
        self.assertEqual(inp["langs"], wl.GENDER_LANGS)
        self.assertEqual(len(inp["items"]), 1)  # 意味ごとにまとめる
        item = inp["items"][0]
        self.assertEqual(item["sense"], "bank#1")
        self.assertEqual(list(item["tr"]), wl.GENDER_LANGS)
        self.assertEqual(item["tr"]["fr"], {"key": "bank#1:fr", "word": "banque", "gender": "f"})
        self.assertEqual(item["draft_senses"], ["the land alongside a river"])
        self.assertEqual(item["en"], "bank")
        self.assertIn("example_en", item)

    def test_in_json_has_rules_and_schema(self):
        tid = self.make("verify", "fr", "--slug", "cloud")
        inp = self.task_in(tid)
        self.assertEqual(inp["task_id"], tid)
        self.assertEqual(inp["kind"], "verify")
        self.assertEqual(inp["keys"], ["cloud#1:fr"])
        self.assertTrue(inp["rules"] and all(isinstance(r, str) and r for r in inp["rules"]))
        self.assertTrue(any("sense_problem" in r for r in inp["rules"]))
        schema = inp["result_schema"]
        Draft202012Validator.check_schema(schema)
        v = Draft202012Validator(schema)
        self.assertEqual(list(v.iter_errors({"task_id": tid, "items": [{"key": "cloud#1:fr", "verdict": "ok"}]})), [])
        self.assertTrue(list(v.iter_errors({"task_id": "other", "items": []})))  # この task_id だけを通す
        self.assertTrue(list(v.iter_errors({"task_id": tid, "items": [{"key": "cloud#1:fr", "verdict": "bogus"}]})))
        self.assertEqual(schema, tl.kind_schema("verify", tid))

    def test_rules_for_every_kind(self):
        for kind in tl.KINDS:
            langs = tl.KIND_LANGS[kind][:1]
            rules = tl.rules_text(kind, langs)
            self.assertGreater(len(rules), 4, kind)
            self.assertTrue(all(isinstance(r, str) and r for r in rules))
            Draft202012Validator.check_schema(tl.kind_schema(kind, "20261215-093012-" + kind + "-en-0000"))

    def test_senses_items(self):
        tid = self.make("senses")
        inp = self.task_in(tid)
        self.assertEqual(inp["keys"], ["bank~1"])
        self.assertEqual(inp["langs"], [])
        self.assertEqual(inp["items"], [{"key": "bank~1", "en": "bank",
                                         "senses": [{"id": 1, "gloss_en": "A financial establishment that uses money deposited by customers for investment"}],
                                         "draft": "the land alongside a river"}])
        self.assertEqual(self.task_meta(tid)["snapshots"], {"bank~1": {"draft": "the land alongside a river"}})

    def test_example_en_items(self):
        tid = self.make("example_en")
        self.assertEqual(self.keys(tid), ["cloud#1", "river#1", "stone#1"])  # bank は example_en を持つ
        self.assertEqual(self.task_in(tid)["items"][0], {"key": "cloud#1", "en": "cloud", "gloss_en": "A thing used in tests"})

    def test_word_gender_and_label_targets(self):
        tid = self.make("word_gender", "de", "--slug", "cloud")
        self.assertEqual(self.keys(tid), ["cloud#1:de"])
        self.assertEqual(self.task_in(tid)["items"][0]["tr"]["de"], {"key": "cloud#1:de"})
        self.assertEqual(self.keys(self.make("label", "ja", "--slug", "cloud")), ["cloud#1:ja"])
        # fr は訳があるので word_gender の対象でない
        r = self.cli("tasks.py", "make", "--kind", "word_gender", "--lang", "fr", "--slug", "cloud")
        self.assertIn("作るものが無い", r.stdout)

    def test_gloss_and_example_targets(self):
        self.assertEqual(self.keys(self.make("gloss", "fr", "--slug", "cloud")), ["cloud#1:fr"])
        # example は legacy の訳には作らない（example_en があっても）
        r = self.cli("tasks.py", "make", "--kind", "example", "--lang", "fr", "--slug", "bank")
        self.assertIn("作るものが無い", r.stdout)


class ListDropTest(TasksCase):
    def test_list_shows_open_only(self):
        r = self.cli("tasks.py", "list")
        self.assertEqual(r.returncode, 0)
        self.assertIn("開いているタスクは無い", r.stdout)
        a = self.make("verify", "fr", "--limit", "1")
        b = self.make("senses")
        self.cli("tasks.py", "drop", b)
        out = self.cli("tasks.py", "list").stdout
        self.assertIn(a, out)
        self.assertNotIn(b, out)

    def test_list_shows_holds(self):
        tl.append_holds(self.root, [{"key": "turkey#1:fr", "task_id": "t", "note": "意味が混ざっている"}])
        out = self.cli("tasks.py", "list").stdout
        self.assertIn("turkey#1:fr", out)
        self.assertIn("意味が混ざっている", out)

    def test_drop_frees_keys(self):
        a = self.make("verify", "fr", "--limit", "2")
        r = self.cli("tasks.py", "drop", a)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.task_meta(a)["state"], "dropped")
        b = self.make("verify", "fr", "--limit", "2")
        self.assertEqual(self.keys(b), self.keys(a))

    def test_drop_errors(self):
        a = self.make("verify", "fr")
        self.assertEqual(self.cli("tasks.py", "drop", a).returncode, 0)
        self.assertEqual(self.cli("tasks.py", "drop", a).returncode, 2)  # もう dropped
        self.assertEqual(self.cli("tasks.py", "drop", "20261215-093012-verify-fr-0000").returncode, 2)  # 無い
        self.assertEqual(self.cli("tasks.py", "drop", "../x").returncode, 2)  # id の形でない

    def test_holds_are_not_selected(self):
        tl.append_holds(self.root, [{"key": "cloud#1:fr", "task_id": "t", "note": "n"}])
        tid = self.make("verify", "fr")
        self.assertNotIn("cloud#1:fr", self.keys(tid))


class RealDataTest(unittest.TestCase):
    """本物の data/words/（書かない）。組 A の先頭50語で各種類の make を一時の .tasks/ に作る。"""

    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls._tmp.name)
        (cls.root / "data").mkdir()
        (cls.root / "data" / "words").symlink_to(wl.ROOT / "data" / "words", target_is_directory=True)
        real = wl.ROOT / ".tasks"  # 本物の .tasks/ は作業中のことがある（git 無視）ので、テスト前の中身を控える
        cls._real_before = sorted(p.name for p in real.iterdir()) if real.is_dir() else None

    @classmethod
    def tearDownClass(cls):
        cls._tmp.cleanup()

    def make(self, kind: str, lang: str | None = None) -> dict:
        shutil.rmtree(self.root / ".tasks", ignore_errors=True)  # 毎回まっさらにする（開いているタスクのキーは選ばれないため）
        args = ["make", "--kind", kind] + (["--lang", lang] if lang else [])
        r = run_cli(self.root, "tasks.py", *args)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tid = re.search(r"タスク (\S+) を作った", r.stdout).group(1)
        return json.loads((self.root / ".tasks" / f"{tid}.in.json").read_text(encoding="utf-8"))

    @staticmethod
    def size(inp: dict) -> int:
        return len(json.dumps(inp["items"], ensure_ascii=False, separators=(",", ":")).encode())

    def test_group_a_first_fifty_words(self):
        words = tl.load_words(wl.ROOT)
        order = tl.ordered_slugs(words)
        self.assertGreaterEqual(len(order), 50)
        grp = tl.groups(words)
        # 先頭50語は組 A → B → C の順で、同じ組の中は slug 順（データが変わっても成り立つ不変条件）
        head = order[:50]
        self.assertEqual(head, sorted(head, key=lambda s: (grp[s], s)))
        self.assertEqual(grp[head[0]], min(grp.values()))

        v = self.make("verify", "fr")
        # 開いているタスクに入った語は選ばれないので、先頭50語そのものとは限らない。選ばれた語は組→slug の順に並ぶ
        picked = list(dict.fromkeys(i["sense"].split("#")[0] for i in v["items"]))
        self.assertEqual(picked, sorted(picked, key=lambda s: (grp[s], s)))
        self.assertEqual(grp[picked[0]], min(grp.values()))
        self.assertEqual(len(v["keys"]), len(v["items"]))
        self.assertTrue(all(set(i["tr"]) == {"fr"} for i in v["items"]))

        g = self.make("verify", "gl8")
        self.assertEqual(len({i["sense"].split("#")[0] for i in g["items"]}), 50)
        self.assertTrue(all(0 < len(i["tr"]) <= 8 for i in g["items"]))
        self.assertTrue(all(len(k.split(":")) == 2 for k in g["keys"]))
        self.assertEqual(len(g["keys"]), sum(len(i["tr"]) for i in g["items"]))
        self.assertGreater(self.size(g), self.size(v))

        s = self.make("senses")
        self.assertEqual(len({i["en"] for i in s["items"]}), 50)
        self.assertTrue(all(i["key"].count("~") == 1 for i in s["items"]))

        label = self.make("label", "ja")
        self.assertGreaterEqual(len(label["items"]), 50)  # 50語分（意味が複数ある語は増える）

        e = self.make("example_en")
        self.assertGreaterEqual(len(e["items"]), 50)
        self.assertLess(self.size(e), self.size(v))

        for inp in (v, g, s, label, e):
            self.assertEqual(len(inp["keys"]), len(set(inp["keys"])))
            self.assertLess(self.size(inp), 60_000, inp["kind"])
            self.assertGreater(self.size(inp), 1_000, inp["kind"])
            Draft202012Validator.check_schema(inp["result_schema"])

    def test_sizes_are_in_sane_bands(self):
        """入力の大きさの不変条件（実データの大きさの固定でなく、データが変わっても成り立つ帯）。測定値の記録は docs/data-model.md 11章。"""
        inputs = {
            "verify fr": self.make("verify", "fr"),
            "verify gl8": self.make("verify", "gl8"),
            "senses": self.make("senses"),
            "label ja": self.make("label", "ja"),
            "example_en": self.make("example_en"),
        }
        for name, inp in inputs.items():
            size = self.size(inp)
            self.assertGreater(size, 1_000, name)
            self.assertLess(size, 60_000, name)
            per_key = size / len(inp["keys"])
            self.assertGreater(per_key, 30, (name, per_key))  # 実測は約 90〜400 バイト/キー
            self.assertLess(per_key, 1_000, (name, per_key))
        self.assertGreater(self.size(inputs["verify gl8"]), self.size(inputs["verify fr"]))

    def test_real_words_untouched(self):
        real = wl.ROOT / ".tasks"
        after = sorted(p.name for p in real.iterdir()) if real.is_dir() else None
        self.assertEqual(after, self._real_before)


if __name__ == "__main__":
    unittest.main()
