"""scripts/tasklib.py のテスト（キー・組 A/B/C・対象の選び方・文字の検査。docs/data-model.md 11章）。"""

import re
import unittest

from support import RepoCase, bank, sense, tr, vw, word, wl

import tasklib as tl


def sw(en: str, trs: dict | None = None, gloss_en: str = "A thing used in tests", **sense_extra) -> dict:
    """意味1つの語。trs は {言語: 訳}（既定は訳なし）。"""
    return word(en, gloss_en, tr=trs if trs is not None else {}, **sense_extra)


class KeyTest(unittest.TestCase):
    def test_roundtrip(self):
        self.assertEqual(tl.sense_key("bank", 2), "bank#2")
        self.assertEqual(tl.tr_key("bank", 2, "fr"), "bank#2:fr")
        self.assertEqual(tl.draft_key("bank", 1), "bank~1")
        self.assertEqual(tl.parse_key("bank#2"), {"type": "sense", "slug": "bank", "id": 2})
        self.assertEqual(tl.parse_key("bank#2:fr"), {"type": "tr", "slug": "bank", "id": 2, "lang": "fr"})
        self.assertEqual(tl.parse_key("bank~1"), {"type": "draft", "slug": "bank", "n": 1})

    def test_slug_with_hyphen_and_underscore(self):
        for slug in ("ice-cream", "x_ray", "a-b_c"):
            self.assertEqual(tl.parse_key(f"{slug}#10:ja"), {"type": "tr", "slug": slug, "id": 10, "lang": "ja"})
            self.assertEqual(tl.parse_key(f"{slug}~3")["slug"], slug)
            self.assertEqual(tl.parse_key(tl.sense_key(slug, 4))["slug"], slug)

    def test_broken_keys(self):
        for key in ["", "bank", "bank#", "bank#0", "bank#01", "bank#1:", "bank#1:xx", "bank#1:fr:x", "Bank#1",
                    "bank~0", "bank~", "bank#1~1", "-bank#1", "bank-#1", "ba nk#1", None, 3, ["bank#1"]]:
            self.assertIsNone(tl.parse_key(key), key)

    def test_key_type_by_kind(self):
        self.assertEqual({k: tl.key_type(k) for k in tl.KINDS},
                         {"senses": "draft", "example_en": "sense", "verify": "tr", "word_gender": "tr",
                          "label": "tr", "gloss": "tr", "example": "tr"})

    def test_task_id_shape(self):
        self.assertEqual(tl.kind_of_task_id("20261215-093012-verify-gl8-3fa9"), "verify")
        self.assertEqual(tl.kind_of_task_id("20261215-093012-senses-en-1a2b"), "senses")
        for bad in ["", "x", "20261215-093012-bogus-fr-3fa9", "20261215-093012-verify-fr-3FA9", None]:
            self.assertIsNone(tl.kind_of_task_id(bad), bad)


class TaskLangsTest(unittest.TestCase):
    def test_langs(self):
        self.assertEqual(tl.task_langs("senses", None), [])
        self.assertEqual(tl.task_langs("example_en", None), [])
        self.assertEqual(tl.task_langs("verify", "fr"), ["fr"])
        self.assertEqual(tl.task_langs("verify", "gl8"), wl.GENDER_LANGS)
        self.assertEqual(tl.task_langs("label", "ja"), ["ja"])
        self.assertEqual(tl.task_langs("gloss", "zh"), ["zh"])

    def test_errors(self):
        for kind, lang in [("bogus", None), ("senses", "fr"), ("verify", None), ("verify", "ja"), ("label", "fr"),
                           ("word_gender", "gl8"), ("word_gender", "ja"), ("gloss", "xx")]:
            with self.assertRaises(tl.TaskError, msg=(kind, lang)):
                tl.task_langs(kind, lang)


class GroupTest(unittest.TestCase):
    def words(self) -> dict[str, dict]:
        def fr(g):
            return {"fr": tr("mot", g, status="filled")}

        ws = [
            sw("alpha", fr("f")),  # W01（alpha・beta が fr の mot に違う性）
            sw("beta", fr("m")),
            sw("form-word", {"fr": tr("autre", "f", status="filled")}, form="Form-Word"),  # form を持つ
            sw("swift", {"fr": tr("rapide", "f", status="filled")}, gloss_en="A swift bird"),  # W03（gloss_en が見出し語を含む）
            sw("bulgogi", {"ru": tr("bulgogi", "m", status="filled")}),  # W04（ru の訳語がラテン文字）
            {**sw("drafty"), "draft_senses": ["a draft"]},  # B
            {**sw("form-draft", form="Form-Draft"), "draft_senses": ["x"]},  # form が先なので A
            sw("plain"),  # C
            sw("another"),  # C
        ]
        return {wl.slug_of(w["en"]): w for w in ws}

    def test_groups(self):
        g = tl.groups(self.words())
        self.assertEqual(g, {"alpha": "A", "beta": "A", "form-word": "A", "swift": "A", "bulgogi": "A",
                             "drafty": "B", "form-draft": "A", "plain": "C", "another": "C"})

    def test_conflict_slugs_and_groups(self):
        ws = self.words()
        self.assertEqual(tl.conflict_slugs(ws), {"alpha", "beta"})
        self.assertEqual(list(tl.conflict_groups(ws)), [("fr", "mot")])
        self.assertEqual(tl.conflict_groups(ws)[("fr", "mot")], {"f": {"alpha#1"}, "m": {"beta#1"}})

    def test_plural_only_without_gender_counts_as_pl(self):
        ws = {
            "one": sw("one", {"de": tr("Leute", "f", status="filled")}),
            "two": sw("two", {"de": tr("Leute", None, status="filled", plural_only=True)}),
        }
        self.assertEqual(tl.conflict_slugs(ws), {"one", "two"})

    def test_same_gender_is_not_a_conflict(self):
        ws = {"one": sw("one", {"fr": tr("mot", "f")}), "two": sw("two", {"fr": tr("mot", "f")})}
        self.assertEqual(tl.conflict_slugs(ws), set())

    def test_non_gender_langs_are_ignored(self):
        ws = {"one": sw("one", {"ja": tr("語", "m")}), "two": sw("two", {"ja": tr("語", "f")})}
        self.assertEqual(tl.conflict_slugs(ws), set())

    def test_ordered_slugs_a_then_b_then_c_each_by_slug(self):
        self.assertEqual(tl.ordered_slugs(self.words()),
                         ["alpha", "beta", "bulgogi", "form-draft", "form-word", "swift", "drafty", "another", "plain"])

    def test_agrees_with_validate_w01(self):
        ws = self.words()
        w01 = vw.gender_conflicts([(f"{s}.json", w) for s, w in ws.items()])
        self.assertEqual(len(w01), len(tl.conflict_groups(ws)))


class TargetsTest(unittest.TestCase):
    def keys(self, kind, w, langs=()):
        return [k for k, _ in tl.targets(kind, w, list(langs))]

    def test_senses(self):
        w = {**sw("bank"), "draft_senses": ["the land", "to rely"]}
        self.assertEqual(tl.targets("senses", w, []), [("bank~1", "the land"), ("bank~2", "to rely")])
        self.assertEqual(tl.targets("senses", sw("bank"), []), [])

    def test_example_en(self):
        w = sw("bank")
        w["senses"].append(sense(2, example_en="A bank here."))
        self.assertEqual(self.keys("example_en", w), ["bank#1"])

    def test_word_gender_only_langs_without_tr(self):
        w = sw("bank", {"fr": tr("banque"), "de": tr("Bank", "f", status="filled")})
        self.assertEqual(self.keys("word_gender", w, ["fr", "de", "es", "it"]), ["bank#1:es", "bank#1:it"])

    def test_label_only_missing(self):
        w = sw("bank", {"ja": tr("銀行", None, status="filled")})
        self.assertEqual(self.keys("label", w, ["ja", "zh"]), ["bank#1:zh"])

    def test_gloss_only_with_tr_and_no_gloss(self):
        w = sw("bank", {"fr": tr("banque"), "de": tr("Bank", "f", gloss="Eine Bank"), "es": tr("banco", "m", status="filled")})
        # 訳が無い it は対象にならない。legacy の訳（fr）には書ける
        self.assertEqual(self.keys("gloss", w, ["fr", "de", "es", "it"]), ["bank#1:fr", "bank#1:es"])

    def test_example_only_non_legacy_with_example_en_and_no_example(self):
        w = sw("bank", {"fr": tr("banque"), "es": tr("banco", "m", status="filled"),
                        "de": tr("Bank", "f", status="filled", example="Eine Bank."), "it": tr("banca", "f", status="reviewed")},
               example_en="A bank here.")
        self.assertEqual(self.keys("example", w, ["fr", "es", "de", "it", "pt"]), ["bank#1:es", "bank#1:it"])
        self.assertEqual(self.keys("example", sw("bank", {"es": tr("banco", "m", status="filled")}), ["es"]), [])  # example_en が無い

    def test_verify_only_legacy(self):
        w = sw("bank", {"fr": tr("banque"), "de": tr("Bank", "f", status="filled"), "es": tr("banco", "m", status="reviewed")})
        self.assertEqual(self.keys("verify", w, wl.GENDER_LANGS), ["bank#1:fr"])

    def test_per_sense_keys(self):
        w = sw("bank", {"fr": tr("banque")})
        w["senses"].append(sense(2, tr={"fr": tr("rive")}))
        self.assertEqual(self.keys("verify", w, ["fr"]), ["bank#1:fr", "bank#2:fr"])


class BusyTest(RepoCase):
    def task(self, task_id: str, kind: str, keys: list[str], state: str = "open", drafts: dict | None = None) -> None:
        d = tl.tasks_dir(self.root)
        d.mkdir(exist_ok=True)
        snaps = {k: ({"draft": drafts[k]} if drafts else {}) for k in keys}
        tl.write_json_atomic(tl.task_file(self.root, task_id, "task"),
                             {"task_id": task_id, "kind": kind, "state": state, "keys": keys, "snapshots": snaps})

    def test_open_tasks_of_same_kind_only(self):
        self.task("20261215-000000-verify-fr-aaaa", "verify", ["a#1:fr"])
        self.task("20261215-000001-verify-fr-bbbb", "verify", ["b#1:fr"], state="applied")
        self.task("20261215-000002-verify-fr-cccc", "verify", ["c#1:fr"], state="dropped")
        self.task("20261215-000003-gloss-fr-dddd", "gloss", ["d#1:fr"])
        keys, drafts = tl.busy(self.root, "verify")
        self.assertEqual(keys, {"a#1:fr"})
        self.assertEqual(drafts, set())

    def test_holds_are_busy_for_every_kind(self):
        tl.append_holds(self.root, [{"key": "turkey#1:fr", "task_id": "x", "note": "n"}])
        for kind in ("verify", "gloss", "example"):
            self.assertIn("turkey#1:fr", tl.busy(self.root, kind)[0])
        self.assertEqual([h["key"] for h in tl.read_holds(self.root)], ["turkey#1:fr"])

    def test_senses_busy_by_draft_text(self):
        self.task("20261215-000000-senses-en-aaaa", "senses", ["bank~1"], drafts={"bank~1": "the land"})
        keys, drafts = tl.busy(self.root, "senses")
        self.assertEqual(drafts, {("bank", "the land")})
        self.assertEqual(keys, set())

    def test_nothing_without_tasks_dir(self):
        self.assertEqual(tl.busy(self.root, "verify"), (set(), set()))
        self.assertEqual(tl.read_holds(self.root), [])
        self.assertEqual(tl.all_tasks(self.root), [])


class LoadWordsTest(RepoCase):
    def test_loads_by_slug(self):
        self.put(bank())
        self.put(word("river"))
        self.assertEqual(sorted(tl.load_words(self.root)), ["bank", "river"])

    def test_unreadable_file_is_taskerror(self):
        self.put(rel="data/words/b/bank.json", raw=b"{")
        with self.assertRaises(tl.TaskError):
            tl.load_words(self.root)

    def test_no_words_dir(self):
        with self.assertRaises(tl.TaskError):
            tl.load_words(self.root)


class TextProblemTest(unittest.TestCase):
    def test_ok(self):
        for s in ["banque", "a b", "x"]:
            self.assertIsNone(tl.text_problem(s), s)

    def test_problems(self):
        for s in ["", " a", "a ", "a\nb", "a\tb", "a\r", "a\x00b", "a\u200bb", "a\u202eb", "a\ufeffb", "\u00a0a", "a\x7fb", "\ud800"]:
            self.assertIsNotNone(tl.text_problem(s), repr(s))


def codes(problems):
    return {c for c, _ in problems}


class CheckWordTest(unittest.TestCase):
    OK = {"fr": "banque", "de": "Bank", "es": "banco", "it": "banca", "pt": "banco", "ru": "банк", "ar": "بنك", "hi": "बैंक"}

    def test_pass_each_language(self):
        for lang, w in self.OK.items():
            self.assertEqual(tl.check_word(lang, w), [], lang)

    def test_hyphen_apostrophe_space_ok(self):
        for lang, w in [("fr", "arc-en-ciel"), ("fr", "aujourd'hui"), ("de", "Hoch Haus"), ("it", "po'")]:
            self.assertEqual(tl.check_word(lang, w), [], w)

    def test_wrong_script_fails(self):
        for lang, w in [("ru", "bulgogi"), ("ar", "bank"), ("hi", "bank"), ("fr", "банк"), ("fr", "銀行"), ("de", "Bank1")]:
            self.assertEqual(codes(tl.check_word(lang, w)), {"R04"}, (lang, w))

    def test_digits_fail(self):
        self.assertEqual(codes(tl.check_word("fr", "b4nque")), {"R04"})

    def test_de_must_start_uppercase(self):
        self.assertEqual(codes(tl.check_word("de", "bank")), {"R04"})
        self.assertEqual(tl.check_word("de", "Bank"), [])
        self.assertEqual(tl.check_word("fr", "banque"), [])  # de 以外は小文字でよい
        self.assertEqual(tl.check_word("ru", "банк"), [])

    def test_articles_fail(self):
        for lang, w in [("fr", "le banque"), ("fr", "l'banque"), ("fr", "la banque"), ("de", "Der Bank"), ("es", "el banco"),
                        ("it", "il banco"), ("it", "l'amico"), ("pt", "o banco")]:
            self.assertEqual(codes(tl.check_word(lang, w)), {"R04"}, (lang, w))

    def test_article_only_as_a_prefix_word(self):
        self.assertEqual(tl.check_word("fr", "lac"), [])
        self.assertEqual(tl.check_word("it", "ilare"), [])
        self.assertEqual(tl.check_word("pt", "ótimo"), [])

    def test_arabic_al_is_allowed(self):
        self.assertEqual(tl.check_word("ar", "الصين"), [])

    def test_length(self):
        self.assertEqual(tl.check_word("fr", "a" * tl.WORD_MAX), [])
        self.assertEqual(codes(tl.check_word("fr", "a" * (tl.WORD_MAX + 1))), {"R05"})


class CheckLabelTest(unittest.TestCase):
    def test_pass(self):
        for lang, w in [("ja", "銀行"), ("ja", "ひらがな"), ("ja", "カタカナー"), ("ja", "ア・イ"), ("ja", "人々"), ("zh", "银行"), ("zh", "中·文")]:
            self.assertEqual(tl.check_label(lang, w), [], w)

    def test_fail(self):
        for lang, w in [("ja", "bank"), ("zh", "ぎんこう"), ("zh", "カタ"), ("ja", "銀行1"), ("ja", "銀行。")]:
            self.assertEqual(codes(tl.check_label(lang, w)), {"R04"}, (lang, w))

    def test_length(self):
        self.assertEqual(tl.check_label("ja", "銀" * tl.LABEL_MAX), [])
        self.assertEqual(codes(tl.check_label("ja", "銀" * (tl.LABEL_MAX + 1))), {"R05"})


class CheckSentenceTest(unittest.TestCase):
    OK = {
        "fr": "Un établissement qui garde l'argent, (vraiment) « utile ».",
        "de": "Ein Haus für Geld; es gibt 3 Kassen.",
        "es": "¿Dónde está el banco? ¡Aquí!",
        "it": "Un edificio dove si tiene il denaro.",
        "pt": "Um lugar para guardar dinheiro.",
        "ru": "Место, где хранят деньги, и 2 окна.",
        "ar": "مكان لحفظ المال، وفيه ٣ نوافذ.",
        "hi": "वह जगह जहाँ पैसे रखे जाते हैं। ९ खिड़कियाँ।",
        "ja": "お金を預ける場所。窓口は３つ「ある」。",
        "zh": "存钱的地方，有３个窗口。",
    }

    def test_pass_each_language(self):
        for lang, s in self.OK.items():
            self.assertEqual(tl.check_sentence(lang, s), [], lang)

    def test_latin_in_non_latin_langs_fails(self):
        for lang in ("ru", "ar", "hi", "ja", "zh"):
            s = self.OK[lang] + " bank"
            self.assertEqual(codes(tl.check_sentence(lang, s)), {"R04"}, lang)

    def test_spanish_marks_only_in_es(self):
        self.assertEqual(codes(tl.check_sentence("fr", "¿Où est la banque?")), {"R04"})
        self.assertEqual(tl.check_sentence("es", "¿Dónde?"), [])

    def test_fullwidth_digits_only_ja_zh(self):
        self.assertEqual(codes(tl.check_sentence("fr", "Il y a ３ banques.")), {"R04"})
        self.assertEqual(tl.check_sentence("ja", "窓口は３つ"), [])
        self.assertEqual(tl.check_sentence("zh", "有３个窗口"), [])

    def test_no_letters_fails(self):
        self.assertEqual(codes(tl.check_sentence("fr", "123")), {"R04"})
        self.assertEqual(codes(tl.check_sentence("fr", "...")), {"R04"})

    def test_length(self):
        self.assertEqual(tl.check_sentence("fr", "a" * tl.SENTENCE_MAX), [])
        self.assertEqual(codes(tl.check_sentence("fr", "a" * (tl.SENTENCE_MAX + 1))), {"R05"})


class CheckEnglishTest(unittest.TestCase):
    def test_pass(self):
        for s in ["The bank is open.", "It's a well-known (old) bank: yes; \"really\"?!", "A façade of a café", "A cœur"]:
            self.assertEqual(tl.check_english(s), [], s)

    def test_fail(self):
        for s in ["Bank → money", "銀行", "банк", "a * b", "a = b", "a/b", "tab\tx"]:
            self.assertEqual(codes(tl.check_english(s)), {"R04"}, s)

    def test_capital(self):
        self.assertEqual(codes(tl.check_english("lower", capital=True)), {"R04"})
        self.assertEqual(tl.check_english("Upper", capital=True), [])
        self.assertEqual(tl.check_english("lower"), [])

    def test_length(self):
        self.assertEqual(tl.check_english("a" * tl.ENGLISH_MAX), [])
        self.assertEqual(codes(tl.check_english("a" * (tl.ENGLISH_MAX + 1))), {"R05"})


class RealDataTest(unittest.TestCase):
    """本物の data/words/（書かない）。データは作業のたびに変わるので、特定の語や件数に固定せず不変条件だけを見る。"""

    def test_char_failures_match_w04(self):
        # 訳語の文字検査（check_word の「使えない文字」）で落ちる (語, 意味, 言語) の集合が、validate.py の W04 と一致する。
        words = tl.load_words(wl.ROOT)
        self.assertGreater(len(words), 0)
        bad, w04 = set(), set()
        for slug, w in words.items():
            for s in w["senses"]:
                for lang, t in s["tr"].items():
                    if lang in wl.GENDER_LANGS and any("使えない文字" in m for _, m in tl.check_word(lang, t["word"])):
                        bad.add((slug, s["id"], lang))
            for code, msg in vw.word_warnings(w):
                m = re.match(r"意味 (\d+) の (\w+) の訳語", msg)
                if code == "W04" and m and m.group(2) in wl.GENDER_LANGS:
                    w04.add((slug, int(m.group(1)), m.group(2)))
        self.assertEqual(bad, w04)

    def test_groups_cover_every_word(self):
        words = tl.load_words(wl.ROOT)
        g = tl.groups(words)
        self.assertEqual(set(g), set(words))
        self.assertLessEqual(set(g.values()), {"A", "B", "C"})
        a = tl.group_a(words)
        self.assertEqual({s for s, k in g.items() if k == "A"}, a)  # 組 A は group_a と一致
        # W03・W04 の警告がある語（form を持たない語）と、form を持つ語は、必ず組 A
        for slug, w in words.items():
            if any("form" in s for s in w["senses"]) or any(c in ("W03", "W04") for c, _ in vw.word_warnings(w)):
                self.assertEqual(g[slug], "A", slug)
        # 組 B は A 以外で draft_senses がある語、C は残り
        for slug, w in words.items():
            if g[slug] != "A":
                self.assertEqual(g[slug], "B" if w["draft_senses"] else "C", slug)


if __name__ == "__main__":
    unittest.main()
