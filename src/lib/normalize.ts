// 検索用の文字の正規化（docs/data-model.md 8.2）。
// 参照実装は scripts/wordlib.py の normalize()。ビルド（scripts/build-data.ts の索引の検索キー）と、
// ブラウザで受け取った検索語の両方に同じ手順をかける。実行時の import は無い（ブラウザでもそのまま使う）。

// 手順3の置き換え（Python の FOLD と同じ）
const FOLD: Record<string, string> = {
  "\u00df": "ss", // ß
  "\u0153": "oe", // œ
  "\u00e6": "ae", // æ
  "\u2018": "'", // ‘
  "\u2019": "'", // ’
  "\u0649": "\u064a", // ar: ى → ي
  "\u0629": "\u0647", // ar: ة → ه
};

// 手順6で空白とみなす文字（8.2 の一覧）。\s と trim() は使わない（U+FEFF なども空白とみなし、Python と食い違うため）
export const SPACES = /[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;

export function normalize(s: string): string {
  // 1. NFKD に分解する  2. 小文字にする（toLocaleLowerCase は使わない。実行する環境の言語で結果が変わるため）
  const lowered = s.normalize("NFKD").toLowerCase();
  let out = "";
  let last = ""; // 最後に残した文字（й を残す判定に使う）
  for (const ch of lowered) {
    // 3. 置き換え（置き換えた結果は 4. で消す文字を含まない）
    const folded = FOLD[ch];
    if (folded !== undefined) {
      out += folded;
      last = folded[folded.length - 1];
      continue;
    }
    // 4. 結合文字を消す
    const cp = ch.codePointAt(0) as number;
    if (cp >= 0x0300 && cp <= 0x036f) {
      // ラテン文字・キリル文字のアクセント記号。и の直後の U+0306 は残す（й を и にしない）
      if (cp === 0x0306 && last === "\u0438") {
        out += ch;
        last = ch;
      }
      continue;
    }
    if ((cp >= 0x064b && cp <= 0x065f) || cp === 0x0670 || cp === 0x0640) continue; // ar: 母音記号・ハムザ・マッダ・タトウィール
    if (cp === 0x093c) continue; // hi: ヌクタ
    out += ch;
    last = ch;
  }
  // 5. NFC に合成し直す  6. 空白をそろえ、前後の半角空白（U+0020）だけを除く
  let r = out.normalize("NFC").replace(SPACES, " ");
  if (r.startsWith(" ")) r = r.slice(1);
  if (r.endsWith(" ")) r = r.slice(0, -1);
  return r;
}
