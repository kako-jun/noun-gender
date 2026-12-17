"""UI 文言・分野名の欠けを開発時に見つける。公開言語（PUBLIC_UI_LANGS）に欠けがあれば失敗、
準備済みの全言語（UI_LANGS）の欠けは一覧を出す（言語を公開に足す前の確認用）。"""
import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JS = """
import { T, DOMAIN, UI_LANGS, PUBLIC_UI_LANGS } from './site/js/i18n.js';
const miss = (tbl) => Object.entries(tbl).flatMap(([k, row]) => UI_LANGS.filter((l) => row[l] == null || row[l] === '').map((l) => k + ':' + l));
console.log(JSON.stringify({ pub: PUBLIC_UI_LANGS, all: UI_LANGS, t: miss(T), d: miss(DOMAIN) }));
"""


class I18nComplete(unittest.TestCase):
    def test_public_langs_have_no_missing_ui_strings(self):
        out = subprocess.run(['node', '--input-type=module', '-e', JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        r = json.loads(out)
        pub = set(r['pub'])
        bad = [x for x in r['t'] + r['d'] if x.split(':')[1] in pub]
        self.assertEqual(bad, [], f'公開言語に文言の欠け: {bad}')
        # 準備済みの非公開言語の欠け（公開前に埋める）。失敗にはしないが一覧を出す
        rest = [x for x in r['t'] + r['d'] if x.split(':')[1] not in pub]
        if rest:
            print(f'非公開言語の文言の欠け {len(rest)} 件: {rest[:20]}')
        self.assertTrue(pub <= set(r['all']))


if __name__ == '__main__':
    unittest.main()
