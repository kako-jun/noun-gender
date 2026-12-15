"""scripts/apply.py のテスト（結果の検査と語ファイルへの書き込み。docs/data-model.md 11章）。"""

import contextlib
import copy
import io
import json
import unicodedata
import unittest
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator
from support import TaskCase, bank, run_cli, tr, word, wl

import apply as ap
import tasklib as tl
import validate as vw

EXAMPLES = wl.ROOT / "data" / "schema" / "tasks" / "examples"
SCHEMA = wl.ROOT / "data" / "schema" / "tasks" / "result.schema.json"


def mk(en: str, trs: dict | None = None, drafts: list[str] | None = None, **sense_extra) -> dict:
    """意味1つの語（訳の既定は無し）。"""
    w = word(en, tr=trs if trs is not None else {}, **sense_extra)
    w["draft_senses"] = list(drafts or [])
    return w


def canon(w: dict) -> bytes:
    return wl.canonicalize(w).encode("utf-8")


class ApplyCase(TaskCase):
    def start(self, *words: dict) -> None:
        for w in words:
            self.put(w)
        self.init_repo()

    def commit_now(self) -> None:
        self.commit_data("edit")

    def edit(self, slug: str, fn) -> None:
        """語ファイルを fn(dict) で書き換えて正規形で書き、コミットする。"""
        path = self.words / slug[0] / f"{slug}.json"
        w = wl.parse(path.read_bytes())
        fn(w)
        path.write_bytes(canon(w))
        self.commit_now()

    def expect(self, slug: str, w: dict) -> None:
        self.assertEqual(self.word_bytes(slug), canon(w), slug)

    def run_ok(self, out: Path, *args: str) -> str:
        r = self.apply(out, *args)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r.stdout

    def holds(self) -> list[dict]:
        return tl.read_holds(self.root)

    def clean_validate(self) -> None:
        for script, args in (("validate.py", ()), ("fmt.py", ("--check",))):
            r = self.cli(script, *args)
            self.assertEqual(r.returncode, 0, (script, r.stdout, r.stderr))


# ---------------------------------------------------------------- 種類ごとの書き込み

class SensesTest(ApplyCase):
    def test_promote_twice_and_discard(self):
        w = mk("ridge", drafts=["a raised strip of land", "the act of climbing", "to climb"])
        self.start(w)
        tid = self.make("senses")
        self.assertEqual(self.task_meta(tid)["keys"], ["ridge~1", "ridge~2", "ridge~3"])
        out = self.write_out(tid, [
            {"key": "ridge~1", "action": "promote", "gloss_en": "A long narrow raised strip of land"},
            {"key": "ridge~2", "action": "promote"},  # gloss_en を省く＝先頭を大文字に
            {"key": "ridge~3", "action": "discard"},
        ])
        stdout = self.run_ok(out)
        exp = copy.deepcopy(w)
        exp["senses"] += [
            {"id": 2, "gloss_en": "A long narrow raised strip of land", "tr": {}},
            {"id": 3, "gloss_en": "The act of climbing", "tr": {}},
        ]
        exp["next_id"] = 4
        exp["draft_senses"] = []
        self.expect("ridge", exp)
        self.assertIn("受け付けた: 3 個", stdout)
        self.assertEqual(self.task_meta(tid)["state"], "applied")
        self.assertEqual(self.report(tid)["outcome"], "applied")
        self.clean_validate()

    def test_discard_only_and_rep_unchanged(self):
        w = mk("ridge", drafts=["to climb"])
        self.start(w)
        tid = self.make("senses")
        self.run_ok(self.write_out(tid, [{"key": "ridge~1", "action": "discard"}]))
        exp = copy.deepcopy(w)
        exp["draft_senses"] = []
        self.expect("ridge", exp)

    def test_existing_senses_keep_their_tr(self):
        w = mk("ridge", {"fr": tr("crête", "f")}, drafts=["a raised strip of land"])
        self.start(w)
        tid = self.make("senses")
        self.run_ok(self.write_out(tid, [{"key": "ridge~1", "action": "promote"}]))
        got = wl.parse(self.word_bytes("ridge"))
        self.assertEqual(got["senses"][0]["tr"]["fr"]["status"], "legacy")  # legacy の訳は意味1に残す
        self.assertEqual(got["senses"][1]["tr"], {})
        self.assertEqual(got["rep"], 1)


class WordGenderTest(ApplyCase):
    def test_de_ru_plural_only_and_filled(self):
        w = mk("cloud")
        self.start(w)
        tid = self.make("word_gender", "de")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:de", "word": "Wolke", "gender": "f"}]))
        self.commit_now()  # 1つのタスクを1つのコミットにする
        tid = self.make("word_gender", "ru")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:ru", "word": "облака", "plural_only": True}]))
        self.commit_now()
        tid = self.make("word_gender", "es")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:es", "word": "nube", "gender": "f"}]))
        exp = copy.deepcopy(w)
        exp["senses"][0]["tr"] = {
            "de": {"word": "Wolke", "gender": "f", "status": "filled"},
            "es": {"word": "nube", "gender": "f", "status": "filled"},
            "ru": {"word": "облака", "plural_only": True, "status": "filled"},
        }
        self.expect("cloud", exp)
        self.clean_validate()

    def test_nfc_normalized(self):
        w = mk("cloud")
        self.start(w)
        tid = self.make("word_gender", "fr")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:fr", "word": unicodedata.normalize("NFD", "nuée"), "gender": "f"}]))
        self.assertEqual(wl.parse(self.word_bytes("cloud"))["senses"][0]["tr"]["fr"]["word"], "nuée")

    def test_new_w01_is_a_note_not_a_rejection(self):
        self.start(mk("cloud"), mk("fog", {"fr": tr("brume", "m", status="filled")}))
        tid = self.make("word_gender", "fr", "--slug", "cloud")
        stdout = self.run_ok(self.write_out(tid, [{"key": "cloud#1:fr", "word": "brume", "gender": "f"}]))
        self.assertIn("W01 が増えた", stdout)
        self.assertEqual(len(self.report(tid)["notes"]), 1)
        self.assertEqual(wl.parse(self.word_bytes("cloud"))["senses"][0]["tr"]["fr"]["word"], "brume")


class VerifyTest(ApplyCase):
    def test_ok_fix_sense_problem_and_hold(self):
        w = bank()
        self.start(w, mk("turkey", {"fr": tr("dinde", "f")}))
        tid = self.make("verify", "gl8", "--slug", "bank,turkey")
        self.assertEqual(len(self.task_meta(tid)["keys"]), 9)
        items = [{"key": f"bank#1:{lang}", "verdict": "ok"} for lang in ("fr", "de", "es", "pt", "ru", "ar")]
        items += [
            {"key": "bank#1:it", "verdict": "fix", "word": "banco", "gender": "m"},
            {"key": "bank#1:hi", "verdict": "fix", "word": "बैंक", "gender": "f", "plural_only": True},
            {"key": "turkey#1:fr", "verdict": "sense_problem", "note": "意味が混ざっている"},
        ]
        stdout = self.run_ok(self.write_out(tid, items))
        exp = copy.deepcopy(w)
        for lang, t in exp["senses"][0]["tr"].items():
            t["status"] = "filled"
        exp["senses"][0]["tr"]["it"] = {"word": "banco", "gender": "m", "status": "filled"}
        exp["senses"][0]["tr"]["hi"] = {"word": "बैंक", "gender": "f", "plural_only": True, "status": "filled"}
        self.expect("bank", exp)
        self.expect("turkey", mk("turkey", {"fr": tr("dinde", "f")}))  # 保留は書かない
        self.assertEqual([h["key"] for h in self.holds()], ["turkey#1:fr"])
        self.assertEqual(self.holds()[0]["task_id"], tid)
        self.assertIn("保留: 1 個", stdout)
        # 保留のキーは次の make で選ばれない
        r = self.cli("tasks.py", "make", "--kind", "verify", "--lang", "fr", "--slug", "turkey")
        self.assertIn("作るものが無い", r.stdout)

    def test_fix_replaces_plural_only_and_keeps_gloss(self):
        w = mk("people", {"de": tr("Leute", None, plural_only=True, gloss="Menschen")})
        self.start(w)
        tid = self.make("verify", "de")
        self.run_ok(self.write_out(tid, [{"key": "people#1:de", "verdict": "fix", "word": "Volk", "gender": "n"}]))
        exp = copy.deepcopy(w)
        exp["senses"][0]["tr"]["de"] = {"word": "Volk", "gender": "n", "gloss": "Menschen", "status": "filled"}  # plural_only は書かなければ消える
        self.expect("people", exp)

    def test_ok_is_filled_not_reviewed(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}))
        tid = self.make("verify", "fr")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:fr", "verdict": "ok"}]))
        self.assertEqual(wl.parse(self.word_bytes("cloud"))["senses"][0]["tr"]["fr"]["status"], "filled")


class LabelGlossExampleTest(ApplyCase):
    def test_label_ja_zh(self):
        w = mk("cloud")
        self.start(w)
        for lang, label in (("ja", "雲"), ("zh", "云")):
            tid = self.make("label", lang)
            self.run_ok(self.write_out(tid, [{"key": f"cloud#1:{lang}", "word": label}]))
            self.commit_now()
        exp = copy.deepcopy(w)
        exp["senses"][0]["tr"] = {"ja": {"word": "雲", "status": "filled"}, "zh": {"word": "云", "status": "filled"}}
        self.expect("cloud", exp)
        self.clean_validate()

    def test_example_en(self):
        w = mk("cloud")
        self.start(w)
        tid = self.make("example_en")
        self.run_ok(self.write_out(tid, [{"key": "cloud#1", "example_en": "A cloud covered the sun."}]))
        exp = copy.deepcopy(w)
        exp["senses"][0]["example_en"] = "A cloud covered the sun."
        self.expect("cloud", exp)

    def test_gloss_and_example_keep_status(self):
        w = mk("cloud", {"fr": tr("nuage", "m"), "es": tr("nube", "f", status="filled")}, example_en="A cloud covered the sun.")
        self.start(w)
        tid = self.make("gloss", "fr")  # legacy の訳にも書ける
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:fr", "gloss": "Une masse de vapeur dans le ciel."}]))
        self.commit_now()
        tid = self.make("example", "es")  # filled の訳
        self.run_ok(self.write_out(tid, [{"key": "cloud#1:es", "example": "Una nube cubrió el sol."}]))
        exp = copy.deepcopy(w)
        exp["senses"][0]["tr"]["fr"]["gloss"] = "Une masse de vapeur dans le ciel."
        exp["senses"][0]["tr"]["es"]["example"] = "Una nube cubrió el sol."
        self.expect("cloud", exp)
        t = wl.parse(self.word_bytes("cloud"))["senses"][0]["tr"]
        self.assertEqual((t["fr"]["status"], t["es"]["status"]), ("legacy", "filled"))
        self.clean_validate()


class SkipTest(ApplyCase):
    def test_skip_writes_nothing_and_is_chosen_again(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}))
        before = self.snapshot_words()
        tid = self.make("verify", "fr")
        stdout = self.run_ok(self.write_out(tid, [{"key": "cloud#1:fr", "skip": "分からない"}]))
        self.assertEqual(self.snapshot_words(), before)
        self.assertIn("skip: 1 個", stdout)
        self.assertEqual(self.report(tid)["skipped"], [{"key": "cloud#1:fr", "skip": "分からない"}])
        self.assertEqual(self.holds(), [])
        self.assertEqual(self.task_meta(self.make("verify", "fr"))["keys"], ["cloud#1:fr"])


# ---------------------------------------------------------------- タスク全体の検査（T01〜T04）

class TaskLevelTest(ApplyCase):
    def setUp(self):
        super().setUp()
        self.start(mk("cloud", {"fr": tr("nuage", "m")}), mk("river", {"fr": tr("fleuve", "m")}))
        self.tid = self.make("verify", "fr")
        self.before = self.snapshot_words()

    def assert_untouched(self):
        self.assertEqual(self.snapshot_words(), self.before)
        self.assertEqual(self.task_meta(self.tid)["state"], "open")
        self.assertFalse(self.tpath(self.tid, "report").exists())
        self.assertEqual(self.holds(), [])

    def ok_items(self, keys=("cloud#1:fr", "river#1:fr")):
        return [{"key": k, "verdict": "ok"} for k in keys]

    def test_t01_unissued_task_id(self):
        out = self.tpath("x", "out")
        out.write_text(json.dumps({"task_id": "20261215-093012-verify-fr-3fa9", "items": self.ok_items()}), encoding="utf-8")
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("T01", r.stdout)
        self.assert_untouched()

    def test_t01_task_id_not_even_shaped(self):
        # task_id が id の形でなくても T01（パスを辿らない）
        p = self.root / ".tasks" / "bad.out.json"
        p.write_text(json.dumps({"task_id": "../../x", "items": []}), encoding="utf-8")
        r = self.apply(p)
        self.assertEqual(r.returncode, 1)
        self.assertIn("T01", r.stdout)
        self.assert_untouched()

    def test_t02_second_apply(self):
        out = self.write_out(self.tid, self.ok_items())
        self.run_ok(out)
        after_first = self.snapshot_words()
        self.assertNotEqual(after_first, self.before)
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("T02", r.stdout)
        self.assertEqual(self.snapshot_words(), after_first)

    def test_t02_dropped_task(self):
        self.assertEqual(self.cli("tasks.py", "drop", self.tid).returncode, 0)
        r = self.apply(self.write_out(self.tid, self.ok_items()))
        self.assertEqual(r.returncode, 1)
        self.assertIn("T02", r.stdout)
        self.assertEqual(self.snapshot_words(), self.before)

    def test_t03_not_json(self):
        out = self.tpath(self.tid, "out")
        for raw in [b"{", b"", b"\xff\xfe", b'{"task_id": "a", "task_id": "b", "items": []}']:
            out.write_bytes(raw)
            r = self.apply(out)
            self.assertEqual(r.returncode, 1, (raw, r.stdout))
            self.assertIn("T03", r.stdout)
        self.assert_untouched()

    def test_t03_wrong_outer_shape(self):
        out = self.tpath(self.tid, "out")
        for data in [[], {"items": []}, {"task_id": self.tid}, {"task_id": self.tid, "items": {}},
                     {"task_id": self.tid, "items": [{"verdict": "ok"}]}, {"task_id": self.tid, "items": ["x"]},
                     {"task_id": self.tid, "items": [{"key": 3}]}, {"task_id": self.tid, "items": [], "extra": 1}]:
            out.write_text(json.dumps(data), encoding="utf-8")
            r = self.apply(out)
            self.assertEqual(r.returncode, 1, (data, r.stdout))
            self.assertIn("T03", r.stdout)
        self.assert_untouched()

    def test_t04_missing_extra_duplicate(self):
        out = self.write_out(self.tid, self.ok_items(("cloud#1:fr", "cloud#1:fr", "ghost#1:fr")))
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("T04", r.stdout)
        self.assertIn("足りないキー 1 個: river#1:fr", r.stdout)
        self.assertIn("タスクに無いキー 1 個: ghost#1:fr", r.stdout)
        self.assertIn("2回以上あるキー 1 個: cloud#1:fr", r.stdout)
        self.assert_untouched()

    def test_t04_missing_only(self):
        r = self.apply(self.write_out(self.tid, self.ok_items(("cloud#1:fr",))))
        self.assertEqual(r.returncode, 1)
        self.assertIn("T04", r.stdout)
        self.assert_untouched()

    def test_nothing_written_when_one_item_would_be_fine(self):
        # キーの集まりが違うときは、書けるはずの項目も書かない
        self.apply(self.write_out(self.tid, self.ok_items(("cloud#1:fr",))))
        self.assertEqual(self.snapshot_words(), self.before)


# ---------------------------------------------------------------- 項目ごとの検査（R01〜R07）

class ItemLevelTest(ApplyCase):
    def test_r01_to_r06_one_each_and_the_rest_is_written(self):
        names = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"]
        ws = {n: mk(n) for n in names}
        self.start(*ws.values())
        tid = self.make("word_gender", "fr")
        self.assertEqual(len(self.task_meta(tid)["keys"]), 8)
        # R06: タスクを作ったあとで、手で埋めた欄
        self.edit("golf", lambda w: w["senses"][0]["tr"].update({"fr": {"word": "golfe", "gender": "m", "status": "filled"}}))
        items = [
            {"key": "alpha#1:fr", "word": "alphabet", "gender": "m"},  # 通る
            {"key": "bravo#1:fr", "word": "bravo", "gender": "m", "status": "reviewed"},  # R01 許されない欄
            {"key": "charlie#1:fr", "word": "charlie", "gender": "n"},  # R02 fr に n は無い
            {"key": "delta#1:fr", "word": "delta "},  # ← gender が無いので R01 になる。下で差し替える
            {"key": "echo#1:fr", "word": "банк", "gender": "m"},  # R04 文字
            {"key": "foxtrot#1:fr", "word": "a" * 41, "gender": "m"},  # R05 長さ
            {"key": "golf#1:fr", "word": "golfe", "gender": "m"},  # R06
            {"key": "hotel#1:fr", "word": "hôtel", "gender": "m"},  # 通る
        ]
        items[3] = {"key": "delta#1:fr", "word": "delta ", "gender": "m"}  # R03 前後の空白
        out = self.write_out(tid, items)
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        for key, code in [("bravo#1:fr", "R01"), ("charlie#1:fr", "R02"), ("delta#1:fr", "R03"), ("echo#1:fr", "R04"),
                          ("foxtrot#1:fr", "R05"), ("golf#1:fr", "R06")]:
            self.assertRegex(r.stdout, rf"(?m)^{key}: {code}: ", (key, code))
        self.assertIn("受け付けた: 2 個", r.stdout)
        self.assertIn("却下した: 6 個", r.stdout)
        for slug, want in [("alpha", "alphabet"), ("hotel", "hôtel")]:
            self.assertEqual(wl.parse(self.word_bytes(slug))["senses"][0]["tr"]["fr"]["word"], want)
        for slug in ("bravo", "charlie", "delta", "echo", "foxtrot"):
            self.expect(slug, ws[slug])
        self.assertEqual(wl.parse(self.word_bytes("golf"))["senses"][0]["tr"]["fr"]["word"], "golfe")  # 上書きしない
        rep = self.report(tid)
        self.assertEqual(sorted(x["key"] for x in rep["rejected"]), sorted(f"{n}#1:fr" for n in
                                                                          ("bravo", "charlie", "delta", "echo", "foxtrot", "golf")))
        self.assertEqual(self.task_meta(tid)["state"], "applied")
        self.clean_validate()

    def test_r03_control_characters(self):
        self.start(mk("alpha"), mk("bravo"), mk("charlie"))
        tid = self.make("word_gender", "fr")
        out = self.write_out(tid, [
            {"key": "alpha#1:fr", "word": "a\nb", "gender": "m"},
            {"key": "bravo#1:fr", "word": "a\tb", "gender": "m"},
            {"key": "charlie#1:fr", "word": "", "gender": "m"},
        ])
        r = self.apply(out)
        self.assertEqual(r.returncode, 1)
        self.assertEqual(r.stdout.count(": R03: "), 3, r.stdout)

    def test_r04_more_kinds(self):
        self.start(mk("alpha"), mk("bravo"), mk("charlie"), mk("delta"))
        tid = self.make("word_gender", "de")
        out = self.write_out(tid, [
            {"key": "alpha#1:de", "word": "wolke", "gender": "f"},  # de は大文字で始める
            {"key": "bravo#1:de", "word": "Die Wolke", "gender": "f"},  # 冠詞
            {"key": "charlie#1:de", "word": "Wolke2", "gender": "f"},  # 数字
            {"key": "delta#1:de", "word": "Wolke", "gender": "f"},
        ])
        r = self.apply(out)
        self.assertEqual(r.returncode, 1)
        self.assertEqual(r.stdout.count(": R04: "), 3, r.stdout)
        self.assertIn("受け付けた: 1 個", r.stdout)

    def test_r04_label_and_sentence_and_english(self):
        self.start(mk("alpha", {"fr": tr("alpha", "m", status="filled")}), mk("bravo", {"fr": tr("bravo", "m", status="filled")}),
                   mk("charlie"))
        t1 = self.make("label", "ja", "--slug", "alpha,bravo,charlie")
        r = self.apply(self.write_out(t1, [
            {"key": "alpha#1:ja", "word": "bank"}, {"key": "bravo#1:ja", "word": "銀" * 13}, {"key": "charlie#1:ja", "word": "雲"}]))
        self.assertIn("alpha#1:ja: R04", r.stdout)
        self.assertIn("bravo#1:ja: R05", r.stdout)
        self.commit_now()
        t2 = self.make("gloss", "fr", "--slug", "alpha,bravo")
        r = self.apply(self.write_out(t2, [{"key": "alpha#1:fr", "gloss": "Ceci is 銀行"}, {"key": "bravo#1:fr", "gloss": "Une chose."}]))
        self.assertIn("alpha#1:fr: R04", r.stdout)
        self.commit_now()
        t3 = self.make("example_en", None, "--slug", "alpha,bravo")
        r = self.apply(self.write_out(t3, [{"key": "alpha#1", "example_en": "An alpha → arrow."}, {"key": "bravo#1", "example_en": "A bravo."}]))
        self.assertIn("alpha#1: R04", r.stdout)

    def test_r07_warning_increase(self):
        self.start(mk("alpha"), mk("bravo"))
        tid = self.make("word_gender", "de")
        out = self.write_out(tid, [
            {"key": "alpha#1:de", "word": "Alpha", "gender": "n"},
            {"key": "bravo#1:de", "word": "Leute", "gender": "f", "plural_only": True},  # W05（de の plural_only に gender）
        ])
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertRegex(r.stdout, r"(?m)^bravo#1:de: R07: ")
        self.assertIn("W05", r.stdout)
        self.expect("bravo", mk("bravo"))
        self.assertEqual(wl.parse(self.word_bytes("alpha"))["senses"][0]["tr"]["de"]["word"], "Alpha")

    def test_r07_senses_gloss_rules(self):
        w = mk("ridge", drafts=["a raised strip of land", "a thing used in tests", "the ridge of a roof"])
        self.start(w)
        tid = self.make("senses")
        out = self.write_out(tid, [
            {"key": "ridge~1", "action": "promote"},
            {"key": "ridge~2", "action": "promote"},  # gloss_en が今の意味と同じ（A thing used in tests）
            {"key": "ridge~3", "action": "promote"},  # W03: gloss_en が見出し語を含む
        ])
        r = self.apply(out)
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertRegex(r.stdout, r"(?m)^ridge~2: R07: ")
        self.assertRegex(r.stdout, r"(?m)^ridge~3: R07: ")
        got = wl.parse(self.word_bytes("ridge"))
        self.assertEqual([s["id"] for s in got["senses"]], [1, 2])  # ridge~1 だけ昇格（項目を1つずつ当てる）
        self.assertEqual(got["draft_senses"], ["a thing used in tests", "the ridge of a roof"])

    def test_r06_sense_draft_text_gone(self):
        self.start(mk("ridge", drafts=["a raised strip of land", "to climb"]))
        tid = self.make("senses")
        self.edit("ridge", lambda w: w["draft_senses"].remove("to climb"))
        r = self.apply(self.write_out(tid, [{"key": "ridge~1", "action": "promote"}, {"key": "ridge~2", "action": "discard"}]))
        self.assertEqual(r.returncode, 1)
        self.assertRegex(r.stdout, r"(?m)^ridge~2: R06: ")
        self.assertEqual(wl.parse(self.word_bytes("ridge"))["senses"][1]["gloss_en"], "A raised strip of land")

    def test_r06_sense_draft_position_shift_is_ok(self):
        # 位置でなく作ったときの文字列で当てる
        self.start(mk("ridge", drafts=["first one", "to climb"]))
        tid = self.make("senses")
        self.edit("ridge", lambda w: w["draft_senses"].remove("first one"))
        r = self.apply(self.write_out(tid, [{"key": "ridge~1", "action": "discard"}, {"key": "ridge~2", "action": "discard"}]))
        self.assertIn("ridge~1: R06", r.stdout)
        self.assertEqual(wl.parse(self.word_bytes("ridge"))["draft_senses"], [])

    def test_r06_verify_no_longer_legacy(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}))
        tid = self.make("verify", "fr")
        self.edit("cloud", lambda w: w["senses"][0]["tr"]["fr"].update(status="reviewed"))
        r = self.apply(self.write_out(tid, [{"key": "cloud#1:fr", "verdict": "fix", "word": "nuée", "gender": "f"}]))
        self.assertEqual(r.returncode, 1)
        self.assertIn("R06", r.stdout)
        self.assertEqual(wl.parse(self.word_bytes("cloud"))["senses"][0]["tr"]["fr"]["word"], "nuage")

    def test_r01_shape_per_kind(self):
        self.start(mk("alpha", {"fr": tr("alpha", "m")}), mk("bravo", {"fr": tr("bravo", "m")}), mk("charlie", {"fr": tr("charlie", "m")}),
                   mk("delta", {"fr": tr("delta", "m")}), mk("echo", {"fr": tr("echo", "m")}))
        tid = self.make("verify", "fr")
        out = self.write_out(tid, [
            {"key": "alpha#1:fr", "verdict": "bogus"},
            {"key": "bravo#1:fr"},
            {"key": "charlie#1:fr", "verdict": "fix", "word": "charlie"},  # gender も plural_only も無い
            {"key": "delta#1:fr", "verdict": "sense_problem"},  # note が無い
            {"key": "echo#1:fr", "verdict": "ok", "word": "x"},  # ok に word は置けない
        ])
        r = self.apply(out)
        self.assertEqual(r.returncode, 1)
        self.assertEqual(r.stdout.count(": R01: "), 5, r.stdout)
        self.assertIn("受け付けた: 0 個", r.stdout)
        self.assertEqual(self.holds(), [])

    def test_r01_senses_wrong_action_and_extra_field(self):
        self.start(mk("ridge", drafts=["a", "b"]))
        tid = self.make("senses")
        r = self.apply(self.write_out(tid, [{"key": "ridge~1", "action": "keep"}, {"key": "ridge~2", "action": "discard", "gloss_en": "X"}]))
        self.assertEqual(r.stdout.count(": R01: "), 2, r.stdout)

    def test_all_rejected_still_exit_1_and_applied(self):
        self.start(mk("alpha"))
        tid = self.make("word_gender", "fr")
        r = self.apply(self.write_out(tid, [{"key": "alpha#1:fr", "word": "банк", "gender": "m"}]))
        self.assertEqual(r.returncode, 1)
        self.assertEqual(self.task_meta(tid)["state"], "applied")  # 却下はタスクを閉じる（キーは次の make でまた選ばれる）
        self.assertEqual(self.task_meta(self.make("word_gender", "fr"))["keys"], ["alpha#1:fr"])


# ---------------------------------------------------------------- 書いたあとの検査・--dry-run・前提

class RollbackTest(ApplyCase):
    def test_validate_failure_after_write_restores_everything(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}), mk("river", {"fr": tr("fleuve", "m")}))
        tid = self.make("verify", "fr")
        out = self.write_out(tid, [
            {"key": "cloud#1:fr", "verdict": "fix", "word": "nuée", "gender": "f"},
            {"key": "river#1:fr", "verdict": "ok"},
        ])
        before = self.snapshot_words()
        real = vw.run
        calls = []

        def fake(paths, root, base=None):
            calls.append(1)
            if len(calls) == 1:  # 書く前の検査は本物
                return real(paths, root, base)
            # 書いたあと: 語ファイルは確かに書き換わっている
            self.assertNotEqual(self.snapshot_words(), before)
            return [vw.Problem("data/words/c/cloud.json", "E99", "テスト用の失敗")], 2, []

        buf = io.StringIO()
        with mock.patch.object(vw, "run", fake), contextlib.redirect_stdout(buf):
            code = ap.main(["--root", str(self.root), str(out)])
        self.assertEqual(code, 1, buf.getvalue())
        self.assertEqual(len(calls), 2)
        self.assertIn("もとに戻した", buf.getvalue())
        self.assertEqual(self.snapshot_words(), before)  # バイト単位でもとどおり
        self.assertEqual(self.task_meta(tid)["state"], "open")  # applied にしない
        self.assertEqual(self.report(tid)["outcome"], "rolled_back")
        self.assertEqual(self.holds(), [])
        self.assertFalse((self.root / ".tasks" / ".lock").exists())
        self.assertEqual(self.git("status", "--porcelain", "--", "data").strip(), "")

    def test_cannot_run_after_write_restores_and_exits_2(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}))
        tid = self.make("verify", "fr")
        out = self.write_out(tid, [{"key": "cloud#1:fr", "verdict": "fix", "word": "nuée", "gender": "f"}])
        before = self.snapshot_words()
        real = vw.run
        n = []

        def fake(paths, root, base=None):
            n.append(1)
            if len(n) == 1:
                return real(paths, root, base)
            raise vw.CannotRun("テスト用")

        buf = io.StringIO()
        with mock.patch.object(vw, "run", fake), contextlib.redirect_stdout(buf):
            code = ap.main(["--root", str(self.root), str(out)])
        self.assertEqual(code, 2, buf.getvalue())
        self.assertIn("もとに戻した", buf.getvalue())
        self.assertEqual(self.snapshot_words(), before)
        self.assertEqual(self.task_meta(tid)["state"], "open")
        self.assertEqual(self.report(tid)["outcome"], "rolled_back")
        self.assertEqual(self.holds(), [])
        self.assertFalse((self.root / ".tasks" / ".lock").exists())

    def test_rollback_keeps_holds_unwritten(self):
        self.start(mk("turkey", {"fr": tr("dinde", "f")}))
        tid = self.make("verify", "fr")
        out = self.write_out(tid, [{"key": "turkey#1:fr", "verdict": "sense_problem", "note": "n"}])
        real = vw.run
        n = []

        def fake(paths, root, base=None):
            n.append(1)
            return real(paths, root, base) if len(n) == 1 else ([vw.Problem("x", "E99", "m")], 1, [])

        with mock.patch.object(vw, "run", fake), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(ap.main(["--root", str(self.root), str(out)]), 1)
        self.assertEqual(self.holds(), [])


class DryRunTest(ApplyCase):
    def test_dry_run_changes_nothing(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}), mk("river", {"fr": tr("fleuve", "m")}))
        tid = self.make("verify", "fr")
        out = self.write_out(tid, [
            {"key": "cloud#1:fr", "verdict": "fix", "word": "nuée", "gender": "f"},
            {"key": "river#1:fr", "verdict": "sense_problem", "note": "n"},
        ])
        before = self.snapshot_words()
        files = sorted(p.name for p in (self.root / ".tasks").iterdir())
        stdout = self.run_ok(out, "--dry-run")
        self.assertIn("--dry-run", stdout)
        self.assertIn("受け付けた: 1 個", stdout)
        self.assertEqual(self.snapshot_words(), before)
        self.assertEqual(sorted(p.name for p in (self.root / ".tasks").iterdir()), files)  # report も holds も無い
        self.assertEqual(self.task_meta(tid)["state"], "open")
        # そのあとの本番はふつうに通る
        self.run_ok(out)
        self.assertEqual(self.task_meta(tid)["state"], "applied")
        self.assertNotEqual(self.snapshot_words(), before)

    def test_dry_run_reports_rejections(self):
        self.start(mk("alpha"))
        tid = self.make("word_gender", "fr")
        r = self.apply(self.write_out(tid, [{"key": "alpha#1:fr", "word": "банк", "gender": "m"}]), "--dry-run")
        self.assertEqual(r.returncode, 1)
        self.assertIn("R04", r.stdout)
        self.assertEqual(self.task_meta(tid)["state"], "open")

    def test_dry_run_does_not_need_lock_or_clean_tree_state_change(self):
        self.start(mk("alpha"))
        tid = self.make("word_gender", "fr")
        out = self.write_out(tid, [{"key": "alpha#1:fr", "word": "alpha", "gender": "m"}])
        self.run_ok(out, "--dry-run")
        self.assertFalse((self.root / ".tasks" / ".lock").exists())


class PreconditionTest(ApplyCase):
    def setUp(self):
        super().setUp()
        self.start(mk("alpha"), mk("bravo"))
        self.tid = self.make("word_gender", "fr", "--slug", "alpha")
        self.out = self.write_out(self.tid, [{"key": "alpha#1:fr", "word": "alpha", "gender": "m"}])

    def test_dirty_words_stop_and_allow_dirty_goes(self):
        self.put(mk("charlie"))  # コミットしていない新しい語
        before = self.snapshot_words()
        r = self.apply(self.out)
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertIn("--allow-dirty", r.stdout)
        self.assertEqual(self.snapshot_words(), before)
        self.assertEqual(self.task_meta(self.tid)["state"], "open")
        r = self.apply(self.out, "--allow-dirty")
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertEqual(self.task_meta(self.tid)["state"], "applied")
        self.assertEqual(wl.parse(self.word_bytes("alpha"))["senses"][0]["tr"]["fr"]["word"], "alpha")

    def test_modified_tracked_file_is_dirty(self):
        p = self.words / "b" / "bravo.json"
        w = wl.parse(p.read_bytes())
        w["draft_senses"] = ["x"]
        p.write_bytes(canon(w))
        self.assertEqual(self.apply(self.out).returncode, 2)

    def test_changes_outside_words_are_fine(self):
        (self.root / "README.md").write_text("x", encoding="utf-8")
        self.run_ok(self.out)

    def test_validate_errors_stop(self):
        self.put(rel="data/words/z/zulu.json", raw=b"{")
        self.commit_now()
        before = self.snapshot_words()
        r = self.apply(self.out)
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertIn("E", r.stdout)
        self.assertEqual(self.snapshot_words(), before)

    def test_lock_stops_a_second_apply(self):
        lock = self.root / ".tasks" / ".lock"
        lock.write_text("1\n", encoding="utf-8")
        before = self.snapshot_words()
        r = self.apply(self.out)
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertIn(".lock", r.stdout)
        self.assertEqual(self.snapshot_words(), before)
        self.assertTrue(lock.exists())  # 他人のロックは消さない
        lock.unlink()
        self.run_ok(self.out)
        self.assertFalse(lock.exists())  # 終わったら消す

    def test_commit_message_proposal_and_no_commit(self):
        head = self.git("rev-parse", "HEAD")
        stdout = self.run_ok(self.out)
        self.assertIn("コミットの文の案", stdout)
        self.assertIn(self.tid, stdout)
        self.assertEqual(self.git("rev-parse", "HEAD"), head)  # apply はコミットしない
        self.assertEqual(self.report(self.tid)["commit_message"], stdout.split("コミットの文の案: ")[1].strip())
        self.assertNotIn("Co-Authored", stdout)

    def test_not_a_git_repo_stops_unless_allow_dirty(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "data").mkdir()
            import shutil
            shutil.copytree(self.root / "data" / "words", root / "data" / "words")
            shutil.copytree(self.root / ".tasks", root / ".tasks")
            r = run_cli(root, "apply.py", str(root / ".tasks" / f"{self.tid}.out.json"))
            self.assertEqual(r.returncode, 2, r.stdout)


class ShallowCloneTest(ApplyCase):
    def test_works_in_a_shallow_clone(self):
        self.start(mk("cloud", {"fr": tr("nuage", "m")}))
        self.edit("cloud", lambda w: w.update(draft_senses=["x"]))  # 2つ目のコミット
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            clone = Path(d) / "clone"
            self.git("clone", "--quiet", "--depth", "1", f"file://{self.root}", str(clone), cwd=Path(d))
            self.assertEqual(self.git("rev-parse", "--is-shallow-repository", cwd=clone).strip(), "true")
            r = run_cli(clone, "tasks.py", "make", "--kind", "verify", "--lang", "fr")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            tid = [p for p in (clone / ".tasks").glob("*.task.json")][0].name.removesuffix(".task.json")
            out = clone / ".tasks" / f"{tid}.out.json"
            out.write_text(json.dumps({"task_id": tid, "items": [{"key": "cloud#1:fr", "verdict": "ok"}]}), encoding="utf-8")
            r = run_cli(clone, "apply.py", str(out))
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertEqual(wl.parse((clone / "data/words/c/cloud.json").read_bytes())["senses"][0]["tr"]["fr"]["status"], "filled")
            # --base の比較は浅い clone では動かない（apply.py はそれを使わない）
            self.assertEqual(run_cli(clone, "validate.py", "--base", "HEAD").returncode, 2)


class HistoryRulesTest(unittest.TestCase):
    """書いたあとの D01〜D03（メモリの中）。"""

    def test_problems(self):
        old = mk("a")
        new = copy.deepcopy(old)
        self.assertEqual(ap.history_problems("a", old, new), [])
        new["senses"] = []
        self.assertTrue(any("D01" in p for p in ap.history_problems("a", old, new)))
        new = copy.deepcopy(old)
        new["next_id"] = 1
        self.assertTrue(any("D03" in p for p in ap.history_problems("a", old, new)))
        old2 = copy.deepcopy(old)
        old2["retired"] = [{"id": 5, "reason": "x"}]
        new2 = copy.deepcopy(old2)
        new2["retired"] = []
        probs = ap.history_problems("a", old2, new2)
        self.assertTrue(any("D01" in p for p in probs) and any("D02" in p for p in probs))


# ---------------------------------------------------------------- 本物のデータ・結果の schema

class ResultSchemaTest(unittest.TestCase):
    def load(self, path: Path):
        return json.loads(path.read_text(encoding="utf-8"))

    def test_schema_is_valid(self):
        Draft202012Validator.check_schema(self.load(SCHEMA))

    def test_examples_pass_per_kind_schema(self):
        files = sorted(EXAMPLES.glob("*.json"))
        self.assertEqual([f.stem for f in files], sorted(tl.KINDS))
        for f in files:
            data = self.load(f)
            errors = list(Draft202012Validator(tl.kind_schema(f.stem)).iter_errors(data))
            self.assertEqual(errors, [], f.name)
            self.assertEqual(list(Draft202012Validator(self.load(SCHEMA)).iter_errors(data)), [], f.name)  # 根の schema にも通る
            self.assertTrue(tl.kind_of_task_id(data["task_id"]) == f.stem, f.name)

    def test_invalid_examples_fail(self):
        files = sorted((EXAMPLES / "invalid").glob("*.json"))
        self.assertGreater(len(files), 5)
        for f in files:
            kind = f.name.split("-")[0]
            self.assertIn(kind, tl.KINDS, f.name)
            data = self.load(f)
            errors = list(Draft202012Validator(tl.kind_schema(kind)).iter_errors(data))
            self.assertTrue(errors, f.name)

    def test_gender_values_match_word_schema(self):
        result = self.load(SCHEMA)["$defs"]["gender"]["enum"]
        defs = wl.load_schema()["$defs"]
        word_values = set(defs["trMF"]["properties"]["gender"]["enum"]) | set(defs["trMFN"]["properties"]["gender"]["enum"])
        self.assertEqual(set(result), word_values)
        self.assertEqual(len(result), len(set(result)))

    def test_every_kind_has_a_def(self):
        defs = self.load(SCHEMA)["$defs"]
        for kind in tl.KINDS:
            self.assertIn(kind, defs)
        self.assertIn("skip", defs)

    def test_schema_files_are_not_picked_up_by_word_examples(self):
        # check_schema_examples.py と test_examples.py は data/schema/examples/*.json だけを読む
        self.assertTrue(all(p.parent.name == "examples" for p in (wl.ROOT / "data" / "schema" / "examples").glob("*.json")))
        self.assertFalse((wl.ROOT / "data" / "schema" / "examples" / "tasks").exists())


if __name__ == "__main__":
    unittest.main()
