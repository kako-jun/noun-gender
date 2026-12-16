// 実ブラウザでの golden path 確認（1280px・375px）。
// 使い方: node scripts/smoke_site.mjs [--base URL]   （既定は dist/ を自前の静的サーバーで配る。先に scripts/build_site.py）
// 確認: 一覧→検索→結果→多義語リンク→戻る→言語切替（保存・ar は rtl）→音声ボタン→ランダム→共有URLを直に開く→コンソールエラー無し
import path from 'path';
import { fileURLToPath } from 'url';
import { loadPlaywright, launch } from './lib/browser.mjs';
import { startServer } from './lib/static_server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const pw = loadPlaywright();
let base = arg('base', ''), srv = null;
if (!base) { srv = await startServer(path.resolve(here, '..', 'dist')); base = srv.url; }
if (!base.endsWith('/')) base += '/';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fails++; };
const browser = await launch(pw);
try {
  const data = await (await fetch(base + 'meanings.json')).json();
  // 多義語（複数の意味に出る同じ綴りの語）を探す。無ければ最初の語。
  const seen = new Map(); let poly = null, first = null;
  for (const m of data.meanings) for (const [c, ws] of Object.entries(data.langs ? m.words : {})) for (const w of ws) {
    first ??= { id: m.id, word: w.word };
    const k = c + ':' + w.word; if (seen.has(k) && seen.get(k) !== m.id && !poly) poly = { word: w.word, c, id: seen.get(k) }; if (!seen.has(k)) seen.set(k, m.id);
  }
  const q = poly ? poly.word : first.word;
  console.log(`data: ${data.meanings.length} meanings; query=${q}; polysemous=${poly ? 'yes' : 'no'}`);

  for (const width of [1280, 375]) {
    console.log(`--- width ${width}`);
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    const ready = () => page.waitForFunction(() => window.__ng && window.__ng.ready, null, { timeout: 8000 });
    const cards = () => page.locator('#list .card').count();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

    await page.goto(base); await ready();
    ok((await page.evaluate(() => document.documentElement.lang)) === 'ja', 'ブラウザの言語(ja)が既定の見る言語');
    ok((await cards()) >= 1, '一覧にカードが出る');
    ok((await page.locator('h1').innerText()) === 'Noun Gender', 'ブランド名は Noun Gender');

    await page.fill('#q', q); await page.waitForTimeout(100);
    ok((await cards()) >= 1, `検索「${q}」で結果が出る`);
    ok(decodeURIComponent(new URL(page.url()).hash) === '#/q/' + q, '検索が URL（#/q/…）に反映される');
    ok(!(await overflow()), '横にはみ出さない（検索結果）');

    if (poly) {
      const n0 = await cards(), h0 = new URL(page.url()).hash;
      await page.locator('.word.link').first().click(); await page.waitForTimeout(100);
      const h1 = new URL(page.url()).hash;
      ok(h1.startsWith('#/q/') && (await cards()) >= 1, '多義語リンクで別の検索へ移る');
      ok(!(await page.locator('#back').isDisabled()), '戻るボタンが有効になる');
      await page.click('#back'); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === h0 && (await cards()) === n0, '戻るで直前の結果に戻る');
      await page.goForward(); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === h1, '進むが効く');
    }

    // 冠詞つき・複数形・定義文でも引ける（データから例を探す）
    const withPl = data.meanings.flatMap((m) => (m.words.fr || []).filter((w) => w.plural && w.pluralArticle).map((w) => ({ id: m.id, q: `${w.pluralArticle} ${w.plural}`.replace(/' /, "'") })))[0];
    if (withPl) { await page.fill('#q', withPl.q); await page.waitForTimeout(100); ok((await page.locator(`#list .card[data-id=${withPl.id}]`).count()) === 1, `冠詞つきの複数形「${withPl.q}」で引ける`); }
    const gl = data.meanings.find((m) => m.gloss.ja);
    if (gl) { const gq = gl.gloss.ja.slice(0, 4); await page.fill('#q', gq); await page.waitForTimeout(100); ok((await page.locator(`#list .card[data-id=${gl.id}]`).count()) === 1, `定義文「${gq}」で引ける`); }
    await page.fill('#q', q); await page.waitForTimeout(100);

    await page.click('#views button[data-c=fr]');
    ok((await page.evaluate(() => document.documentElement.lang)) === 'fr', '言語切替（fr）');
    ok((await page.evaluate(() => localStorage.getItem('ng.view'))) === 'fr', '選択が localStorage に保存される');
    await page.reload(); await ready();
    ok((await page.evaluate(() => document.documentElement.lang)) === 'fr', '再読み込み後も fr');
    await page.click('#views button[data-c=ar]');
    ok((await page.evaluate(() => document.documentElement.dir)) === 'rtl', 'ar は dir=rtl');
    ok(!(await overflow()), 'ar で横にはみ出さない');
    await page.click('#views button[data-c=ja]');

    ok((await page.locator('#list .spk').count()) >= 1, '音声ボタンが DOM にある');
    ok((await page.locator('#list .cp').count()) >= 1, 'コピーボタンがある');

    await page.fill('#q', ''); await page.waitForTimeout(100);
    ok(new URL(page.url()).hash === '#/', '検索を空にすると一覧に戻る');
    await page.click('#rnd'); await page.waitForTimeout(100);
    ok(/^#\/m\/m\d+$/.test(new URL(page.url()).hash) && (await cards()) === 1, 'ランダムで1つの意味へ');

    // 共有 URL を新しいタブで直に開く
    for (const hash of [`#/m/${first.id}`, '#/q/' + encodeURIComponent(q)]) {
      const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(String(e)));
      await p2.goto(base + hash); await p2.waitForFunction(() => window.__ng && window.__ng.ready);
      ok((await p2.locator('#list .card').count()) >= 1, `共有 URL を直に開ける ${decodeURIComponent(hash)}`);
      await p2.close();
    }
    const p3 = await ctx.newPage(); await p3.goto(base + '#/m/m999'); await p3.waitForFunction(() => window.__ng && window.__ng.ready);
    ok((await p3.locator('#empty').isVisible()), '存在しない意味は「見つからない」表示'); await p3.close();
    ok(errors.length === 0, `コンソールエラー無し${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  if (srv) await srv.close();
}
console.log(fails ? `FAILED ${fails}` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
