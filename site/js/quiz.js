// 名詞の性当てクイズの、画面に依存しない部分（出題プール・抽出・設定の保存）。
// app.js が使い、scripts/smoke_site.mjs も同じものを直接読んで検査する（DOM・window に触らないこと）。
// 設計: 1問ごとに、答えた直後にその場で正誤と正解を見せる（最後にまとめて出さない）。
export const SET_SIZE = 10;
export const STORE_KEY = 'ng.quiz'; // { langs: [...], best: n }。辞書言語 ng.dict・UI言語 ng.ui とは別物
export const GENDERS = ['m', 'f', 'n'];
// 言語ごとに選択肢へ出す性（その言語に無い性は出さない）。データ側の検査（smoke）で、プールの性がこの表に収まることを確かめる
export const LANG_GENDERS = { fr: ['m', 'f'], de: ['m', 'f', 'n'], es: ['m', 'f'], it: ['m', 'f'], pt: ['m', 'f'], ru: ['m', 'f', 'n'], ar: ['m', 'f'], hi: ['m', 'f'] };
export const RECENT_MAX = 20; // 直近に出した語を避ける数（候補が少ないときは自動で縮む）

// 出題対象: 性のある言語の語で、gender が m/f/n、checked（根拠がそろっている）。mf・複数専用語（gender が「—」）・性の無い言語（ja en zh）は対象外
export function buildPool(meanings, gendered) {
  const ok = new Set(gendered), pool = [];
  meanings.forEach((m, mi) => {
    for (const c of gendered) {
      if (!ok.has(c)) continue;
      (m.words[c] || []).forEach((w, wi) => {
        if (GENDERS.includes(w.gender) && w.checked === true) pool.push({ key: `${mi}:${c}:${wi}`, mi, c, wi, g: w.gender });
      });
    }
  });
  return pool;
}

// 出題する1語を選ぶ。まず性を均等に（選んだ言語のプールにその性が1つでもあるものだけ）、次にその性の語がある言語を均等に、最後に語。直近の語は避ける。
// rnd は 0 以上 1 未満の乱数（テストで差し替える）。候補が無ければ null。
export function pickItem(pool, langs, recent, rnd = Math.random) {
  const ls = new Set(langs), base = pool.filter((p) => ls.has(p.c));
  if (!base.length) return null;
  const rec = new Set(recent), fresh = base.filter((p) => !rec.has(p.key));
  const use = fresh.length ? fresh : base;
  const gs = GENDERS.filter((g) => use.some((p) => p.g === g));
  const g = gs[Math.floor(rnd() * gs.length)];
  const ofG = use.filter((p) => p.g === g);
  const cs = [...new Set(ofG.map((p) => p.c))];
  const c = cs[Math.floor(rnd() * cs.length)];
  const cand = ofG.filter((p) => p.c === c);
  return cand[Math.floor(rnd() * cand.length)];
}

// 直近リストの上限: 選んだ言語のプールの半分以下（出題が詰まらないように）
export function recentLimit(pool, langs) {
  const ls = new Set(langs), n = pool.filter((p) => ls.has(p.c)).length;
  return Math.max(0, Math.min(RECENT_MAX, Math.floor(n / 2)));
}

// 出題言語の整え方: 有効な言語だけ・並びは valid の順・空なら全部（全部オフは作れない）
export function normLangs(arr, valid) {
  const a = Array.isArray(arr) ? valid.filter((c) => arr.includes(c)) : [];
  return a.length ? a : [...valid];
}
// 「すべて解除」は先頭の言語だけ残す（辞書言語と同じ流儀）。1つずつの切替は、最後の1つは外せない
export const resetLangs = (valid) => [valid[0]];
export function toggleLang(cur, c, valid) {
  const s = new Set(cur);
  if (s.has(c)) { if (s.size > 1) s.delete(c); } else s.add(c);
  return valid.filter((x) => s.has(x));
}

// 保存（localStorage が使えない・値が壊れているときは、保存だけ無効にして動く）。storage は localStorage 互換（テストで差し替える）
export function loadStore(storage, valid) {
  const def = { langs: [...valid], best: 0, ok: false };
  try {
    const raw = storage.getItem(STORE_KEY);
    if (raw === null) { storage.setItem(STORE_KEY, JSON.stringify({ langs: def.langs, best: 0 })); return { ...def, ok: true }; }
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return def; // 壊れた値: 触らず、保存も止める
    const best = Number.isInteger(o.best) && o.best > 0 ? o.best : 0;
    return { langs: normLangs(o.langs, valid), best, ok: true };
  } catch { return def; }
}
export function saveStore(storage, s) {
  if (!s.ok) return false;
  try { storage.setItem(STORE_KEY, JSON.stringify({ langs: s.langs, best: s.best })); return true; } catch { s.ok = false; return false; }
}
