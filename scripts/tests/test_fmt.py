"""scripts/fmt.py のテスト（docs/data-model.md 4章の正規形）。"""

import json
import unicodedata

from support import RepoCase, bank, sense, word, wl


class FmtTest(RepoCase):
    def messy(self, bom: bool = True) -> bytes:
        """正規形でない bank: インデント4・キーの順序・senses の順序・NFD・1.0・CRLF・BOM（bom のとき）。"""
        w = bank()
        w["senses"].append(sense(2, gloss=unicodedata.normalize("NFD", "The façade of a riverside")))
        w["next_id"] = 3
        w["senses"].reverse()
        w = {"rep": w["rep"], **{k: v for k, v in w.items() if k != "rep"}}
        text = json.dumps(w, ensure_ascii=True, indent=4).replace('"next_id": 3', '"next_id": 3.0')
        return (b"\xef\xbb\xbf" if bom else b"") + text.replace("\n", "\r\n").encode()

    def expected(self) -> bytes:
        w = bank()
        w["senses"].append(sense(2, gloss="The façade of a riverside"))
        w["next_id"] = 3
        return wl.canonicalize(w).encode()

    def test_rewrites_to_canonical(self):
        p = self.put(rel="data/words/b/bank.json", raw=self.messy())
        self.assertEqual(self.codes(), {"E01"})  # BOM は validate_words.py では E01。fmt.py は外して書き直す
        r = self.cli("fmt.py")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("書き直した", r.stdout)
        self.assertEqual(p.read_bytes(), self.expected())
        self.assertEqual(self.codes(), set())
        # 2回目は何も変えない
        r = self.cli("fmt.py")
        self.assertIn("書き直したもの 0 件", r.stdout)
        self.assertEqual(p.read_bytes(), self.expected())

    def test_check_lists_and_does_not_write(self):
        good = self.put(word("river"))
        bad = self.put(rel="data/words/b/bank.json", raw=self.messy())
        r = self.cli("fmt.py", "--check")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("bank.json: 正規形でない", r.stdout)
        self.assertNotIn("river.json", r.stdout)
        self.assertEqual(bad.read_bytes(), self.messy())
        self.assertEqual(good.read_bytes(), wl.canonicalize(word("river")).encode())

    def test_check_passes_on_canonical(self):
        self.put(bank())
        r = self.cli("fmt.py", "--check")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_check_agrees_with_e03(self):
        for raw in [self.messy(bom=False), (json.dumps(bank(), ensure_ascii=False, indent=2)).encode()]:
            self.put(rel="data/words/b/bank.json", raw=raw)
            self.assertEqual(self.cli("fmt.py", "--check").returncode, 1)
            self.assertIn("E03", self.codes())

    def test_refuses_broken_json(self):
        raw = b'{"en": "bank", "en": "bank"}\n'
        p = self.put(rel="data/words/b/bank.json", raw=raw)
        for args in [(), ("--check",)]:
            r = self.cli("fmt.py", *args)
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("書き直せない", r.stdout)
            self.assertEqual(p.read_bytes(), raw)

    def test_paths_and_missing_directory(self):
        r = self.cli("fmt.py", "--check")
        self.assertEqual(r.returncode, 0)
        self.assertIn("data/words/ がまだ無い", r.stdout)
        p = self.put(rel="elsewhere/bank.json", raw=self.messy())
        r = self.cli("fmt.py", str(p.parent))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(p.read_bytes(), self.expected())
        self.assertEqual(self.cli("fmt.py", str(self.root / "nope")).returncode, 2)
