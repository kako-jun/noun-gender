"""data/schema/examples/ の例と scripts/check_schema_examples.py が、共通の部品（scripts/wordlib.py）でも通ること。"""

import contextlib
import io
import unittest

from support import EXAMPLES, vw, wl

import check_schema_examples


class ExamplesTest(unittest.TestCase):
    def test_valid_examples_have_no_errors(self):
        files = sorted(EXAMPLES.glob("*.json"))
        self.assertEqual(len(files), 8)
        problems, n, _ = vw.run(files, wl.ROOT)
        self.assertEqual(n, 8)
        self.assertEqual([p.line() for p in problems if p.code[0] in "ED"], [])
        # 移行直後の形の america と、意味を分ける前の china の意味1だけが W07
        self.assertEqual(sorted((p.path, p.code) for p in problems), [
            ("data/schema/examples/america.json", "W07"),
            ("data/schema/examples/china.json", "W07"),
        ])

    def test_invalid_examples_fail_with_e02(self):
        files = sorted((EXAMPLES / "invalid").glob("*.json"))
        problems, n, _ = vw.run(files, wl.ROOT)
        self.assertEqual(n, len(files))
        failed = {p.path for p in problems if p.code == "E02"}
        self.assertEqual(failed, {f"data/schema/examples/invalid/{f.name}" for f in files})

    def test_check_schema_examples_passes(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = check_schema_examples.main()
        self.assertEqual(code, 0, out.getvalue())
        self.assertIn("PASS:", out.getvalue())


if __name__ == "__main__":
    unittest.main()
