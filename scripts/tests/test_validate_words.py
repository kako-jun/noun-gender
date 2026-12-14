"""scripts/validate_words.py の規則ごとのテスト（docs/data-model.md 5章）。

規則ごとに、通る形（その番号が出ない）と落ちる形（その番号が出る）を1つ以上置く。
"""

import json
import os
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

from support import SCRIPTS, RepoCase, bank, example, run_cli, sense, vw, word, wl


class ValidTest(RepoCase):
    def test_bank_has_no_problems(self):
        self.assertEqual(self.check(bank()), set())

    def test_all_examples_in_tree_have_no_errors(self):
        for name in ["america", "artist", "bank", "china", "facade", "funeral", "people", "turkey"]:
            self.put(example(name))
        codes = self.codes()
        self.assertFalse({c for c in codes if c[0] in "ED"}, codes)


class E01Test(RepoCase):
    def test_bom(self):
        raw = wl.canonicalize(bank()).encode()
        self.put(rel="data/words/b/bank.json", raw=b"\xef\xbb\xbf" + raw)
        self.assertEqual(self.codes(), {"E01"})

    def test_not_utf8(self):
        self.put(rel="data/words/b/bank.json", raw=wl.canonicalize(bank()).encode("utf-16"))
        self.assertEqual(self.codes(), {"E01"})

    def test_not_json(self):
        self.put(rel="data/words/b/bank.json", raw=b'{"en": "bank",}\n')
        self.assertEqual(self.codes(), {"E01"})

    def test_duplicate_key(self):
        raw = wl.canonicalize(bank()).replace('"rep": 1,', '"rep": 1,\n  "rep": 1,')
        self.put(rel="data/words/b/bank.json", raw=raw.encode())
        self.assertEqual(self.codes(), {"E01"})

    def test_nan(self):
        raw = wl.canonicalize(bank()).replace('"next_id": 2,', '"next_id": NaN,')
        self.put(rel="data/words/b/bank.json", raw=raw.encode())
        self.assertEqual(self.codes(), {"E01"})

    def test_number_too_large_for_a_float(self):
        # 1e400 は Python の float では inf になる。読み込みで止める（正規形にすると Infinity になり、JSON でなくなる）
        for num in ["1e400", "-1e400", "1.5e999"]:
            raw = wl.canonicalize(bank()).replace('"next_id": 2,', f'"next_id": {num},')
            self.put(rel="data/words/b/bank.json", raw=raw.encode())
            self.assertEqual(self.codes(), {"E01"}, num)

    def test_canonicalize_refuses_non_finite(self):
        for v in [float("inf"), float("-inf"), float("nan")]:
            w = bank()
            w["next_id"] = v
            with self.assertRaises(ValueError):
                wl.canonicalize(w)


class E02Test(RepoCase):
    def test_missing_gender(self):
        w = bank()
        del w["senses"][0]["tr"]["fr"]["gender"]
        self.assertEqual(self.check(w), {"E02"})

    def test_message_names_place_and_schema_location(self):
        w = bank()
        w["senses"][0]["tr"]["fr"]["gender"] = "n"
        self.put(w)
        (p,) = self.problems()
        self.assertEqual(p.code, "E02")
        self.assertIn("senses/0/tr/fr/gender", p.message)
        self.assertIn("#/$defs/trMF/properties/gender/enum", p.message)

    def test_same_line_is_reported_once(self):
        # schema が同じ「必須のキー … が無い」をキーの数だけ出しても、ファイルごとに1行にする
        self.put(rel="data/words/b/bank.json", raw=b'{"en":"bank","x":1}\n')
        lines = [(p.path, p.code, p.message) for p in self.problems()]
        self.assertEqual(len(lines), len(set(lines)), lines)
        e02 = [m for _, c, m in lines if c == "E02"]
        self.assertEqual(len(e02), 2, e02)
        self.assertEqual(sum("必須のキー" in m for m in e02), 1, e02)
        self.assertEqual(sum("置けないキー 'x'" in m for m in e02), 1, e02)

    def test_broken_shape_does_not_crash(self):
        self.put(rel="data/words/b/bank.json", raw=b'{"en": "bank", "senses": {"id": 1}}\n')
        self.assertEqual(self.codes(), {"E02"})
        self.put(rel="data/words/b/bank.json", raw=b'[1, 2]\n')
        self.assertIn("E02", self.codes())


class E03Test(RepoCase):
    def test_indent(self):
        self.put(rel="data/words/b/bank.json", raw=(json.dumps(bank(), ensure_ascii=False, indent=4) + "\n").encode())
        self.assertEqual(self.codes(), {"E03"})

    def test_key_order(self):
        w = bank()
        w = {"rep": w["rep"], **{k: v for k, v in w.items() if k != "rep"}}
        self.put(rel="data/words/b/bank.json", raw=(json.dumps(w, ensure_ascii=False, indent=2) + "\n").encode())
        self.assertEqual(self.codes(), {"E03"})

    def test_ascii_escape_and_missing_newline(self):
        self.put(rel="data/words/b/bank.json", raw=json.dumps(bank(), ensure_ascii=True, indent=2).encode())
        self.assertEqual(self.codes(), {"E03"})

    def test_crlf(self):
        self.put(rel="data/words/b/bank.json", raw=wl.canonicalize(bank()).replace("\n", "\r\n").encode())
        self.assertEqual(self.codes(), {"E03"})


class E04Test(RepoCase):
    def test_wrong_directory(self):
        self.put(bank(), rel="data/words/x/bank.json")
        self.assertEqual(self.codes(), {"E04"})

    def test_name_differs_from_slug(self):
        self.put(bank(), rel="data/words/b/banks.json")
        self.assertEqual(self.codes(), {"E04"})

    def test_space_becomes_underscore(self):
        self.assertEqual(self.check(word("ice cream", form="Ice Cream")), set())
        self.put(word("ice cream"), rel="data/words/i/ice-cream.json")
        self.assertIn("E04", self.codes())

    def test_stray_files_and_directories(self):
        self.put(bank())
        for rel in ["data/words/b/notes.txt", "data/words/README.md", "data/words/b/sub/x.json", "data/words/bb/bank.json"]:
            self.put(bank(), rel=rel)
        bad = {p.path for p in self.problems() if p.code == "E04"}
        self.assertEqual(
            bad,
            {"data/words/b/notes.txt", "data/words/README.md", "data/words/b/sub", "data/words/bb"},
        )

    def test_file_name_not_a_slug(self):
        self.put(bank(), rel="data/words/b/b--ank.json")
        self.assertIn("E04", self.codes())

    def test_file_argument_outside_words_checks_only_name(self):
        p = self.put(bank(), rel="elsewhere/bank.json")
        self.assertEqual(self.codes([p]), set())
        q = self.put(bank(), rel="elsewhere/banks.json")
        self.assertEqual(self.codes([q]), {"E04"})

    def test_file_argument_inside_words_checks_place(self):
        p = self.put(bank(), rel="data/words/x/bank.json")
        self.assertEqual(self.codes([p]), {"E04"})
        q = self.put(bank())
        self.assertEqual(self.codes([q]), set())

    def test_subdirectory_argument_inside_words(self):
        self.put(bank())
        self.assertEqual(self.codes([self.words / "b"]), set())

    def test_nested_single_letter_directory(self):
        # 1文字のディレクトリ名が許されるのは data/words/ の直下だけ
        self.put(bank())
        self.put(word("cat"), rel="data/words/b/c/cat.json")
        found = {(p.path, p.code) for p in self.problems()}
        self.assertEqual(found, {("data/words/b/c", "E04")})


class SymlinkTest(RepoCase):
    """data/words/ の下のシンボリックリンクは E04 にして、たどらない・読まない。"""

    SECRET = "outside-secret-value"

    def setUp(self):
        super().setUp()
        self.outside = self.root / "outside"
        self.outside.mkdir()
        try:
            os.symlink(self.outside, self.root / "probe")
        except (OSError, NotImplementedError):
            self.skipTest("シンボリックリンクを作れない")
        (self.root / "probe").unlink()

    def bad_outside(self) -> Path:
        """リンクの先: 読めば E08 と E02 になる語（E02 のメッセージに SECRET が出る）。"""
        w = bank()
        w["rep"] = 99
        (self.outside / "bank.json").write_bytes(wl.canonicalize(w).encode())
        w = bank()
        w["senses"][0]["tr"]["fr"]["gender"] = self.SECRET
        (self.outside / "barn.json").write_bytes(wl.canonicalize(w).encode())
        return self.outside

    def assert_not_followed(self, problems):
        self.assertFalse({p.code for p in problems} - {"E04"}, [p.line() for p in problems])
        self.assertFalse([p for p in problems if self.SECRET in p.message])

    def test_directory_symlink(self):
        self.put(word("river"))
        self.words.mkdir(parents=True, exist_ok=True)
        os.symlink(self.bad_outside(), self.words / "b")
        problems = self.problems()
        self.assertEqual({(p.path, p.code) for p in problems}, {("data/words/b", "E04")})
        self.assert_not_followed(problems)
        r = self.cli("validate_words.py")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("検査した語ファイル: 1 件", r.stdout)

    def test_file_symlink(self):
        self.bad_outside()
        (self.words / "b").mkdir(parents=True)
        os.symlink(self.outside / "barn.json", self.words / "b/bank.json")
        os.symlink(self.root / "nowhere.json", self.words / "b/barn.json")  # 先の無いリンクも
        problems = self.problems()
        self.assertEqual(
            {(p.path, p.code) for p in problems},
            {("data/words/b/bank.json", "E04"), ("data/words/b/barn.json", "E04")},
        )
        self.assert_not_followed(problems)

    def test_words_directory_itself(self):
        (self.root / "data").mkdir()
        os.symlink(self.bad_outside(), self.words)
        problems = self.problems()
        self.assertEqual({(p.path, p.code) for p in problems}, {("data/words", "E04")})
        self.assert_not_followed(problems)
        # 先の無いリンクも「まだ無い」で通さない
        self.words.unlink()
        os.symlink(self.root / "nowhere", self.words)
        self.assertEqual({(p.path, p.code) for p in self.problems()}, {("data/words", "E04")})

    def test_data_directory_above_words(self):
        # data/words/ の上（data/）がリンク。--base の有無にかかわらず data を E04 にして、たどらない
        (self.outside / "words/b").mkdir(parents=True)
        w = bank()
        w["senses"][0]["tr"]["fr"]["gender"] = self.SECRET
        (self.outside / "words/b/bank.json").write_bytes(wl.canonicalize(w).encode())
        os.symlink(self.outside, self.root / "data")
        expected = {("data", "E04")}
        problems = self.problems()
        self.assertEqual({(p.path, p.code) for p in problems}, expected)
        self.assert_not_followed(problems)
        # 引数でリンクの下を指しても読まない
        for arg in [self.words, self.words / "b", self.words / "b/bank.json"]:
            problems = self.problems([arg])
            self.assertEqual({(p.path, p.code) for p in problems}, expected, arg)
            self.assert_not_followed(problems)
        r = self.cli("validate_words.py")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("data: E04:", r.stdout)
        self.assertIn("検査した語ファイル: 0 件", r.stdout)
        self.assertNotIn(str(self.outside), r.stdout)
        # --base でも同じ E04 を1回だけ出す（base に語ファイルがあっても D04 にしない）
        (self.root / "data").unlink()
        self.put(word("river"))
        self.git("init", "--quiet", "--initial-branch=main")
        self.commit_data("base")
        shutil.rmtree(self.root / "data")
        os.symlink(self.outside, self.root / "data")
        for args in [None, [self.words / "b/bank.json"]]:
            problems = self.problems(args, base="main")
            self.assertEqual([(p.path, p.code) for p in problems], [("data", "E04")], args)
            self.assert_not_followed(problems)

    def test_data_link_through_root_alias(self):
        # リポジトリの根をリンクを通る別の名前（alias）で渡し、引数も alias を通して書く。
        # 字面では data/ のリンクの下と分からなくても、リンクの先を読まない
        (self.outside / "words/b").mkdir(parents=True)
        w = bank()
        w["senses"][0]["tr"]["fr"]["gender"] = self.SECRET
        (self.outside / "words/b/bank.json").write_bytes(wl.canonicalize(w).encode())
        os.symlink(self.outside, self.root / "data")
        alias = self.root.parent / f"{self.root.name}-alias"
        os.symlink(self.root, alias)
        self.addCleanup(alias.unlink)
        for arg in [alias / "data/words/b/bank.json", alias / "data/words", alias / "data/words/b"]:
            problems = vw.run([arg], alias)[0]
            self.assertEqual({(p.path, p.code) for p in problems}, {("data", "E04")}, arg)
            self.assert_not_followed(problems)

    def test_arguments(self):
        self.bad_outside()
        (self.words / "b").mkdir(parents=True)
        os.symlink(self.outside / "barn.json", self.words / "b/bank.json")
        os.symlink(self.outside, self.words / "x")
        link_out = self.root / "elsewhere.json"
        os.symlink(self.outside / "barn.json", link_out)
        for arg, shown in [
            (self.words / "b/bank.json", "data/words/b/bank.json"),
            (self.words / "x", "data/words/x"),
            (link_out, "elsewhere.json"),
        ]:
            problems = self.problems([arg])
            self.assertEqual({(p.path, p.code) for p in problems}, {(shown, "E04")}, arg)
            self.assert_not_followed(problems)
        # data/words/ の中のディレクトリを引数にしたとき、その下のリンク（ファイルとディレクトリ）も
        self.put(word("bird"))
        os.symlink(self.outside, self.words / "b/sub")
        problems = self.problems([self.words / "b"])
        self.assertEqual(
            {(p.path, p.code) for p in problems},
            {("data/words/b/bank.json", "E04"), ("data/words/b/sub", "E04")},
        )
        self.assert_not_followed(problems)


class E05Test(RepoCase):
    def test_case_insensitive_collision(self):
        a = self.put(bank())
        b = self.root / "data/words/b/Bank.json"
        if b.exists():
            self.skipTest("大文字小文字を区別しないファイルシステム")
        b.write_bytes(a.read_bytes())
        found = [p for p in self.problems() if p.code == "E05"]
        self.assertEqual({p.path for p in found}, {"data/words/b/bank.json", "data/words/b/Bank.json"})

    def test_no_collision(self):
        self.put(bank())
        self.put(word("banks"))
        self.assertNotIn("E05", self.codes())


class SemanticTest(RepoCase):
    """E06〜E14。"""

    def two_senses(self) -> dict:
        w = word("bank")
        w["senses"].append(sense(2))
        w["next_id"] = 3
        return w

    def test_e06(self):
        self.assertNotIn("E06", self.check(self.two_senses()))
        w = self.two_senses()
        w["senses"][1]["id"] = 1
        self.assertIn("E06", self.check(w))

    def test_e07(self):
        self.assertNotIn("E07", self.check(self.two_senses()))
        w = self.two_senses()
        w["next_id"] = 2
        self.assertEqual(self.check(w), {"E07"})
        w = self.two_senses()
        w["retired"] = [{"id": 3}]
        self.assertIn("E07", self.check(w))

    def test_e08(self):
        w = self.two_senses()
        w["rep"] = 2
        self.assertNotIn("E08", self.check(w))
        w["rep"] = 5
        self.assertEqual(self.check(w), {"E08"})

    def test_e09(self):
        w = self.two_senses()
        w["next_id"] = 4
        w["retired"] = [{"id": 3}]
        self.assertNotIn("E09", self.check(w))
        w["retired"] = [{"id": 3}, {"id": 3}]
        self.assertIn("E09", self.check(w))
        w["retired"] = [{"id": 2}]
        self.assertIn("E09", self.check(w))

    def test_e10(self):
        w = self.two_senses()
        w["next_id"] = 4
        w["retired"] = [{"id": 3, "merged_into": 2}]
        self.assertNotIn("E10", self.check(w))
        w["retired"] = [{"id": 3, "merged_into": 7}]
        self.assertEqual(self.check(w), {"E10"})
        w["retired"] = [{"id": 3, "merged_into": 3}]
        self.assertIn("E10", self.check(w))

    def test_e11(self):
        self.assertNotIn("E11", self.check(word("facade", form="façade")))
        self.assertEqual(self.check(word("facade", form="Fassade")), {"E11"})
        self.assertEqual(self.check(word("smorgasbord", form="smørgåsbord")), {"E11"})
        self.assertEqual(self.check(word("soup", form="ſoup")), {"E11"})

    def test_e12(self):
        self.assertEqual(self.check(word("bank", gloss="A façade of a building")), set())
        w = word("bank", gloss=unicodedata.normalize("NFD", "A façade of a building"))
        # put() は正規形（NFC）で書くので、ここは NFD のまま書く
        self.put(rel="data/words/b/bank.json", raw=(json.dumps(w, ensure_ascii=False, indent=2) + "\n").encode())
        self.assertEqual(self.codes(), {"E12", "E03"})

    def test_e13(self):
        self.assertNotIn("E13", self.check(bank()))
        raw = wl.canonicalize(bank()).replace('"next_id": 2,', '"next_id": 2.0,')
        self.put(rel="data/words/b/bank.json", raw=raw.encode())
        self.assertEqual(self.codes(), {"E13", "E03"})
        raw = wl.canonicalize(bank()).replace('"rep": 1,', '"rep": 1e0,')
        self.put(rel="data/words/b/bank.json", raw=raw.encode())
        self.assertEqual(self.codes(), {"E13", "E03"})

    def test_bool_is_not_an_integer(self):
        raw = wl.canonicalize(bank()).replace('"rep": 1,', '"rep": true,')
        self.put(rel="data/words/b/bank.json", raw=raw.encode())
        self.assertIn("E02", self.codes())

    def test_e14(self):
        self.assertNotIn("E14", self.check(self.two_senses()))
        w = self.two_senses()
        w["senses"].reverse()
        self.put(rel="data/words/b/bank.json", raw=(json.dumps(w, ensure_ascii=False, indent=2) + "\n").encode())
        self.assertEqual(self.codes(), {"E14", "E03"})
        w = self.two_senses()
        w["next_id"] = 5
        w["retired"] = [{"id": 4}, {"id": 3}]
        self.put(rel="data/words/b/bank.json", raw=(json.dumps(w, ensure_ascii=False, indent=2) + "\n").encode())
        self.assertEqual(self.codes(), {"E14", "E03"})


class WarningTest(RepoCase):
    def test_w01(self):
        fr = lambda g: {"fr": {"word": "livre", "gender": g, "status": "filled"}}  # noqa: E731
        self.put(word("book", tr=fr("m")))
        self.put(word("volume", tr=fr("m")))
        self.assertNotIn("W01", self.codes())
        self.put(word("pound", tr=fr("f")))
        found = [p for p in self.problems() if p.code == "W01"]
        self.assertEqual(len(found), 1)
        self.assertIn("book#1", found[0].message)
        self.assertIn("pound#1", found[0].message)

    def test_w01_plural_only_counts_as_pl(self):
        self.put(word("cost", tr={"de": {"word": "Kosten", "plural_only": True, "status": "legacy"}}))
        self.put(word("expense", tr={"de": {"word": "Kosten", "gender": "f", "status": "legacy"}}))
        (p,) = [p for p in self.problems() if p.code == "W01"]
        self.assertIn("pl（cost#1）", p.message)

    def test_w01_reports_first_file_by_name(self):
        # 名前が一番前の apple は m、ほかは f。性の順（f が先）の最初でも、名前の最後でもなく apple に出す
        fr = lambda g: {"fr": {"word": "livre", "gender": g, "status": "filled"}}  # noqa: E731
        self.put(word("pound", tr=fr("f")))
        self.put(word("apple", tr=fr("m")))
        self.put(word("zebra", tr=fr("f")))
        (p,) = [p for p in self.problems() if p.code == "W01"]
        self.assertEqual(p.path, "data/words/a/apple.json")
        self.assertIn("f（pound#1・zebra#1）", p.message)
        self.assertIn("m（apple#1）", p.message)

    def test_w01_all_gender_languages(self):
        words = {"es": "banco", "it": "banca", "pt": "banco", "ru": "ключ", "ar": "عين", "hi": "बाल"}
        for lang, w in words.items():
            with self.subTest(lang=lang):
                self.tearDown()
                self.setUp()
                self.put(word("book", tr={lang: {"word": w, "gender": "m", "status": "filled"}}))
                self.put(word("pound", tr={lang: {"word": w, "gender": "f", "status": "filled"}}))
                found = [p for p in self.problems() if p.code == "W01"]
                self.assertEqual(len(found), 1)
                self.assertIn(f"{lang} の訳語", found[0].message)

    def test_w01_not_for_ja_zh(self):
        self.put(word("book", tr={"ja": {"word": "本", "status": "filled"}}))
        self.put(word("pound", tr={"ja": {"word": "本", "status": "filled"}}))
        self.assertNotIn("W01", self.codes())

    def test_w01_not_across_languages(self):
        self.put(word("book", tr={"fr": {"word": "livre", "gender": "m", "status": "filled"}}))
        self.put(word("pound", tr={"es": {"word": "livre", "gender": "f", "status": "filled"}}))
        self.assertNotIn("W01", self.codes())

    def test_w02(self):
        for ex in ["The bank opens at nine.", "Two banks merged.", "The bank's vault.", "Both banks' vaults."]:
            self.assertNotIn("W02", self.check(word("bank", example_en=ex)), ex)
        self.assertIn("W02", self.check(word("bank", example_en="The banking sector grew.")))
        self.assertIn("W02", self.check(word("mouse", example_en="Two mice ran away.")))

    def test_w02_form_and_right_quote(self):
        self.assertNotIn("W02", self.check(word("oclock", form="o’clock", example_en="It is five o'clock.")))
        self.assertNotIn("W02", self.check(word("oclock", form="o'clock", example_en="It is five o’clock.")))
        self.assertNotIn("W02", self.check(word("facade", form="façade", example_en="The façade was white.")))

    def test_w02_form_ending_with_apostrophe(self):
        # 後ろの境界を \b でなく (?!\w) にした理由の例。form が単語の中にもアポストロフィを持つので en（rocknrollin）は
        # 例文に当たらず、form だけが頼り。form の最後の ' の後ろは空白で、\b ならここで当たらない
        w = word("rocknrollin", form="rock'n'rollin'", example_en="They were rock'n'rollin' all night.")
        self.assertNotIn("W02", self.check(w))
        w = word("rocknrollin", form="rock'n'rollin'", example_en="They were rock'n'rolling all night.")
        self.assertIn("W02", self.check(w))

    def test_w03(self):
        self.assertNotIn("W03", self.check(word("bank", gloss="A financial institution")))
        self.assertNotIn("W03", self.check(word("bank", gloss="An institution for banking")))
        self.assertIn("W03", self.check(word("bank", gloss="A bank for money")))
        self.assertIn("W03", self.check(word("oclock", form="o'clock", gloss="Of the o’clock kind")))

    def test_w03_form_ending_with_apostrophe(self):
        # (?!\w) でないと当たらない形（test_w02_form_ending_with_apostrophe と同じ理由）
        self.assertNotIn("W03", self.check(word("rocknrollin", form="rock'n'rollin'", gloss="Dancing to rock music")))
        self.assertIn("W03", self.check(word("rocknrollin", form="rock'n'rollin'", gloss="Dancing rock'n'rollin' all night")))

    def test_w04(self):
        ok = {
            "fr": {"word": "œuvre d'art", "gender": "f", "status": "filled"},
            "de": {"word": "Straße", "gender": "f", "status": "filled"},
            "ru": {"word": "йогурт", "gender": "m", "status": "filled"},
            "ar": {"word": "ديك رومي", "gender": "m", "status": "filled"},
            "hi": {"word": "क्‍ष‌क", "gender": "m", "status": "filled"},
            "ja": {"word": "ヶ月・々ー", "status": "filled"},
            "zh": {"word": "银行·外立面", "status": "filled"},
        }
        self.assertNotIn("W04", self.check(word("bank", tr=ok)))
        for lang, entry in [
            ("ru", {"word": "bulgogi", "gender": "m", "status": "legacy"}),
            ("fr", {"word": "банк", "gender": "f", "status": "filled"}),
            ("fr", {"word": "chose2", "gender": "f", "status": "filled"}),
            ("ja", {"word": "bank", "status": "filled"}),
            ("zh", {"word": "ぎんこう", "status": "filled"}),
            ("hi", {"word": "बैंक।", "gender": "m", "status": "filled"}),
            # 中黒は ja・zh だけ
            ("fr", {"word": "porte・fenêtre", "gender": "f", "status": "filled"}),
            ("fr", {"word": "porte·fenêtre", "gender": "f", "status": "filled"}),
            ("de", {"word": "Bank・Haus", "gender": "f", "status": "filled"}),
            ("de", {"word": "Bank·Haus", "gender": "f", "status": "filled"}),
        ]:
            self.assertIn("W04", self.check(word("bank", tr={lang: entry})), (lang, entry))

    def test_w04_allowed_marks(self):
        for lang, w in [
            ("fr", "aujourd’hui"),  # ’（U+2019）
            ("it", "x\u0300"),  # 合成済みの形が無いアクセント記号（U+0300。NFC でもそのまま）
            ("ar", "كِتَاب"),  # 母音記号（ハラカート）
            ("ar", "كـتاب"),  # タトウィール
        ]:
            with self.subTest(lang=lang, word=w):
                self.assertEqual(unicodedata.normalize("NFC", w), w)
                entry = {"word": w, "gender": "m", "status": "filled"}
                self.assertNotIn("W04", self.check(word("bank", tr={lang: entry})))

    def test_w05(self):
        self.assertNotIn("W05", self.check(word("people", tr={"de": {"word": "Leute", "plural_only": True, "status": "legacy"}})))
        self.assertNotIn("W05", self.check(word("funeral", tr={"fr": {"word": "funérailles", "gender": "f", "plural_only": True, "status": "filled"}})))
        self.assertEqual(
            self.check(word("people", tr={"de": {"word": "Leute", "gender": "n", "plural_only": True, "status": "legacy"}})),
            {"W05"},
        )

    def test_w06(self):
        w = word("bank", gloss="A financial institution")
        w["draft_senses"] = ["the land alongside a river"]
        self.assertNotIn("W06", self.check(w))
        w["draft_senses"] = ["A financial institution"]
        self.assertEqual(self.check(w), {"W06"})

    def test_w07(self):
        filled = {"fr": {"word": "dinde", "gender": "f", "status": "filled"}}
        legacy = {"fr": {"word": "dinde", "gender": "f", "status": "legacy"}}
        self.assertNotIn("W07", self.check(word("turkey", tr=legacy)))
        self.assertNotIn("W07", self.check(word("turkey", form="Turkey", tr=filled)))
        self.assertEqual(self.check(word("turkey", form="Turkey", tr=legacy)), {"W07"})


class OutputOrderTest(RepoCase):
    def test_sorted_by_path_then_code(self):
        # 検査の順（ファイルごとの検査 → W01 の横断）のままだと apple の W01 が最後に来る。パス → 番号の順に並べる
        fr = lambda g: {"fr": {"word": "livre", "gender": g, "status": "filled"}}  # noqa: E731
        apple = word("apple", tr=fr("m"))
        apple["rep"] = 9  # E08
        self.put(apple)
        self.put(word("pound", gloss="A pound of things", tr=fr("f")))  # W03
        nfd = word("cat", gloss=unicodedata.normalize("NFD", "A façade of a house"))
        self.put(rel="data/words/c/cat.json", raw=(json.dumps(nfd, ensure_ascii=False, indent=2) + "\n").encode())  # E12・E03
        got = [(p.path, p.code) for p in self.problems()]
        self.assertEqual(got, [
            ("data/words/a/apple.json", "E08"),
            ("data/words/a/apple.json", "W01"),
            ("data/words/c/cat.json", "E03"),
            ("data/words/c/cat.json", "E12"),
            ("data/words/p/pound.json", "W03"),
        ])
        lines = [line for line in self.cli("validate_words.py").stdout.splitlines() if ": E" in line or ": W" in line]
        self.assertEqual([tuple(line.split(": ")[:2]) for line in lines], got)


class BaseCompareTest(RepoCase):
    """D01〜D04（--base）。一時ディレクトリに git のリポジトリを作る。"""

    def setUp(self):
        super().setUp()
        self.git("init", "--quiet", "--initial-branch=main")
        w = word("bank")
        w["senses"].append(sense(2))
        w["next_id"] = 3
        self.base_word = w
        self.put(w)
        self.put(word("river"))
        self.commit_data("base")
        self.git("checkout", "--quiet", "-b", "feature")

    def edit(self, change) -> set[str]:
        w = json.loads(json.dumps(self.base_word))
        change(w)
        self.put(w)
        return self.codes(base="main")

    def test_unchanged(self):
        self.assertEqual(self.codes(base="main"), set())

    def test_d01(self):
        def retire(w):
            w["senses"].pop()
            w["retired"] = [{"id": 2, "merged_into": 1}]
        self.assertEqual(self.edit(retire), set())
        self.assertEqual(self.edit(lambda w: w["senses"].pop()), {"D01"})

    def test_d01_sees_uncommitted_and_committed_changes(self):
        self.edit(lambda w: w["senses"].pop())
        self.commit_data("drop")
        self.assertEqual(self.codes(base="main"), {"D01"})

    def test_d02(self):
        def retire(w):
            w["senses"].pop()
            w["retired"] = [{"id": 2}]
        self.edit(retire)
        self.commit_data("retire")
        self.git("branch", "--quiet", "-f", "main", "HEAD")
        self.assertEqual(self.codes(base="main"), set())
        self.assertEqual(self.edit(lambda w: None), {"D02"})  # retired にあった 2 を senses に戻した
        def drop(w):
            w["senses"].pop()
        self.assertEqual(self.edit(drop), {"D01", "D02"})  # retired の記録ごと消した

    def test_d03(self):
        self.assertEqual(self.edit(lambda w: w.__setitem__("next_id", 4)), set())
        self.put(self.base_word)
        self.commit_data("same")
        w = json.loads(json.dumps(self.base_word))
        w["next_id"] = 4
        self.put(w)
        self.commit_data("up")
        self.git("branch", "--quiet", "-f", "main", "HEAD")
        self.assertEqual(self.edit(lambda w: None), {"D03"})  # 4 → 3

    def test_d04_delete_and_rename(self):
        (self.words / "r/river.json").unlink()
        self.assertEqual(self.codes(base="main"), {"D04"})
        self.put(word("rivers"))
        found = {(p.path, p.code) for p in self.problems(base="main")}
        self.assertEqual(found, {("data/words/r/river.json", "D04")})

    def test_d04_all_word_files_deleted(self):
        # data/words/ ごと消した PR。CI はこの形でも --base の検査を動かす
        shutil.rmtree(self.words)
        self.assertEqual(
            {(p.path, p.code) for p in self.problems(base="main")},
            {("data/words/b/bank.json", "D04"), ("data/words/r/river.json", "D04")},
        )
        r = self.cli("validate_words.py", "--base", "main")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("data/words/b/bank.json: D04:", r.stdout)
        self.assertIn("base にはあった語ファイル 2 件が消えている", r.stdout)
        self.assertNotIn("PR 3 の移行で作る", r.stdout)
        self.commit_data("delete all")
        r = self.cli("validate_words.py", "--base", "main")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)

    def test_no_words_on_either_side_passes(self):
        self.git("checkout", "--quiet", "--orphan", "empty")
        self.git("read-tree", "--empty")  # 索引を空にする（何にも当たらないかもしれないパスを渡さない）
        shutil.rmtree(self.words)
        self.git("commit", "--quiet", "--allow-empty", "-m", "empty")
        self.git("checkout", "--quiet", "-b", "pr")
        r = self.cli("validate_words.py", "--base", "empty")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("data/words/ がまだ無い（PR 3 の移行で作る）", r.stdout)

    def test_explicit_paths_still_report_unreadable_head_file(self):
        # 引数でファイルを絞っても、読めず比べられない head のファイルを黙って飛ばさない
        (self.words / "b/bank.json").write_bytes(b'{"en": "bank",}\n')
        river = self.words / "r/river.json"
        problems = self.problems([river], base="main")
        self.assertEqual({(p.path, p.code) for p in problems}, {("data/words/b/bank.json", "E01")})
        self.assertIn("D01〜D03 を確かめていない", problems[0].message)
        # 通常の検査が同じファイルに E01 を出すときは、二重に出さない
        found = [p for p in self.problems(base="main") if p.code == "E01"]
        self.assertEqual(len(found), 1)

    def test_symlink_in_head_is_not_compared(self):
        w = json.loads(json.dumps(self.base_word))
        w["senses"].pop()  # 読めば D01
        outside = self.root / "outside.json"
        outside.write_bytes(wl.canonicalize(w).encode())
        (self.words / "b/bank.json").unlink()
        os.symlink(outside, self.words / "b/bank.json")
        found = {(p.path, p.code) for p in self.problems(base="main")}
        self.assertEqual(found, {("data/words/b/bank.json", "E04")})
        found = {(p.path, p.code) for p in self.problems([self.words / "r/river.json"], base="main")}
        self.assertEqual(found, {("data/words/b/bank.json", "E04")})

    def test_symlink_in_base_is_skipped(self):
        # base のシンボリックリンク（mode 120000）は読まず比べない。head で消えても D04・E01 にしない。
        # リンクの先の文字列を JSON として読めるものにして、飛ばさなければ D04 になる形にする
        (self.words / "l").mkdir()
        try:
            os.symlink('{"en":"lake"}', self.words / "l/lake.json")
        except (OSError, NotImplementedError):
            self.skipTest("シンボリックリンクを作れない")
        os.symlink("../r/river.json", self.words / "l/loch.json")
        os.symlink(self.root / "nowhere.json", self.words / "l/lagoon.json")  # 先の無いリンクも
        self.commit_data("links on main")
        self.assertEqual(self.git("ls-tree", "HEAD", "data/words/l/lake.json").split()[0], "120000")
        self.git("branch", "--quiet", "-f", "main", "HEAD")
        shutil.rmtree(self.words / "l")
        self.assertEqual(self.problems(base="main"), [])
        self.commit_data("remove links")
        self.assertEqual(self.problems(base="main"), [])
        self.assertEqual(self.problems([self.words / "b/bank.json"], base="main"), [])

    def test_d04_ignores_files_added_on_base_after_branching(self):
        self.git("checkout", "--quiet", "main")
        self.put(word("lake"))
        self.commit_data("lake on main")
        self.git("checkout", "--quiet", "feature")
        self.assertFalse((self.words / "l/lake.json").exists())
        self.assertEqual(self.codes(base="main"), set())

    def test_unknown_ref_cannot_run(self):
        with self.assertRaises(vw.CannotRun):
            self.codes(base="no-such-branch")
        r = self.cli("validate_words.py", "--base", "no-such-branch")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("見つからない", r.stdout)

    def shallow_clone(self, depth: int) -> Path:
        """main と feature が分かれた履歴の、浅い clone（両方のブランチ）を作る。"""
        self.put(word("lake"))
        self.commit_data("feature")
        self.git("checkout", "--quiet", "main")
        self.put(word("pond"))
        self.commit_data("main")
        self.git("checkout", "--quiet", "feature")
        clone = self.root / "clone"
        self.git("clone", "--quiet", "--no-single-branch", "--branch", "feature", "--depth", str(depth),
                 f"file://{self.root}", str(clone))
        self.assertEqual(self.git("rev-parse", "--is-shallow-repository", cwd=clone).strip(), "true")
        return clone

    def assert_shallow_refused(self, clone: Path, ref: str):
        r = run_cli(clone, "validate_words.py", "--base", ref)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("浅い clone", r.stdout)
        self.assertIn("fetch-depth: 0", r.stdout)

    def test_shallow_clone_ref_not_found(self):
        clone = self.shallow_clone(1)
        self.assert_shallow_refused(clone, "HEAD~1")

    def test_shallow_clone_merge_base_not_found(self):
        clone = self.shallow_clone(1)
        r = subprocess.run(["git", "-C", str(clone), "merge-base", "origin/main", "HEAD"], capture_output=True)
        self.assertNotEqual(r.returncode, 0)  # 参照はあるが、共通の祖先は切られている
        self.assert_shallow_refused(clone, "origin/main")

    def test_shallow_clone_refused_even_if_merge_base_found(self):
        # 浅い clone では、見つかった merge-base も切られた履歴の上のものなので信用しない
        clone = self.shallow_clone(2)
        r = subprocess.run(["git", "-C", str(clone), "merge-base", "origin/main", "HEAD"], capture_output=True)
        self.assertEqual(r.returncode, 0)
        self.assert_shallow_refused(clone, "origin/main")

    def test_unrelated_histories_cannot_run(self):
        self.git("checkout", "--quiet", "--orphan", "other")
        self.git("commit", "--quiet", "--allow-empty", "-m", "other")
        self.git("checkout", "--quiet", "feature")
        r = self.cli("validate_words.py", "--base", "other")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("merge-base", r.stdout)

    def test_cli_reports_d_errors(self):
        (self.words / "r/river.json").unlink()
        r = self.cli("validate_words.py", "--base", "main")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("data/words/r/river.json: D04:", r.stdout)
        self.assertIn("merge-base", r.stdout)


class CliTest(RepoCase):
    def test_missing_words_directory_passes(self):
        r = self.cli("validate_words.py")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("data/words/ がまだ無い", r.stdout)

    def test_error_exit_code_and_summary(self):
        w = bank()
        w["rep"] = 9
        self.put(w)
        r = self.cli("validate_words.py")
        self.assertEqual(r.returncode, 1)
        self.assertIn("data/words/b/bank.json: E08:", r.stdout)
        self.assertIn("エラー: 1 件（E08 1）", r.stdout)
        self.assertIn("結果: FAIL", r.stdout)

    def test_warnings_fail_only_with_strict(self):
        self.put(word("bank", gloss="A bank for money"))
        r = self.cli("validate_words.py")
        self.assertEqual(r.returncode, 0)
        self.assertIn("警告: 1 件（W03 1）", r.stdout)
        self.assertEqual(self.cli("validate_words.py", "--strict").returncode, 1)

    def test_missing_path_cannot_run(self):
        r = self.cli("validate_words.py", str(self.root / "nope"))
        self.assertEqual(r.returncode, 2)

    def test_scripts_write_no_bytecode(self):
        # PYTHONDONTWRITEBYTECODE なしで動かしても scripts/ の .pyc を作らない（書くなら PYTHONPYCACHEPREFIX の下に出る。
        # 標準ライブラリの .pyc は設定より前に読むのでそこに出ることがあり、見ない）
        self.put(bank())
        prefix = self.root / "pyc"
        env = {k: v for k, v in os.environ.items() if k != "PYTHONDONTWRITEBYTECODE"}
        env["PYTHONPYCACHEPREFIX"] = str(prefix)
        for script in ["validate_words.py", "fmt.py"]:
            r = subprocess.run([sys.executable, str(SCRIPTS / script), "--root", str(self.root)],
                               capture_output=True, text=True, env=env)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = subprocess.run([sys.executable, str(SCRIPTS / "check_schema_examples.py")],
                           capture_output=True, text=True, env=env)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(sorted(prefix.rglob("wordlib*.pyc")), [])
