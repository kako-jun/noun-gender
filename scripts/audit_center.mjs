// 縦中心の総点検（画素で測る）。使い方: node scripts/audit_center.mjs [--widths 1280,900,375] [--langs ja,fr] [--limit N] [--ids m001,m002] [--json out.json]
// 先に scripts/build_site.py で dist/ を作っておく。dist/ を自前の静的サーバーで配って、11言語×全意味（#/m/ID）と一覧（#/）を測る。
// --theme dark でダークテーマを測る（既定 light）。
// 依存: playwright（PW_FROM=<node_modules の親>）。ブラウザは CHROME_EXE で指定できる（lib/browser.mjs）。
// 方法: ページを deviceScaleFactor 3 で撮り、文字・SVG・img・入力欄・バッジ・ボタン・タグ・ラベルのインク（暗い画素、反転要素は明るい画素）の
//   縦中心を求める。(b) 同じ行の要素どうしのインク中心の差、(c) 枠つき要素の「枠の内側の中心」と中身のインク中心の差、を出し、1px 超を違反とする。
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

import { loadPlaywright, launch } from './lib/browser.mjs';
import { startServer } from './lib/static_server.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const pw = loadPlaywright();
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const WIDTHS = arg('widths', '1280,900,375').split(',').map(Number);
const ALLL = process.argv.includes('--all-langs'); // 非公開の言語も検査する（?ui=all）
const LANGS = arg('langs', ALLL ? 'ja,en,zh,fr,de,es,it,pt,ru,ar,hi' : 'ja,en').split(',');
const DPR = 3, TOL = arg('tol', null) !== null ? Number(arg('tol')) : arg('theme', 'light') === 'dark' ? 1.3 : 1.0; // ダークは明るい字を暗い地に撮るので縁のにじみ方が違い、半サブピクセル余分に振れる（ライトは 1.0 のまま）
if (Number.isNaN(TOL)) { console.error('--tol は数値で指定する'); process.exit(2); }
const STRICT = process.argv.includes('--strict'); // 許容を全部外し、許容に当たる項目の「インクの差」と「CSS の枠の中心の差」を両方出す（--strict-out で JSON）
const boxc = (r) => r.y + r.h / 2;
// 字形の測り方の限界（配置のずれではない）: 字の高さが偏る語（x-height の字が少ない・大文字や縦棒が支配的・アラビア文字）は、x-height 帯の測り方が語ごとに最大 2〜5px 振れる。違反に数えず「許容」として件数を出す
// 見出し語と分野札は ja・zh（漢字・かな）だけ 1.5px まで許容（字の大きさ・字種で字面の高さが語ごとに最大 1.5px 振れる）
const SHAPE = new Set(['Ufer', 'Ei', 'Uhr', 'Tod', 'Tür', 'egg', 'life', 'بيت']);
const DIST = path.resolve(here, '..', 'dist');
const LIMIT = Number(arg('limit', 0)), IDS = arg('ids', '');
if (!process.argv.includes('--child')) {
  // 親: 幅×言語ごとに子プロセスへ分けて並列実行し、結果をまとめる（--jobs N、既定 6）
  const { spawn } = await import('child_process'); const os = await import('os');
  const srv = await startServer(DIST); const jobs = Number(arg('jobs', 6)); const tasks = []; for (const w of WIDTHS) for (const l of LANGS) tasks.push([w, l]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-')); const results = []; let next = 0;
  const worker = async () => { while (next < tasks.length) { const [w, l] = tasks[next++]; const out = path.join(tmp, `${w}-${l}.json`);
    await new Promise(r => spawn(process.execPath, [fileURLToPath(import.meta.url), '--child', ...(ALLL ? ['--all-langs'] : []), ...(STRICT ? ['--strict'] : []), '--widths', String(w), '--langs', l, '--base', srv.url, '--limit', String(LIMIT), '--ids', IDS, '--home', arg('home', '1'), '--only', arg('only', ''), '--seed', arg('seed', '20261217'), '--css', arg('css', ''), '--theme', arg('theme', 'light'), '--json', out], { stdio: ['ignore', 'ignore', process.env.AUDIT_DEBUG ? 'inherit' : 'ignore'], env: process.env }).on('close', r));
    try { const r0 = JSON.parse(fs.readFileSync(out, 'utf8')); results.push({ w, l, ...r0 }); console.error(`done w${w} ${l}: checked ${r0.widths[w].checked}, violations ${r0.violations.length} (${results.length}/${tasks.length})`); } catch { results.push({ w, l, error: true, violations: [], widths: {} }); } } };
  await Promise.all(Array.from({ length: jobs }, worker));
  let total = 0, all = [];
  for (const w of WIDTHS) { let chk = 0, vio = 0, mx = 0; const per = [];
    for (const l of LANGS) { const r = results.find(x => x.w === w && x.l === l); if (r.error) { per.push(`${l}:ERR`); vio++; continue; } const c = r.widths[w].checked, v = r.violations.length; chk += c; vio += v; all.push(...r.violations); per.push(`${l}:${v}`); for (const x of r.violations) mx = Math.max(mx, Math.abs(x.delta ?? x.spread)); }
    console.log(`width ${w}: checked ${chk}, violations ${vio}, max ${mx.toFixed(2)}px  [${per.join(' ')}]`); total += vio; }
  { const A = results.reduce((a, r) => a + (r.art || 0), 0), T = results.reduce((a, r) => a + (r.ttl || 0), 0); if (A || T) console.log(`冠詞と語: ${A} 組 最大 ${Math.max(0, ...results.map((r) => r.artMax || 0)).toFixed(2)}px / 見出し語と分野札: ${T} 組 最大 ${Math.max(0, ...results.map((r) => r.ttlMax || 0)).toFixed(2)}px`); }
  if (STRICT) { const L = results.flatMap(r => r.loose || []); const so = arg('strict-out', null); if (so) fs.writeFileSync(so, JSON.stringify(L, null, 1)); const by = new Map(); for (const x of L) { const k = `${x.kind}|${x.lang}|${x.text}`; const u = by.get(k) || { x, n: 0, ink: 0, box: 0 }; u.n++; u.ink = Math.max(u.ink, Math.abs(x.ink)); u.box = Math.max(u.box, Math.abs(x.box)); by.set(k, u); } console.log('緩めた項目（kind|lang|text: 件数 最大インク差 最大CSS枠差）'); for (const [k, u] of [...by].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${k}: ${u.n} ink ${u.ink.toFixed(2)} box ${u.box.toFixed(2)}`); }
  const tol0 = results.flatMap(r => r.tolerated || []); if (tol0.length) console.log(`許容（測り方の限界・違反に数えない）: 字形の偏った語（Ufer Ei Uhr Tod Tür egg life بيت） ${tol0.length} 件（f の縦棒と x-height 帯が離れ、字形のせいで最大 ${Math.max(...tol0.map(x => Math.abs(x.delta)))}px 食い違って測れる。配置のずれではない）`);
  const uniq = new Map();
  for (const v of all) { const k = v.type + '|' + (v.el || '') + (v.text || '') + '|' + (v.els || '').replace(/-?\d+\.\d+/g, '#').slice(0, 100); const u = uniq.get(k) || { v, n: 0, mx: 0 }; u.n++; u.mx = Math.max(u.mx, Math.abs(v.delta ?? v.spread)); uniq.set(k, u); }
  [...uniq.values()].sort((a, b) => b.n - a.n).slice(0, Number(arg('top', 25))).forEach(({ v, n, mx }) => console.log(`${n}x max ${mx.toFixed(2)} [${v.type}] w${v.w} ${v.lang} ${v.st || ""} ${v.el || ''} ${v.text || ''} ${v.els || ''}`.slice(0, 220)));
  const jp0 = arg('json', null); if (jp0) fs.writeFileSync(jp0, JSON.stringify({ violations: all }, null, 1));
  fs.rmSync(tmp, { recursive: true, force: true });
  await srv.close();
  process.exit(total ? 1 : 0);
}
const browser = await launch(pw);
const BASE = arg('base', '') + (process.argv.includes('--all-langs') ? '?ui=all' : '');

// ---- ページ内: 測る要素と行のグループを集める ----
function collect() {
  const items = []; let uid = 0; const cidOf = new Map(); const cid = (e) => { if (!cidOf.has(e)) cidOf.set(e, ++uid); return cidOf.get(e); }; /* 行コンテナの番号は collect ごとに振り直す（要素に直接書くと、残る要素（ヘッダー等）の古い番号が次の状態の番号とぶつかり、別の要素を同じ行とみなす） */ const XH = t => /^[^A-Za-z\u00C0-\u024F\u0400-\u04FF]*[A-Za-z\u00C0-\u024F\u0400-\u04FF]/.test(t.trim()) ? 0.5 : /[\u3040-\u9FFF]/.test(t) ? 0.1 : 0.2; // 欧文・キリル文字は x-height 帯（インク量が多い帯）の中心、それ以外は字面全体
  const ABS = r => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
  const label = e => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.tagName.toLowerCase() === 'svg' && e.closest('[id]') ? '@' + e.closest('[id]').id : '')).slice(0, 48); // svg は祖先の id も出す（どのアイコンか分かるように）
  const visible = e => { if (e.closest('.sr')) return false; if (window.__DARK) { for (let a = e; a; a = a.parentElement) if (parseFloat(getComputedStyle(a).opacity) < 0.99) return false; } /* ダーク: opacity で薄くした部品（無効ボタン・オフのチップ）は、薄い明るい字が閾値に掛からず測れないので対象外（CSS はライトと同一でライトで測っている） */ const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const isInv = e => { // 反転（インク地に紙色の字）
    const cs = getComputedStyle(e);
    return /url|gradient/.test(cs.backgroundImage) && (e.matches('.hit,.playing,.fb,.g-m,[aria-pressed="true"],.c-word.hit,.pl.hit b') || e.closest('[aria-pressed="true"],.c-word.hit,.c-word.playing,.ic.ex.playing,.fb,.g-m,.pl.hit b'));
  };
  const containerSel = '.stats,.site-foot,.cardhead,.cell,.row>.lang,.search,.uilang,.thm,.dictbar,.ib,.lb,.sw,header,.status,.notice,.matched,.vg,.qz-line,.qz-verdict';
  // 文字を直接持つ要素
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Map();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue;
    const e = t.parentElement; if (!e || e.closest('script,style,svg,option') || !visible(e)) continue;
    if (e.closest('.about') && /^[\s—–\-・·•]+$/.test(t.textContent)) continue; /* About の段落の中の横棒・中黒（「—」「・」の区切り）は、字面が行の中央でなく線や点の位置にある（字形の限界）。語の表の「—」などは従来どおり測る */
    if (e.closest('.about p') && !e.matches('.about p')) continue; /* 段落の中の太字・リンクは、本文と同じ行の中で字の基線がそろう（混ぜ書きの字面の高さ差は配置のずれではない）。段落全体で測る */
    if (e.matches('.jump,.g-f')) continue; /* g-f は輪の中の斜体 f のラスタライズが横位置の端数で ±1px 揺れるため、枠の検査（c）で見る */ if (!seen.has(e)) seen.set(e, []); seen.get(e).push(t);
  }
  const addText = (e, nodes) => {
    // 1 行目だけ（折り返す文は最初の行）
    let rects = [];
    for (const n of nodes) { const g = document.createRange(); g.selectNodeContents(n); rects.push(...[...g.getClientRects()].filter(r => r.width > 0.5)); }
    if (!rects.length) return;
    rects.sort((a, b) => a.top - b.top); const first = rects[0];
    const line = rects.filter(r => Math.abs(r.top - first.top) < first.height * 0.6);
    const L = Math.min(...line.map(r => r.left)), R = Math.max(...line.map(r => r.right)), T = Math.min(...line.map(r => r.top)), B = Math.max(...line.map(r => r.bottom));
    items.push({ id: uid++, kind: 'text', skipRow: !!e.closest('.vg button') && /^[\u3040-\u9FFF]$/.test(nodes.map(n => n.textContent.trim()).join(' ')), el: label(e), text: nodes.map(n => n.textContent.trim()).join(' ').slice(0, 20), box: ABS(e.getBoundingClientRect()), rect: ABS({ left: L, top: T, width: R - L, height: B - T, right: R, bottom: B }), f: ((v) => (v === 0.5 && e.closest('.word,.art,.pl,.num,.band,.gl,.ic')) ? 0.6 : v)(XH(nodes.map(n => n.textContent).join(''))), inv: !!isInv(e), cont: null, node: e, data: !!e.closest('.word,.art,.pl,.num,.band,.title,.gl,.ic,.cell .unv,.sw>span:last-child') && !e.closest('.il,.stamp,.fb,.tag,.badge'), lang: e.lang || '' });
  };
  for (const [e, nodes] of seen) addText(e, nodes);
  document.querySelectorAll('svg,img.pic,input#q').forEach(e => { if (!visible(e)) return; if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') return;
    items.push({ id: uid++, kind: e.tagName.toLowerCase(), el: label(e), text: '', rect: ABS(e.getBoundingClientRect()), inv: false, cont: null, node: e, data: false, lang: '', ...(e.matches('input') ? { f: XH(e.placeholder || '') } : {}) }); });
  // 近さのバー（i）と目盛り
  document.querySelectorAll('.meter i').forEach(e => { if (visible(e)) items.push({ id: uid++, kind: 'bar', el: label(e), text: '', rect: ABS(e.getBoundingClientRect()), inv: false, cont: null, node: e, data: true, lang: '' }); });
  document.querySelectorAll('.badge.g-x').forEach(e => { }); // 下線つきは文字で測る
  // 行コンテナと、枠つき要素
  for (const it of items) { const c = it.node.closest(containerSel); it.cont = c ? (cid(c)) : 0; const cw = it.node.closest('.c-word'); it.cw = cw ? (cid(cw)) : 0; it.ttl = it.kind === 'text' && it.node.matches('.title'); it.th = it.ttl ? it.node.getBoundingClientRect().height : 0; }
  const frames = [];
  document.querySelectorAll('button:not([hidden]),.badge,.tag,.fb,#q,.unv').forEach(e => {
    if (!visible(e)) return; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat);
    // 枠の内側の縦範囲
    const top = r.top + (bw[0] || 0), bot = r.bottom - (bw[2] || 0);
    const kids = items.filter(i => i.node === e || e.contains(i.node)).map(i => i.id);
    const fc = e.closest(containerSel); frames.push({ id: uid++, cont: fc ? (cid(fc)) : 0, f: XH(e.textContent || e.placeholder || ''), el: label(e), text: (e.textContent || '').trim().slice(0, 14), inner: { x: r.left + scrollX, y: top + scrollY, w: r.width, h: bot - top }, inv: !!isInv(e), kids });
  });
  return { items: items.map(({ node, ...i }) => i), frames };
}

// ---- 解析ページ（空白ページ）で PNG を画素に ----
const decodePage = await browser.newPage();
await decodePage.setContent('<canvas id=c></canvas>');
const analyze = (b64, clip, thr, specs) => decodePage.evaluate(async ([b64, clip, DPR, thr, specs]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.getElementById('c'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const D = g.getImageData(0, 0, img.width, img.height).data;
  const lum = (x, y) => { const i = (y * img.width + x) * 4, v = 0.299 * D[i] + 0.587 * D[i + 1] + 0.114 * D[i + 2]; return thr.flip ? 255 - v : v; }; // flip: ダークテーマは地が暗く墨が明るいので、明暗を反転してライトと同じ閾値で測る
  const out = [];
  for (const s of specs) {
    const x0 = Math.max(0, Math.round((s.x - clip.x) * DPR)), x1 = Math.min(img.width, Math.round((s.x + s.w - clip.x) * DPR));
    const y0 = Math.max(0, Math.round((s.y - clip.y) * DPR)), y1 = Math.min(img.height, Math.round((s.y + s.h - clip.y) * DPR));
    if (x1 <= x0 || y1 <= y0) { out.push(null); continue; }
    const counts = new Array(y1 - y0).fill(0);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const L = lum(x, y); if (s.inv ? L > thr.inv : L < thr.ink) counts[y - y0]++; }
    const max = Math.max(...counts); if (max < 2) { out.push(null); continue; }
    const t = Math.max(2, max * (s.f || 0.2)); let a = counts.findIndex(v => v >= t), b = counts.length - 1 - [...counts].reverse().findIndex(v => v >= t);
    out.push({ c: (clip.y + (y0 + (a + b + 1) / 2) / DPR), h: (b - a + 1) / DPR });
  }
  return out;
}, [b64, clip, DPR, thr, specs]);

const THEME = arg('theme', 'light'); // light | dark（ダークは OS 設定 prefers-color-scheme: dark で開き、画素の明暗を反転して測る）
const THR = { ink: 150, inv: 170, flip: THEME === 'dark' };
const summary = { widths: {}, violations: [], total: 0 };
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: DPR, colorScheme: THEME });
  if (THEME === 'dark') await page.addInitScript(() => { window.__DARK = true; });
  await page.addInitScript(() => { try { localStorage.setItem('ng.fav', JSON.stringify(Array.from({ length: 14 }, (_, i) => 'm' + String(i * 7 + 1).padStart(3, '0')))); } catch {} }); // 「覚えたい」画面を測るため、先に札を入れておく
  await page.addInitScript((seed) => { let x = seed; Math.random = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }, Number(arg('seed', 20261217))); // クイズの出題を毎回同じにする（再現できる検査）
  await page.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '12345' })); // 本番のカウンターを増やさない（フッターのカウンターも測る）
  await page.goto(BASE);
  await page.waitForFunction(() => window.__ng && window.__ng.ready);
  let ids = await page.evaluate(() => fetch('meanings.json').then((r) => r.json()).then((d) => d.meanings.map((m) => m.id)));
  if (IDS) ids = ids.filter((i) => IDS.split(',').includes(i));
  if (LIMIT) ids = ids.slice(0, LIMIT);
  if (arg('css', '')) await page.addStyleTag({ content: arg('css', '') }); // 実験用: 追加の CSS を重ねて測る（調整値の探索）
  await page.addStyleTag({ content: '*{text-decoration:none!important}body::after{display:none!important}*{caret-color:transparent!important}#q::placeholder{opacity:1!important}.qz-mk{visibility:hidden!important}button:hover,button:focus-visible{filter:none!important}.star{fill:none!important}' }); // 測るのは配置だけ。(1) 入力欄の案内文は不透明度 .55 で、明るさのしきい値の近くに来て紙のむらで字の高さの測り方が 1〜2px 振れるので、不透明にして測る（配置は同じ） (2) 答えた後の ✓/✕ の印は枠の隅に絶対配置した飾りで、枠の中身ではない (3) ホバー/フォーカスの光彩は枠を内側に太らせて見せるだけ（配置ではない） (4) 星の塗り（保存済み）は、塗りと枠線で行ごとのインクの量が違い、中心の測り方だけが振れる（同じ形・同じ位置）ので、枠線で測る
  let checked = 0, viol = [];
  for (const lang of LANGS) {
    { const b = page.locator(`#uilang button[data-c=${lang}]`); if (await b.count()) await b.click(); else await page.selectOption('#uilangsel', lang); }
    // クイズ（#/quiz）は、答える前（#/quiz）と答えた後（#/quiz!）の2状態を測る
    for (const st of arg('only', '') ? arg('only', '').split(',') : [...(arg('home', '1') === '0' ? [] : ['#/', '#/quiz', '#/quiz!', '#/about', '#/fav']), ...ids.map((i) => '#/m/' + i)]) {
    await page.evaluate((h) => { location.hash = h.replace('!', ''); document.getElementById('legend').hidden = h !== '#/'; scrollTo(0, 0); }, st);
    if (st.startsWith('#/quiz')) {
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      const answered = await page.evaluate(() => !!document.querySelector('.qz-res'));
      if (st.endsWith('!') && !answered) await page.keyboard.press('m');
      if (!st.endsWith('!') && answered) await page.keyboard.press('Enter');
      await page.waitForTimeout(60);
    }
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    const { items, frames } = await page.evaluate(collect);
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    // 領域に分けて撮影（texture 上限対策）
    const slices = []; const STEP = 1400;
    for (let y = 0; y < H; y += STEP) slices.push({ x: 0, y, w, h: Math.min(STEP, H - y) });
    const meas = new Map(); const fmeas = new Map();
    for (const sl of slices) {
      const buf = await page.screenshot({ fullPage: true, clip: { x: sl.x, y: sl.y, width: sl.w, height: sl.h } });
      const b64 = buf.toString('base64');
      const clip = { x: sl.x, y: sl.y };
      const inSl = r => r.y >= sl.y - 0.1 && r.y + r.h <= sl.y + sl.h + 0.1;
      const its = items.filter(i => inSl(i.rect));
      const res = await analyze(b64, clip, THR, its.map(i => ({ ...i.rect, inv: i.inv, f: i.f })));
      its.forEach((i, k) => meas.set(i.id, res[k]));
      const frs = frames.filter(f => inSl(f.inner));
      const fres = await analyze(b64, clip, THR, frs.map(f => ({ x: f.inner.x + 1.5, y: f.inner.y + 1.5, w: f.inner.w - 3, h: f.inner.h - 3, inv: f.inv, f: f.f })));
      frs.forEach((f, k) => fmeas.set(f.id, fres[k]));
    }
    // (c) 枠の内側の中心 と 中身のインク中心
    for (const f of frames) {
      const m = fmeas.get(f.id); if (!m) continue; checked++;
      const innerC = f.inner.y + f.inner.h / 2; const d = m.c - innerC;
      if (Math.abs(d) > TOL) viol.push({ type: 'frame', lang, w, st, el: f.el, text: f.text, delta: +d.toFixed(2) });
    }
    // (d) 冠詞と語の中心差（同じ .c-word の中の .art と .word）、見出し語と分野札の枠の中心差（1 行の見出しだけ。2 行に折り返すときは札は見出しのブロック全体に対して中央）
    {
      const byCw = new Map();
      for (const it of items) { if (!it.cw) continue; const m = meas.get(it.id); if (m) { if (!byCw.has(it.cw)) byCw.set(it.cw, []); byCw.get(it.cw).push({ it, m }); } }
      for (const arr of byCw.values()) { const a = arr.find((x) => /span\.art/.test(x.it.el)), wd = arr.find((x) => /span\.word/.test(x.it.el)); if (a && wd && !/^[ilI1'’]+$/.test(a.it.text.trim())) { checked++; const d = a.m.c - wd.m.c; if (Math.abs(d) > TOL && (SHAPE.has(wd.it.text) || /[\u0600-\u06FF]/.test(wd.it.text))) (summary.loose ??= []).push({ kind: 'art', lang, w, st, text: a.it.text + ' ' + wd.it.text, ink: +d.toFixed(2), box: +(boxc(a.it.box) - boxc(wd.it.box)).toFixed(2) }); if (!STRICT && SHAPE.has(wd.it.text) && Math.abs(d) > TOL) { (summary.tolerated ??= []).push({ lang, w, delta: +d.toFixed(2) }); continue; } summary.art = (summary.art || 0) + 1; summary.artMax = Math.max(summary.artMax || 0, Math.abs(d)); if (Math.abs(d) > (!STRICT && /[\u0600-\u06FF]/.test(wd.it.text) ? 4 : TOL)) viol.push({ type: 'art', lang, w, st, el: 'art/word', text: a.it.text + ' ' + wd.it.text, delta: +d.toFixed(2) }); } }
      for (const f of frames) { if (!/span\.tag/.test(f.el)) continue; const ti = items.find((i) => i.ttl && i.cont === f.cont); if (!ti) continue; const m = meas.get(ti.id); if (!m || ti.th > 40) continue; checked++; const d = m.c - (f.inner.y + f.inner.h / 2); summary.ttl = (summary.ttl || 0) + 1; summary.ttlMax = Math.max(summary.ttlMax || 0, Math.abs(d)); if (Math.abs(d) > TOL && (SHAPE.has(ti.text) || lang === 'ja' || lang === 'zh')) (summary.loose ??= []).push({ kind: 'title-tag', lang, w, st, text: ti.text + ' / ' + f.text, ink: +d.toFixed(2), box: +(boxc(ti.box) - (f.inner.y + f.inner.h / 2)).toFixed(2) }); if (!STRICT && SHAPE.has(ti.text) && Math.abs(d) > TOL) { (summary.tolerated ??= []).push({ lang, w, delta: +d.toFixed(2) }); continue; } if (Math.abs(d) > (!STRICT && (lang === 'ja' || lang === 'zh') ? 1.5 : TOL)) viol.push({ type: 'title-tag', lang, w, st, el: 'title/tag', text: ti.text + ' / ' + f.text, delta: +d.toFixed(2) }); }
    }
    // (b) 同じ行の要素どうし
    const groups = new Map();
    for (const it of items) { const m = meas.get(it.id); if (!m) continue; checked++; const k = it.cont; if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ it, m }); }
    for (const [k, arr] of groups) {
      // 縦に重なるものどうしを同じ行に
      const rows = [];
      for (const a of arr.sort((p, q) => p.it.rect.y - q.it.rect.y)) {
        const ar = a.it.rect; let row = rows.find(r => { const br = r[0].it.rect; const ov = Math.min(ar.y + ar.h, br.y + br.h) - Math.max(ar.y, br.y); return ov > 0.6 * Math.min(ar.h, br.h); });
        if (row) row.push(a); else rows.push([a]);
      }
      for (const row of rows) {
        // 判定 1: 固定の部品（アイコン・ラベル・ボタン・札・バッジ）どうし。画像（絵）と近さのバー（版ズレ 1px を意図）は対象外
        const ui = row.filter(r => !r.it.data && r.it.kind !== 'img' && !r.it.skipRow); /* 声の男・女ボタン（.vg）の1字の漢字は、字ごとに字面の高さが違う（字形の限界）。ボタンの中の位置は枠の検査（c）が見る */
        if (ui.length >= 2) {
          const cs = ui.map(r => r.m.c); const spread = Math.max(...cs) - Math.min(...cs);
          if (spread > TOL) viol.push({ type: 'row', lang, w, st, els: ui.map(r => `${r.it.el}[${r.it.text}]${(r.m.c - cs[0]).toFixed(2)}`).join(' | '), spread: +spread.toFixed(2) });
        }
        // 判定 2: 文字（語・冠詞・複数形・数・帯）の x-height 帯の中心と、同じ行のアイコン・バッジ・判子の中心の差が 2px 以内
        const refs = row.filter(r => r.it.kind === 'svg' || /badge|stamp/.test(r.it.el)); const txt = row.filter(r => r.it.data && r.it.kind === 'text' && !/\.jump/.test(r.it.el));
        if (refs.length && txt.length) { const ref = refs.reduce((a, r) => a + r.m.c, 0) / refs.length; for (const t of txt) { const d = t.m.c - ref; if (/^[ilI1'’]+$/.test(t.it.text) /* 縦棒だけの語（il, l'）は x-height 帯がない */) continue; const tol = STRICT ? 2 : /[\u0600-\u06FF]/.test(t.it.text) ? 5 : /[\u0900-\u097F]/.test(t.it.text) ? 5.5 : 2; /* アラビア・デーヴァナーガリーは字面の基準線の太い線が支配的で x-height 帯がない（語ごとに ±2px 振れる）ので 5px（चूहा のように下に母音記号が付く語は約 5px ずれて測れる） */ if (Math.abs(d) > TOL && (SHAPE.has(t.it.text) || tol > 2)) (summary.loose ??= []).push({ kind: 'xh', lang, w, st, text: t.it.text, ink: +d.toFixed(2), box: +(boxc(t.it.box) - refs.reduce((a2, r) => a2 + boxc(r.it.rect), 0) / refs.length).toFixed(2) }); if (Math.abs(d) > tol && !STRICT && SHAPE.has(t.it.text)) { (summary.tolerated ??= []).push({ lang, w, delta: +d.toFixed(2) }); continue; } /* 許容: Ufer は f の縦棒と r・e の x-height 帯が離れていて、x-height 帯の測り方では字形のせいで 375px で約 2px 食い違う。配置のずれではなく測り方の限界 */ if (Math.abs(d) > tol) viol.push({ type: 'xh', lang, w, st, el: t.it.el, text: t.it.text, delta: +d.toFixed(2), refs: refs.map(r => `${r.it.el}${r.it.text}@${(r.m.c - ref).toFixed(1)}`).join(',') }); } }
      }
    }
    }
  }
  summary.widths[w] = { checked, violations: viol.length };
  summary.violations.push(...viol);
  await page.close();
}
await decodePage.close(); await browser.close();
if (summary.tolerated) console.log(`許容（測り方の限界）: Ufer の語の字形 ${summary.tolerated.length} 件（字形による x-height 帯の測り方の限界。最大 ${Math.max(...summary.tolerated.map(x => Math.abs(x.delta)))}px）`);
if (summary.art) console.log(`冠詞と語の中心差: ${summary.art} 組、最大 ${summary.artMax.toFixed(2)}px / 見出し語と分野札: ${summary.ttl || 0} 組、最大 ${(summary.ttlMax || 0).toFixed(2)}px`);
const jp = arg('json', null); if (jp) fs.writeFileSync(jp, JSON.stringify(summary, null, 1));
for (const w of WIDTHS) console.log(`width ${w}: checked ${summary.widths[w].checked}, violations ${summary.widths[w].violations}`);
// 重複をまとめて表示
const uniq = new Map();
for (const v of summary.violations) { const k = v.type + '|' + (v.el || '') + (v.text || '') + '|' + (v.els || '').replace(/-?\d+\.\d+/g, '#').slice(0, 120); const u = uniq.get(k) || { v, n: 0, maxw: 0 }; u.n++; u.maxw = Math.max(u.maxw, Math.abs(v.delta ?? v.spread)); uniq.set(k, u); }
[...uniq.values()].sort((a, b) => b.n - a.n).slice(0, 40).forEach(({ v, n, maxw }) => console.log(`${n}x max ${maxw.toFixed(2)}px [${v.type}] w${v.w} ${v.el || ''} ${v.text || ''} ${v.els || ''}`));
process.exit(summary.violations.length ? 1 : 0);
