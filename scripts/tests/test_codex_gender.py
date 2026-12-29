import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import codex_gender as c  # noqa: E402


def item(i, lang="fr"):
    return {"id": i, "lang": lang, "word": "w", "gloss_en": "g", "example": "e"}


def row(n, g="f"):
    return {"n": n, "gender": g, "plural_only": False, "confidence": "high", "reason": "r"}


class T(unittest.TestCase):
    def test_schema_strict(self):
        s = c.SCHEMA["properties"]["items"]["items"]
        self.assertEqual(set(s["required"]), set(s["properties"]))
        self.assertFalse(s["additionalProperties"])

    def test_split(self):
        self.assertEqual([len(b) for b in c.split_batches([1] * 85, 40)], [40, 40, 5])
        with self.assertRaises(ValueError):
            c.split_batches([1], 0)

    def test_prompt_has_no_id(self):
        it = item("SECRET-ID")
        self.assertNotIn("SECRET-ID", c.build_prompt([it]))

    def test_validate_input(self):
        c.validate_input([item("a")])
        with self.assertRaises(ValueError):
            c.validate_input([item("a", "ja")])
        with self.assertRaises(ValueError):
            c.validate_input([item("a"), item("a")])

    def test_check_result(self):
        b = [item("a"), item("b")]
        self.assertEqual(len(c.check_result(b, {"items": [row(1), row(2)]})), 2)
        for bad in ({"items": [row(1)]}, {"items": [row(1), row(1)]}, {"items": [row(1), row(3)]},
                    {"items": [row(1), row(2, "x")]}, {}):
            with self.assertRaises(ValueError):
                c.check_result(b, bad)

    def test_finalize_invalid(self):
        self.assertEqual(c.finalize(item("a", "fr"), row(1, "n"))["status"], "invalid")
        self.assertEqual(c.finalize(item("a", "de"), row(1, "n"))["status"], "ok")
        self.assertEqual(c.finalize(item("a"), row(1, "unknown"))["status"], "unknown")

    def test_compare(self):
        cx = [dict(id=i, lang="fr", word="w", gender=g, confidence="high", reason="r", status="ok")
              for i, g in (("1", "m"), ("2", "f"), ("3", "m"))]
        cx.append(dict(id="4", lang="fr", word="w", gender="unknown", status="unknown"))
        rep = c.compare_rows(cx, [{"id": "1", "gender": "m"}, {"id": "2", "gender": "m"}, {"id": "4", "gender": "m"}])
        self.assertEqual((len(rep["agree"]), len(rep["disagree"]), len(rep["missing"]),
                          len(rep["codex_unknown"])), (1, 1, 1, 1))
        self.assertEqual(c.agree_rate_by_lang(cx, rep)["fr"]["compared"], 2)

    def test_consensus(self):
        self.assertEqual(c.consensus("m", "m", "m"), ("m", "unanimous"))
        self.assertEqual(c.consensus("m", "f", "m"), ("m", "majority"))
        self.assertEqual(c.consensus("m", "f", "n"), (None, "split"))
        self.assertEqual(c.consensus("m", None, None)[1], "insufficient")


if __name__ == "__main__":
    unittest.main()
