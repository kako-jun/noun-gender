"""scripts/migrate_from_csv.py のテスト（docs/data-model.md 7章）。小さな CSV を一時ディレクトリに作って移行する。"""

import json

from support import EXAMPLES, RepoCase, run_cli, wl

import migrate_from_csv as mig

# 旧 CSV の行（bank・America・people は data/schema/examples/ と同じ語ファイルになる。7.3）
BANK = (
    "bank",
    "A financial establishment that uses money deposited by customers for investment; the land alongside a river",
    "The local bank offers competitive interest rates on savings accounts and home mortgages.",
    {"fr": ("banque", "f"), "de": ("Bank", "f"), "es": ("banco", "m"), "it": ("banca", "f"),
     "pt": ("banco", "m"), "ru": ("банк", "m"), "ar": ("بنك", "m"), "hi": ("बैंक", "m")},
)
AMERICA = (
    "America",
    "A landmass comprising North and South continents; commonly used to refer to the United States",
    "America encompasses diverse landscapes ranging from arctic tundra to tropical beaches across vast distances.",
    {"fr": ("Amérique", "f"), "de": ("Amerika", "n"), "es": ("América", "f"), "it": ("America", "f"),
     "pt": ("América", "f"), "ru": ("Америка", "f"), "ar": ("أمريكا", "f"), "hi": ("अमेरिका", "m")},
)
PEOPLE = (
    "people",
    "Human beings in general or considered collectively as a group or community",
    "The local people welcomed visiting tourists warmly to their small coastal community yesterday.",
    {"fr": ("peuple", "m"), "de": ("Leute", "pl"), "es": ("gente", "f"), "it": ("gente", "f"),
     "pt": ("povo", "m"), "ru": ("люди", "m"), "ar": ("ناس", "m"), "hi": ("लोग", "m")},
)
DEFAULT_TR = {"fr": ("chose", "f"), "de": ("Ding", "n"), "es": ("cosa", "f"), "it": ("cosa", "f"),
              "pt": ("coisa", "f"), "ru": ("вещь", "f"), "ar": ("شيء", "m"), "hi": ("चीज", "f")}


def entry(en, meaning="A thing used in tests", example="", **tr):
    """words.csv の1行と8言語の訳。tr で言語ごとに (訳語, gender) を変える（None ならその言語の行を作らない）。"""
    return (en, meaning, example, {**DEFAULT_TR, **tr})


class MigrateCase(RepoCase):
    def setUp(self):
        super().setUp()
        self.src = self.root / "old"
        self.src.mkdir()

    def write(self, *entries, words_extra: str = "", tr_extra: dict[str, str] | None = None) -> None:
        """旧 CSV を書く。words_extra・tr_extra は各ファイルの末尾にそのまま足す行。"""
        lines = ["en\tmeaning_en\texample_en"] + [f"{en}\t{m}\t{ex}" for en, m, ex, _ in entries]
        (self.src / "words.csv").write_text("\n".join(lines) + "\n" + words_extra, encoding="utf-8", newline="")
        for lang in wl.GENDER_LANGS:
            rows = ["en\ttranslation\tgender\tmeaning_translation"]
            for en, _m, _ex, tr in entries:
                if tr.get(lang) is not None:
                    w, g = tr[lang]
                    rows.append(f"{en}\t{w}\t{g}\t")
            extra = (tr_extra or {}).get(lang, "")
            (self.src / f"translations_{lang}.csv").write_text("\n".join(rows) + "\n" + extra, encoding="utf-8", newline="")

    def migrate(self) -> tuple[int, list[str]]:
        out: list[str] = []
        code = mig.migrate(self.src, self.root, out=out.append)
        return code, out

    def ok(self, *entries) -> dict[str, dict]:
        """移行して成功を確かめ、{slug: 語} を返す。"""
        self.write(*entries)
        code, out = self.migrate()
        self.assertEqual(code, 0, "\n".join(out))
        return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.words.glob("*/*.json"))}

    def sense(self, *entries) -> dict:
        words = self.ok(*entries)
        self.assertEqual(len(words), 1)
        return next(iter(words.values()))["senses"][0]

    def fails(self, *entries, expect: str, **extra) -> list[str]:
        """移行が止まり、expect を含む行が出て、data/words/ も一時ディレクトリも残らないことを確かめる。"""
        self.write(*entries, **extra)
        code, out = self.migrate()
        self.assertEqual(code, 1, "\n".join(out))
        self.assertTrue(any(expect in line for line in out), "\n".join(out))
        self.assertFalse(self.words.exists())
        data = self.root / "data"
        self.assertEqual(sorted(data.iterdir()) if data.exists() else [], [])
        return out


class ExamplesTest(MigrateCase):
    def test_bank_america_people_match_examples_byte_for_byte(self):
        self.write(BANK, AMERICA, PEOPLE)
        code, out = self.migrate()
        self.assertEqual(code, 0, "\n".join(out))
        for name in ["bank", "america", "people"]:
            got = (self.words / name[0] / f"{name}.json").read_bytes()
            self.assertEqual(got, (EXAMPLES / f"{name}.json").read_bytes(), name)
        self.assertEqual(sorted(p.relative_to(self.words).as_posix() for p in self.words.rglob("*") if p.is_file()),
                         ["a/america.json", "b/bank.json", "p/people.json"])
        self.assertIn("data/words/ に語ファイルを 3 件作った", out)
        self.assertIn("検査（scripts/validate.py）: エラー 0 件、警告 W07 1", out)

    def test_cli(self):
        self.write(BANK)
        r = run_cli(self.root, "migrate_from_csv.py", "--src", str(self.src))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue((self.words / "b/bank.json").is_file())
        # 2回目は data/words/ があるので止める（上書きしない）
        r = run_cli(self.root, "migrate_from_csv.py", "--src", str(self.src))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("がもうある", r.stdout)


class EnumerationTest(MigrateCase):
    """7.2 の 3.: 羅列型（末尾が .・部分が3つ以上・60文字未満か全部の部分が30文字以下）なら draft_senses は空。"""

    def drafts(self, meaning: str) -> list[str]:
        return self.ok(entry("thing", meaning))["thing"]["draft_senses"]

    def test_short_enumeration(self):
        self.assertTrue(mig.is_enumeration("Green vegetable; tree-like vegetable; healthy vegetable; cabbage family."))
        self.assertEqual(self.drafts("Green vegetable; tree-like vegetable; healthy vegetable; cabbage family."), [])

    def test_needs_final_period(self):
        self.assertEqual(self.drafts("Green vegetable; tree-like vegetable; healthy vegetable"),
                         ["tree-like vegetable", "healthy vegetable"])

    def test_needs_three_parts(self):
        self.assertFalse(mig.is_enumeration("Green vegetable; tree-like vegetable."))
        self.assertEqual(self.drafts("Green vegetable; tree-like vegetable."), ["tree-like vegetable"])

    def test_long_but_all_parts_short(self):
        m = "A" * 30 + "; " + "B" * 30 + "; " + "C" * 29 + "."  # 95文字、最後の部分は . を含めて30文字
        self.assertGreaterEqual(len(m), 60)
        self.assertTrue(mig.is_enumeration(m))

    def test_long_with_a_long_part(self):
        m = "A" * 31 + "; " + "B" * 20 + "; " + "C" * 20 + "."  # 31文字の部分がある
        self.assertFalse(mig.is_enumeration(m))
        self.assertEqual(self.drafts(m), ["B" * 20, "C" * 20])

    def test_last_part_counts_its_period(self):
        m = "A" * 20 + "; " + "B" * 20 + "; " + "C" * 30 + "."  # 最後の部分は . を含めて31文字
        self.assertGreaterEqual(len(m), 60)
        self.assertFalse(mig.is_enumeration(m))

    def test_exactly_60_characters_is_not_short(self):
        m = "A" * 31 + "; " + "B" * 10 + "; " + "C" * 14 + "."
        self.assertEqual(len(m), 60)
        self.assertFalse(mig.is_enumeration(m))
        self.assertTrue(mig.is_enumeration(m[1:]))  # 59文字なら羅列型


class GlossAndDraftTest(MigrateCase):
    def test_final_period_removed_and_parts_stripped(self):
        w = self.ok(entry("thing", "  A long first meaning that is not short at all;   second meaning ; third one.  "))["thing"]
        self.assertEqual(w["senses"][0]["gloss_en"], "A long first meaning that is not short at all")
        self.assertEqual(w["draft_senses"], ["second meaning", "third one"])

    def test_etc_keeps_its_period(self):
        self.assertEqual(mig.split_meaning("Tools, nails, etc."), ["Tools, nails, etc."])
        s = self.sense(entry("thing", "Small things such as nails, screws, etc."))
        self.assertEqual(s["gloss_en"], "Small things such as nails, screws, etc.")

    def test_drafts_drop_empty_gloss_and_repeats_and_keep_case(self):
        w = self.ok(entry("thing", "A thing used in tests; ; A thing used in tests; Other Meaning; other meaning; Other Meaning"))["thing"]
        self.assertEqual(w["draft_senses"], ["Other Meaning", "other meaning"])

    def test_verb_drafts_are_kept(self):
        w = self.ok(entry("thing", "A thing used in tests; to do the thing"))["thing"]
        self.assertEqual(w["draft_senses"], ["to do the thing"])

    def test_split_needs_semicolon_and_space(self):
        w = self.ok(entry("thing", "A thing;used in tests"))["thing"]
        self.assertEqual((w["senses"][0]["gloss_en"], w["draft_senses"]), ("A thing;used in tests", []))

    def test_word_shape(self):
        w = self.ok(entry("ice cream", "A frozen dessert made from cream"))["ice_cream"]
        self.assertEqual(list(w), ["en", "rep", "next_id", "senses", "draft_senses", "retired"])
        self.assertEqual((w["en"], w["rep"], w["next_id"], w["retired"]), ("ice cream", 1, 2, []))
        self.assertEqual(list(w["senses"][0]), ["id", "gloss_en", "tr"])
        self.assertTrue((self.words / "i/ice_cream.json").is_file())


class FormTest(MigrateCase):
    def test_capitalized_word_gets_form(self):
        words = self.ok(entry("Turkey", "Large bird; country in Asia/Europe; poultry; Thanksgiving food."), entry("e-Mail"))
        self.assertEqual(words["turkey"]["en"], "turkey")
        self.assertEqual(words["turkey"]["senses"][0]["form"], "Turkey")
        self.assertEqual(words["turkey"]["draft_senses"], [])  # 羅列型
        self.assertEqual(words["e-mail"]["senses"][0]["form"], "e-Mail")

    def test_lowercase_word_has_no_form(self):
        self.assertNotIn("form", self.sense(entry("bank")))


class TranslationTest(MigrateCase):
    def test_all_legacy_and_no_ja_zh(self):
        tr = self.sense(entry("thing"))["tr"]
        self.assertEqual(list(tr), wl.GENDER_LANGS)
        self.assertEqual({t["status"] for t in tr.values()}, {"legacy"})
        self.assertEqual(tr["de"], {"word": "Ding", "gender": "n", "status": "legacy"})

    def test_plural_only_for_de_ru(self):
        tr = self.sense(entry("funeral", de=("Bestattung", "f"), ru=("похороны", "pl")))["tr"]
        self.assertEqual(tr["ru"], {"word": "похороны", "plural_only": True, "status": "legacy"})
        self.assertEqual(tr["de"], {"word": "Bestattung", "gender": "f", "status": "legacy"})

    def test_neuter_for_ru(self):
        tr = self.sense(entry("window", ru=("окно", "n")))["tr"]
        self.assertEqual(tr["ru"]["gender"], "n")

    def test_word_is_stripped_and_empty_word_dropped(self):
        tr = self.sense(entry("thing", fr=("  chose ", "f"), es=("   ", "f"), it=("", "")))["tr"]
        self.assertEqual(tr["fr"]["word"], "chose")
        self.assertNotIn("es", tr)
        self.assertNotIn("it", tr)

    def test_bad_genders_stop(self):
        for lang, g in [("fr", "n"), ("es", "pl"), ("de", "x"), ("ru", ""), ("hi", " m"), ("ar", "M"), ("it", "mf")]:
            with self.subTest(lang=lang, gender=g):
                self.tearDown()
                self.setUp()
                self.fails(entry("thing", **{lang: ("mot", g)}), expect=f"の gender {g!r} は {lang} では移せない")


class ExampleTest(MigrateCase):
    def example(self, en: str, ex: str):
        return self.sense(entry(en, example=ex)).get("example_en")

    def test_kept(self):
        for en, ex in [
            ("bank", "The bank is open."),
            ("bank", "  Two BANKS merged.  "),
            ("bank", "The bank's lobby."),
            ("bus", "Two buses arrived."),
            ("bank", "The banks' owners."),
            ("e-mail", "Send an e-mail now."),
        ]:
            with self.subTest(ex=ex):
                self.tearDown()
                self.setUp()
                self.assertEqual(self.example(en, ex), ex.strip())

    def test_dropped(self):
        for en, ex in [
            ("chemist", "She studies chemistry."),
            ("yes", "I came yesterday."),
            ("bee", "A honeybee flew by."),
            ("mouse", "Three mice ran."),
            ("bank", "A financial establishment that uses money."),
            ("bank", ""),
            ("e-mail", "Send an email now."),
        ]:
            with self.subTest(ex=ex):
                self.tearDown()
                self.setUp()
                self.assertIsNone(self.example(en, ex))

    def test_matches_lowercased_en_for_capitalized_word(self):
        self.assertEqual(self.example("America", "Visit america soon."), "Visit america soon.")


class StopTest(MigrateCase):
    """7.1 と 7.2 のエラー: ファイルを1つも書かずに止める。"""

    def test_carriage_return(self):
        self.write(entry("thing"))
        p = self.src / "translations_fr.csv"
        p.write_bytes(p.read_bytes().replace(b"\n", b"\r\n"))
        code, out = self.migrate()
        self.assertEqual(code, 1)
        self.assertIn("translations_fr.csv: \\r を 2 個含む（改行は LF だけ）", out)
        self.assertFalse(self.words.exists())

    def test_header(self):
        self.write(entry("thing"))
        p = self.src / "words.csv"
        p.write_text(p.read_text(encoding="utf-8").replace("example_en", "example"), encoding="utf-8")
        code, out = self.migrate()
        self.assertEqual(code, 1)
        self.assertTrue(any(line.startswith("words.csv:1: 見出し行が") for line in out), out)
        self.assertFalse(self.words.exists())

    def test_translation_file_missing_reports_once(self):
        self.write(entry("thing"), entry("other"))
        (self.src / "translations_hi.csv").unlink()
        code, out = self.migrate()
        self.assertEqual(code, 1)
        hi = [line for line in out if "translations_hi.csv" in line]
        self.assertEqual(len(hi), 1, out)  # 語ごとの「行が無い」を出さない
        self.assertTrue(hi[0].startswith("translations_hi.csv: 読めない:"), hi)
        self.assertFalse(self.words.exists())

    def test_column_count(self):
        self.fails(entry("thing"), words_extra="broken\tonly two\n", expect="words.csv:3: 欄の数が 2 で、見出し行の 3 と違う")

    def test_column_count_in_translations(self):
        self.fails(entry("thing"), tr_extra={"pt": "thing\tcoisa\tf\n"}, expect="translations_pt.csv:3: 欄の数が 3 で、見出し行の 4 と違う")

    def test_duplicate_in_words(self):
        self.fails(entry("thing"), entry("thing"), expect="words.csv: en 'thing' の行が 2 個ある（2, 3 行目）")

    def test_duplicate_in_translations(self):
        self.fails(entry("thing"), tr_extra={"it": "thing\tcosa\tf\t\n"}, expect="translations_it.csv: en 'thing' の行が 2 個ある（2, 3 行目）")

    def test_missing_translation_row(self):
        self.fails(entry("thing", ar=None), expect="words.csv:2: en 'thing' の行が translations_ar.csv に無い")

    def test_orphan_translation_row(self):
        self.fails(entry("thing"), tr_extra={"es": "ghost\tfantasma\tm\t\n"}, expect="translations_es.csv:3: en 'ghost' が words.csv に無い")

    def test_join_is_exact_match(self):
        # 大文字小文字と前後の空白を区別してつなぐ
        self.write(entry("thing"))
        p = self.src / "translations_de.csv"
        p.write_text(p.read_text(encoding="utf-8").replace("thing\t", "Thing\t"), encoding="utf-8")
        code, out = self.migrate()
        self.assertEqual(code, 1)
        self.assertIn("words.csv:2: en 'thing' の行が translations_de.csv に無い", out)
        self.assertIn("translations_de.csv:2: en 'Thing' が words.csv に無い", out)

    def test_en_not_ascii_word(self):
        for en in ["café", "o'clock", "ice  cream", " thing", "thing-", "ice_cream"]:
            with self.subTest(en=en):
                self.tearDown()
                self.setUp()
                self.fails(entry(en), expect="が見出し語の形")

    def test_windows_reserved_name(self):
        self.fails(entry("CON"), expect="en 'con' は Windows の予約名なので使えない")

    def test_slug_collision(self):
        self.fails(entry("bank"), entry("Bank"), expect="words.csv:3: en 'Bank' の slug 'bank' が 'bank' の slug と重なる")

    def test_empty_gloss(self):
        self.fails(entry("thing", "; to do the thing"), expect="gloss_en が作れない（空）")
        self.fails(entry("thing", "  "), expect="gloss_en が作れない（空）")

    def test_word_file_failing_validation(self):
        # 7.2 の手順では止まらないが schema に合わない（目に見えない文字 U+200B を含む訳語）。検査で止める
        out = self.fails(entry("thing", fr=("cho​se", "f")), expect="作った語ファイルが検査に通らない: data/words/t/thing.json: E02:")
        self.assertIn("止めた: エラー 1 件。data/words/ は作っていない", out)

    def test_existing_words_directory(self):
        self.write(entry("thing"))
        self.words.mkdir(parents=True)
        code, out = self.migrate()
        self.assertEqual(code, 1)
        self.assertIn("がもうある（上書きしない）", out[0])
        self.assertEqual(list(self.words.iterdir()), [])

    def test_all_errors_are_listed(self):
        out = self.fails(entry("thing", fr=("chose", "n")), entry("other", de=("Ding", "q")), expect="止めた: エラー 2 件")
        self.assertEqual(len(out), 3)


if __name__ == "__main__":
    import unittest

    unittest.main()
