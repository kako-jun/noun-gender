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
const { DICT_LANG_ORDER: ORDER } = await import(path.resolve(here, '..', 'site', 'js', 'i18n.js'));
const QZ = await import(path.resolve(here, '..', 'site', 'js', 'quiz.js'));
let base = arg('base', ''), srv = null;
if (!base) { srv = await startServer(path.resolve(here, '..', 'dist')); base = srv.url; }
if (!base.endsWith('/')) base += '/';
const ALL = process.argv.includes('--all-langs'); // 非公開の言語も確認する（?ui=all で全言語を選べる）
const ENTRY = ALL ? base + '?ui=all' : base;

// UI言語の切替（2言語はセグメントのボタン、3言語以上はプルダウン）
const setUi = async (page, c) => { const b = page.locator(`#uilang button[data-c=${c}]`); if (await b.count()) await b.click(); else await page.selectOption('#uilangsel', c); };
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

  // ---- クイズの出題プール（全データを走査して検査）と抽出の偏り（画面に依存しない部分。site/js/quiz.js をそのまま読む）----
  {
    const NOG = new Set(['ja', 'en', 'zh']);
    const gendered = data.langs.filter((l) => l.g).map((l) => l.c).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const pool = QZ.buildPool(data.meanings, gendered);
    // 独立に数え直す（buildPool の条件と別の書き方で）
    let expect = 0, bad = [];
    for (const m of data.meanings) for (const [c, ws] of Object.entries(m.words)) for (const w of ws) {
      const elig = !NOG.has(c) && ['m', 'f', 'n'].includes(w.gender) && w.checked === true && w.gender !== 'mf' && w.gender !== '—';
      if (elig) expect++;
    }
    ok(pool.length === expect && pool.length > 100, `クイズ: 出題プールの大きさが独立に数えた対象と一致 (${pool.length}/${expect})`);
    for (const p of pool) {
      const w = data.meanings[p.mi].words[p.c][p.wi];
      if (NOG.has(p.c) || !['m', 'f', 'n'].includes(w.gender) || w.gender === 'mf' || w.gender === '—' || !w.checked || w.gender !== p.g || !(QZ.LANG_GENDERS[p.c] || []).includes(p.g)) bad.push(p.key);
    }
    ok(bad.length === 0, `クイズ: プールに ja・en・zh・mf・「—」・未検証・選択肢に無い性の語が混ざらない (${bad.slice(0, 3).join(',')})`);
    ok(new Set(pool.map((p) => p.key)).size === pool.length, 'クイズ: プールの語の重複なし');
    ok(JSON.stringify(Object.keys(QZ.LANG_GENDERS)) === JSON.stringify(gendered), `クイズ: 性のある言語の表がデータと一致 (${gendered.join(' ')})`);
    ok(data.meanings.every((m) => !pool.some((p) => data.meanings[p.mi] === m) || m.gloss.en || m.gloss.ja), 'クイズ: 出題される意味には定義がある');
    const rec = () => { let x = 12345; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; };
    const sim = (langs, n) => {
      const r = rec(), cnt = { m: 0, f: 0, n: 0 }, recent = [], lim = QZ.recentLimit(pool, langs); let dup = 0;
      for (let i = 0; i < n; i++) { const it = QZ.pickItem(pool, langs, recent, r); cnt[it.g]++; if (recent.includes(it.key)) dup++; recent.push(it.key); while (recent.length > lim) recent.shift(); }
      return { m: cnt.m / n, f: cnt.f / n, n: cnt.n / n, dup };
    };
    let r1 = sim(gendered, 30000);
    ok(Math.abs(r1.m - 1 / 3) < 0.02 && Math.abs(r1.f - 1 / 3) < 0.02 && Math.abs(r1.n - 1 / 3) < 0.02, `クイズ: 全言語の出題で性が均等 (m ${r1.m.toFixed(3)} f ${r1.f.toFixed(3)} n ${r1.n.toFixed(3)})`);
    ok(r1.dup === 0, `クイズ: 直近の語は出ない (重複 ${r1.dup})`);
    r1 = sim(['fr', 'es', 'it', 'pt', 'ar', 'hi'], 20000);
    ok(r1.n === 0 && Math.abs(r1.m - 0.5) < 0.02 && Math.abs(r1.f - 0.5) < 0.02, `クイズ: n の無い言語だけなら m/f が半々 (m ${r1.m.toFixed(3)} f ${r1.f.toFixed(3)} n ${r1.n})`);
    r1 = sim(['de'], 20000);
    ok(Math.abs(r1.n - 1 / 3) < 0.02, `クイズ: 独語だけでも性が均等 (n ${r1.n.toFixed(3)})`);
    const dl = new Set(Array.from({ length: 3000 }, () => QZ.pickItem(pool, ['ru'], [], Math.random).c));
    ok(dl.size === 1 && dl.has('ru'), 'クイズ: 選んだ言語の語だけが出る');
    ok(JSON.stringify(QZ.normLangs([], gendered)) === JSON.stringify(gendered) && JSON.stringify(QZ.normLangs(['zz'], gendered)) === JSON.stringify(gendered) && JSON.stringify(QZ.normLangs(['hi', 'fr'], gendered)) === JSON.stringify(['fr', 'hi']), 'クイズ: 出題言語は空・不正なら全部、並びは辞書言語順');
    ok(JSON.stringify(QZ.toggleLang(['fr'], 'fr', gendered)) === '["fr"]' && JSON.stringify(QZ.toggleLang(['fr', 'de'], 'fr', gendered)) === '["de"]' && JSON.stringify(QZ.resetLangs(gendered)) === '["fr"]', 'クイズ: 全部オフは作れない・すべて解除は先頭だけ残す');
    const mem = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = v; } });
    const o1 = {}; const s1 = QZ.loadStore(mem(o1), gendered);
    ok(s1.ok && s1.best === 0 && s1.langs.length === gendered.length && JSON.parse(o1['ng.quiz']).best === 0, 'クイズ: 保存の初期値');
    s1.best = 7; s1.langs = ['de']; QZ.saveStore(mem(o1), s1); const s2 = QZ.loadStore(mem(o1), gendered);
    ok(s2.best === 7 && JSON.stringify(s2.langs) === '["de"]', 'クイズ: 自己ベストと出題言語が保存・復元される');
    const s3 = QZ.loadStore(mem({ 'ng.quiz': '{broken' }), gendered); ok(!s3.ok && s3.langs.length === gendered.length && QZ.saveStore(mem({}), s3) === false, 'クイズ: 壊れた値なら保存を止めて既定で動く');
    const s4 = QZ.loadStore({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }, gendered); ok(!s4.ok && s4.langs.length === gendered.length, 'クイズ: 保存が使えなくても既定で動く');
  }

  for (const width of [1280, 375]) {
    console.log(`--- width ${width}`);
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    // 本番のカウンターを叩かない: nostalgic の API は全部スタブ（累計を増やさない）
    let visitHits = 0; const visitUrls = []; await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => { visitHits++; visitUrls.push(r.request().url()); r.fulfill({ status: 200, contentType: 'text/plain', body: '4321' }); });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    const ready = () => page.waitForFunction(() => window.__ng && window.__ng.ready, null, { timeout: 8000 });
    const cards = () => page.locator('#list .card').count();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

    await page.goto(ENTRY); await ready();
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

    await setUi(page, 'en');
    ok((await page.evaluate(() => document.documentElement.lang)) === 'en', '言語切替（en）');
    ok((await page.evaluate(() => localStorage.getItem('ng.ui'))) === 'en', '選択が localStorage に保存される');
    await page.reload(); await ready();
    ok((await page.evaluate(() => document.documentElement.lang)) === 'en', '再読み込み後も en');
    ok((await page.locator(ALL ? '#uilangsel option' : '#uilang button[data-c]').count()) === (ALL ? 11 : 2), `切替に並ぶ言語の数（${ALL ? 11 : 2}）`);
    const vb = await page.locator('#uilang').boundingBox(), hb = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('h1')); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width }; });
    ok(vb.x + vb.width <= width && vb.x >= 0 && (vb.y + vb.height <= hb.y + 1 || vb.x >= hb.x + hb.width || vb.x + vb.width <= hb.x), '右上の言語切替がロゴと重ならず画面内');
    // 非公開の言語は保存値でも選べない
    await page.evaluate(() => localStorage.setItem('ng.ui', 'fr')); await page.reload(); await ready();
    ok(!ALL ? ['ja', 'en'].includes(await page.evaluate(() => document.documentElement.lang)) : true, '保存値が非公開の言語なら ja/en に落ちる');
    await page.evaluate(() => localStorage.setItem('ng.ui', 'en'));
    if (ALL) {
      await setUi(page, 'ar');
      ok((await page.evaluate(() => document.documentElement.dir)) === 'rtl', 'ar は dir=rtl');
      ok(!(await overflow()), 'ar で横にはみ出さない');
    }
    await setUi(page, 'ja');

    ok((await page.locator('#list .spk').count()) >= 1, '音声ボタンが DOM にある');
    ok((await page.locator('#list .cp').count()) >= 1, 'コピーボタンがある');

    await page.fill('#q', ''); await page.waitForTimeout(100);
    ok(new URL(page.url()).hash === '#/', '検索を空にすると一覧に戻る');
    const xShown = () => page.evaluate(() => getComputedStyle(document.getElementById('qx')).display !== 'none');
    ok(!(await xShown()), '入力が空なら×は出ない');
    await page.fill('#q', q); await page.waitForTimeout(100);
    ok(await xShown(), '入力があると×が出る');
    const xb = await page.locator('#qx').boundingBox(), qb = await page.locator('#q').boundingBox();
    ok(xb.width >= 40 && xb.height >= 40, '×のタップ領域が約44px');
    await page.click('#qx'); await page.waitForTimeout(100);
    ok((await page.inputValue('#q')) === '' && new URL(page.url()).hash === '#/' && !(await xShown()), '×で入力が空になり検索が解除される');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'q'), '×の後フォーカスは入力欄');
    await page.click('#rnd'); await page.waitForTimeout(100);
    ok(/^#\/m\/m\d+$/.test(new URL(page.url()).hash) && (await cards()) === 1, 'ランダムで1つの意味へ');

    // 覚えたい（localStorage ng.fav。ブラウザ内だけ）: 付ける→件数→#/fav→リロードで残る→外す→0件案内
    {
      const favN = () => page.evaluate(() => document.querySelector('#favlist .fn').textContent);
      const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('ng.fav') || 'null'));
      const mid = new URL(page.url()).hash.slice(4);
      const star = page.locator('#list .card .fav');
      ok((await favN()) === '0' && (await page.evaluate(() => localStorage.getItem('ng.fav'))) === '[]', '覚えたい: 初期は 0 件・空配列');
      ok((await star.getAttribute('aria-pressed')) === 'false' && !!(await star.getAttribute('aria-label')), '覚えたい: 星は未選択（aria-pressed=false・ラベルあり）');
      await star.click();
      ok((await star.getAttribute('aria-pressed')) === 'true' && (await favN()) === '1' && JSON.stringify(await stored()) === JSON.stringify([mid]), '覚えたい: 付けると aria-pressed=true・件数 1・ng.fav に意味ID');
      await page.click('#favlist'); await page.waitForTimeout(100);
      ok(new URL(page.url()).hash === '#/fav' && (await cards()) === 1 && (await page.locator(`#list .card[data-id=${mid}]`).count()) === 1, '覚えたい: #/fav に保存した意味が出る');
      ok(!(await overflow()), '覚えたい: 横にはみ出さない（#/fav）');
      await page.reload(); await ready();
      ok(new URL(page.url()).hash === '#/fav' && (await cards()) === 1 && (await favN()) === '1', '覚えたい: リロードで残る');
      await page.keyboard.press('Escape'); await page.waitForTimeout(100);
      ok(new URL(page.url()).hash === '#/', '覚えたい: Esc で一覧へ戻る');
      await page.click('#favlist'); await page.waitForTimeout(100);
      await page.locator('#list .card .fav').click(); await page.waitForTimeout(100);
      ok((await favN()) === '0' && JSON.stringify(await stored()) === '[]', '覚えたい: 外すと件数 0・ng.fav が空');
      await page.reload(); await ready();
      ok((await cards()) === 0 && (await page.locator('#empty').isVisible()) && /星/.test(await page.locator('#empty').innerText()), '覚えたい: 0 件のときは星の付け方の案内');
      // 存在しない意味ID（データから消えた等）は一覧・件数で無視
      await page.evaluate((id) => localStorage.setItem('ng.fav', JSON.stringify(['m99999', id])), mid); await page.reload(); await ready();
      ok((await cards()) === 1 && (await favN()) === '1', '覚えたい: 存在しない意味IDは無視');
      await page.evaluate(() => localStorage.removeItem('ng.fav')); await page.goto(ENTRY); await ready();
      // 使えない・壊れた値: 静かに無効化して他を壊さない
      await page.evaluate(() => localStorage.setItem('ng.fav', '{broken')); await page.reload(); await ready();
      ok((await page.locator('.fav').count()) === 0 && !(await page.locator('#favlist').isVisible()) && (await cards()) >= 1, '覚えたい: 壊れた値なら星と一覧ボタンを出さない（他は動く）');
      ok((await page.evaluate(() => localStorage.getItem('ng.fav'))) === '{broken', '覚えたい: 壊れた値は上書きしない');
      await page.evaluate(() => localStorage.removeItem('ng.fav')); await page.goto(ENTRY); await ready();
      const ctx2 = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
      await ctx2.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
      await ctx2.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '1' }));
      const p2 = await ctx2.newPage(); const e2 = []; p2.on('pageerror', (e) => e2.push(String(e)));
      await p2.goto(ENTRY); await p2.waitForFunction(() => window.__ng && window.__ng.ready);
      ok((await p2.locator('#list .card').count()) >= 1 && (await p2.locator('.fav').count()) === 0 && !(await p2.locator('#favlist').isVisible()) && e2.length === 0, '覚えたい: localStorage が使えなくても壊れない（星・一覧ボタンは出ない）');
      await p2.goto(ENTRY + '#/fav'); await p2.waitForTimeout(300);
      ok((await p2.locator('#list .card').count()) === 0 && (await p2.locator('#empty').isVisible()) && e2.length === 0, '覚えたい: 保存できない環境の #/fav は案内だけ');
      await ctx2.close();
      await page.goto(ENTRY); await ready();
      await page.click('#rnd'); await page.waitForTimeout(100);
    }

    // 「なし」の記号の規則: 空白＝その言語に概念が無い／「—」＝概念はあるが値が無い（docs/site-architecture.md「表示規約」）
    {
      const g = (c, pred) => { for (const m of data.meanings) for (const w of m.words[c] || []) if (pred(w)) return { id: m.id, w }; return null; };
      const hasG = new Set(data.langs.filter((l) => l.g).map((l) => l.c));
      ok(['fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi'].every((c) => hasG.has(c)) && hasG.size === 8, '性のある言語の表（HAS.gender）がデータの langs と一致');
      await page.goto(ENTRY + '#/m/' + first.id); await ready();
      if (width < 1040) { // スマホ〜タブレット幅: 単数形の性バッジは語のすぐ右（列の右端に離れない）。複数形側（約10px）と同程度
        const gaps = await page.evaluate(() => [...document.querySelectorAll('.cell')].map((c) => { const w = c.querySelector('.c-word'), b = c.querySelector('.c-badge .badge'); if (!w || !b) return null; const wr = w.getBoundingClientRect(), br = b.getBoundingClientRect(); return getComputedStyle(c).direction === 'rtl' ? wr.left - br.right : br.left - wr.right; }).filter((x) => x !== null));
        ok(gaps.length > 0 && Math.max(...gaps) <= 12, `${width}px: 単数形の性バッジが語のすぐ右（最大 ${Math.max(...gaps).toFixed(1)}px）`);
      }
      const rowsOf = (c) => page.locator(`#list .row[data-lang=${c}]`);
      for (const c of ['ja', 'zh']) ok((await rowsOf(c).locator('.nm').count()) === 0 && !(await rowsOf(c).allInnerTexts()).join('').includes('—'), `${c} の語行に「—」が出ない`);
      ok((await rowsOf('en').locator('.badge, .art .nm').count()) === 0, 'en の語行に性バッジ・冠詞の「—」が出ない');
      const dePl = g('de', (w) => w.plural), ruPl = g('ru', (w) => w.gender === '—' && w.plural === null);
      for (const [c, x] of [['de', dePl], ['ru', ruPl]]) {
        if (!x) { ok(false, `${c} に対象の語がデータに無い`); continue; }
        await page.goto(ENTRY + '#/m/' + x.id); await ready();
        const cell = rowsOf(c).locator('.cell').filter({ has: page.locator(`.word`, { hasText: x.w.word }) }).first();
        if (c === 'de') ok((await cell.locator('.pl .nm').count()) === 1 && (await cell.locator('.pl .nm').innerText()) === '—', `de の複数形「${x.w.plural}」の性は「—」（複数に性の区別なし）`);
        else ok((await cell.locator('.c-badge .nm').count()) === 1 && (await cell.locator('.c-badge .nm').innerText()) === '—', `ru の複数専用語「${x.w.word}」の性は「—」`);
      }
      const cps = await page.locator('#list .tool.cp, #list .spk').evaluateAll((els) => els.map((e) => (e.dataset.copy ?? e.dataset.say ?? '')));
      ok(cps.length > 0 && cps.every((x) => !x.includes('—')), `コピー・音声の文に「—」が入らない (${cps.length}件)`);
      const nm = page.locator('#list .nm').first();
      if (await nm.count()) { await nm.click(); ok(await nm.evaluate((e) => e.classList.contains('open') && !!e.title && e.getAttribute('aria-label') === e.title), '「—」をタップすると理由が出る（title・aria-label も）'); await page.mouse.click(2, 2); }
      await page.goto(ENTRY + '#/'); await ready();
    }
    // Esc: 意味ページ→一覧は replace（戻るで意味ページに戻らない）
    {
      await page.goto(ENTRY + '#/'); await ready();
      await page.evaluate((id) => { location.hash = '#/m/' + id; }, first.id); await page.waitForTimeout(150);
      const len0 = await page.evaluate(() => history.length);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === '#/' && (await page.evaluate(() => history.length)) === len0, '意味ページで Esc → 一覧（履歴に積まない）');
    }
    // About（#/about）: フッターのリンクで開く・戻る／Esc で一覧に戻る・直アクセス・ja/en の本文・横はみ出しなし・外部リンク
    {
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
      await page.click('#aboutlink'); await page.waitForTimeout(150);
      const ab = () => page.evaluate(() => ({ h: location.hash, secs: document.querySelectorAll('#list .about .lb').length, h2: (document.querySelector('#list .about h2') || {}).textContent, lg: getComputedStyle(document.getElementById('legend')).display, dict: getComputedStyle(document.getElementById('dictbar')).display, back: document.getElementById('back').disabled, links: [...document.querySelectorAll('#list .about a')].map((a) => a.href), cards: document.querySelectorAll('#list .card').length, title: document.title, nm: document.querySelector('#list .about').textContent.includes('{n') }));
      let r = await ab();
      ok(r.h === '#/about' && r.secs === 7 && r.cards === 0 && r.lg === 'none' && r.dict === 'none' && !r.back && !r.nm, `フッターの「このサイトについて」で About が開く（7節・凡例と辞書言語の帯は隠れ、戻るが有効）(${r.h} ${r.secs})`);
      ok(r.h2 === 'このサイトについて' && /このサイトについて - Noun Gender/.test(r.title), `ja の見出しとタイトル (${r.title})`);
      ok(r.links.some((u) => u.includes('github.com/kako-jun/noun-gender')) && r.links.some((u) => u.includes('wiktionary.org')) && r.links.some((u) => u.includes('llll-ll.com')), 'リポジトリ・Wiktionary・作者サイトへのリンクがある');
      ok(!(await overflow()), `About: 横はみ出しなし (${width}px)`);
      await setUi(page, 'en'); await page.waitForTimeout(100);
      r = await ab(); ok(r.h2 === 'About this site' && r.h === '#/about', 'en に切り替えると本文が英語（URL は #/about のまま）');
      await page.click('#back'); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === '#/' && (await cards()) >= 1, 'About →「戻る」で一覧');
      await page.goto(ENTRY + '#/about'); await ready();
      r = await ab(); ok(r.secs === 7 && !r.back, '#/about に直アクセスしても開き、戻るが有効');
      const len0 = await page.evaluate(() => history.length);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === '#/' && (await page.evaluate(() => history.length)) === len0 && (await cards()) >= 1, 'About で Esc → 一覧（履歴に積まない）');
      await page.goto(ENTRY + '#/about'); await ready(); await page.click('#back'); await page.waitForTimeout(150);
      ok(new URL(page.url()).hash === '#/' && (await cards()) >= 1, '直アクセスした About の「戻る」→ 一覧');
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
    }
    // クイズ（#/quiz）: 1問ごとに、答えた直後にその場で正誤と正解が出る。10問で終了画面、間違いは復習一覧。キーボード・出題言語・保存
    {
      const truth = new Map(); // "言語:語" → 性の集合（データから。画面の正誤の突き合わせ用）
      for (const m of data.meanings) for (const [c, ws] of Object.entries(m.words)) for (const w of ws) { const k = c + ':' + w.word; if (!truth.has(k)) truth.set(k, new Set()); truth.get(k).add(w.gender); }
      const qs = () => page.evaluate(() => { const q = document.getElementById('qz-q'); return q ? { word: q.textContent, c: q.lang, chs: [...document.querySelectorAll('.qz-ch')].map((b) => b.dataset.g), res: !!document.querySelector('.qz-res') } : null; });
      const stat = () => page.evaluate(() => [...document.querySelectorAll('.qz-stats .tag')].map((x) => x.textContent));
      const lsq = () => page.evaluate(() => JSON.parse(localStorage.getItem('ng.quiz') || 'null'));
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
      ok((await page.evaluate(() => localStorage.getItem('ng.quiz'))) === null, 'クイズ: 開く前は ng.quiz に何も書かない');
      const qb = await page.locator('#quizbtn').boundingBox(), sb = await page.locator('.search').boundingBox(), rb = await page.locator('#rnd').boundingBox();
      ok(qb && qb.x >= sb.x && qb.x + qb.width <= sb.x + sb.width + 1 && qb.y >= sb.y && qb.y + qb.height <= sb.y + sb.height + 1 && Math.abs(qb.y - rb.y) < 6 + (width < 760 ? 0 : 0), `クイズ: 入口が検索バーの中（ランダムと同じ段）に収まる (${width}px)`);
      ok(qb.height >= 40 || width >= 760, 'クイズ: 入口のタップ領域');
      ok((await page.locator('#quizlink').count()) === 1 && (await page.evaluate(() => { const a = document.getElementById('aboutlink').getBoundingClientRect(), q = document.getElementById('quizlink').getBoundingClientRect(); return Math.abs(a.top - q.top) < 4 && Math.abs(a.left - q.right) < 40; })), 'クイズ: フッター中央の About の隣にもリンクがある');
      await page.click('#quizbtn'); await page.waitForTimeout(150);
      let st = await qs();
      ok(new URL(page.url()).hash === '#/quiz' && st && st.chs.length >= 2 && !st.res && st.word.length > 0, `クイズ: 入口で #/quiz が開き、答える前は結果を出さない (${st && st.word})`);
      const vis = await page.evaluate(() => ({ lg: getComputedStyle(document.getElementById('legend')).display, dict: getComputedStyle(document.getElementById('dictbar')).display, back: document.getElementById('back').disabled, h2: document.querySelector('#list .quiz h2').textContent, title: document.title, cards: document.querySelectorAll('#list .card').length, n: document.querySelectorAll('.qz-langs [data-qlang]').length, art: !!document.querySelector('.qz-card .art'), def: document.querySelector('.qz-def .gl').textContent.length }));
      ok(vis.lg === 'none' && vis.dict === 'none' && !vis.back && vis.h2 === '名詞の性当てクイズ' && /クイズ/.test(vis.title) && vis.cards === 1 && vis.n === 8 && vis.def > 3, 'クイズ: 凡例と辞書言語の帯は隠れ、戻るが有効、出題言語のチップ8つ・意味の定義が出る');
      ok(!(await overflow()), `クイズ: 横はみ出しなし (${width}px)`);
      ok(!/^\s*$/.test(await page.evaluate(() => document.querySelector('.qz-ask').textContent)) && (await page.locator('.qz-card .art').count()) === 0, 'クイズ: 出題語に冠詞は出ない');
      const q0 = await lsq(); ok(q0 && q0.best === 0 && q0.langs.length === 8, 'クイズ: ng.quiz の初期値（8言語・自己ベスト 0）');
      // 10問: 正解・不正解を意図して選ぶ（正しい性はデータから引く）。毎回、答えた直後（待ち時間なし）に結果が出ることを見る
      const plan = [true, false, true, true, true, false, true, true, true, true]; let streak = 0, best = 0, right = 0; const missed = [];
      for (let i = 0; i < 10; i++) {
        st = await qs(); const tr = [...(truth.get(st.c + ':' + st.word) || [])];
        if (!plan[i] && tr.length > 1) { plan[i] = true; } // 同じ綴りで性が分かれる語は、正解を選ぶ（不正解の判定が曖昧になるため）
        const g = plan[i] ? tr[0] : st.chs.find((x) => !tr.includes(x));
        const stBefore = await stat(); ok(stBefore[0].includes(`第 ${i + 1} 問`), `クイズ: 第 ${i + 1} 問の表示`);
        await page.locator(`.qz-ch[data-g=${g}]`).click();
        const r = await page.evaluate(() => { const res = document.querySelector('.qz-res'); return res ? { cls: res.className, text: res.textContent, ans: [...res.querySelectorAll('.qz-line')].map((l) => l.textContent), mk: (res.querySelector('.mk') || {}).textContent, badge: !!res.querySelector('.badge'), spk: !!res.querySelector('.spk'), star: !!res.querySelector('.fav'), link: (res.querySelector('a[data-nav]') || {}).getAttribute && res.querySelector('a[data-nav]').getAttribute('href'), live: document.getElementById('qz-live').textContent, focus: document.activeElement.className, right: [...document.querySelectorAll('.qz-ch.right')].map((b) => b.dataset.g), marks: [...document.querySelectorAll('.qz-ch .qz-mk')].filter((m) => { const c = getComputedStyle(m); return c.width === '18px' && (c.maskImage || c.webkitMaskImage || '').includes('svg'); }).length, label: document.querySelector('.qz-next').textContent } : null; });
        ok(!!r, `クイズ: 第 ${i + 1} 問、答えた直後にその場で結果が出る`);
        const wantRight = plan[i];
        ok(r.cls.includes(wantRight ? 'ok' : 'ng') && r.text.includes(wantRight ? '正解' : '不正解'), `クイズ: 正誤の文言（${wantRight ? '正解' : '不正解'}）`);
        ok(r.right.length === 1 && tr.includes(r.right[0]) && r.marks === (wantRight ? 1 : 2), 'クイズ: 正解の選択肢に印（アイコン）が付く（色だけに頼らない）');
        ok(r.mk.includes(st.word) && r.badge && r.link.startsWith('#/m/') && r.star && r.live.length > 3 && r.focus.includes('qz-next'), 'クイズ: 冠詞つき語・性・カードのリンク・読み上げ文・次へにフォーカス');
        if (wantRight) { streak++; right++; best = Math.max(best, streak); } else { streak = 0; missed.push(st.word); ok(r.ans.some((x) => x.includes('あなたの答え')), 'クイズ: 不正解では自分の答えを出す'); }
        ok(r.label === (i === 9 ? '結果を見る' : '次へ') && /根拠/.test(r.text), 'クイズ: 根拠・次へ（最後は結果を見る）');
        const sa = await stat(); ok(sa[1] === `連続正解 ${streak}` && sa[2] === `自己ベスト ${best}`, `クイズ: 連続正解・自己ベスト (${sa.join(' / ')})`);
        await page.click('.qz-next'); await page.waitForTimeout(30);
      }
      const ov = await page.evaluate(() => ({ score: document.querySelector('.qz-score').textContent, miss: [...document.querySelectorAll('.qz-miss')].map((li) => ({ w: li.querySelector('.mk').textContent, badge: !!li.querySelector('.badge'), star: !!li.querySelector('.fav'), link: li.querySelector('a[data-nav]').getAttribute('href'), mg: li.querySelector('.qz-mg').textContent.length })), btns: [...document.querySelectorAll('.qz-acts button')].map((b) => b.textContent) }));
      ok(ov.score === `${right} / 10 問正解` && ov.miss.length === missed.length && ov.btns.join() === 'もう一度,やめる', `クイズ: 10問で終了画面（${ov.score}）、「もう一度」「やめる」`);
      ok(missed.every((w, i) => ov.miss[i] && ov.miss[i].w.includes(w)) && ov.miss.every((x) => x.badge && x.star && x.link.startsWith('#/m/') && x.mg > 3), 'クイズ: 間違えた語が復習一覧に（冠詞つき語・性・意味・星）');
      ok(!(await overflow()), `クイズ: 終了画面で横はみ出しなし (${width}px)`);
      const sv = await lsq(); ok(sv.best === best && sv.langs.length === 8, `クイズ: 自己ベストが ng.quiz に保存される (${sv.best})`);
      if (ov.miss.length) { // 復習一覧の星で「覚えたい」に入る
        const mid = ov.miss[0].link.slice(4);
        await page.locator('.qz-miss .fav').first().click();
        ok((await page.evaluate(() => JSON.parse(localStorage.getItem('ng.fav') || '[]'))).includes(mid) && (await page.evaluate(() => document.querySelector('#favlist .fn').textContent)) !== '0', 'クイズ: 復習一覧の星で覚えたいに入る');
        await page.locator('.qz-miss .fav').first().click();
        await page.locator('.qz-miss a[data-nav]').first().click(); await page.waitForTimeout(100);
        ok(new URL(page.url()).hash === '#/m/' + mid && (await cards()) === 1, 'クイズ: 復習一覧のリンクでその意味のカードへ');
        await page.click('#back'); await page.waitForTimeout(100);
        ok(new URL(page.url()).hash === '#/quiz' && (await page.locator('.qz-score').count()) === 1, 'クイズ: カードから戻ると終了画面がそのまま残る');
      }
      await page.click('[data-qagain]'); await page.waitForTimeout(80);
      st = await qs(); const sa2 = await stat(); ok(st && !st.res && sa2[0].includes('第 1 問') && sa2[1] === `連続正解 ${streak}`, 'クイズ:「もう一度」で第1問から（連続正解は引き継ぐ）');
      await page.goto(ENTRY + '#/quiz'); await ready();
      await page.evaluate(() => localStorage.setItem('ng.quiz', JSON.stringify({ langs: ['fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi'], best: 3 })));
      await page.reload(); await ready();
      ok((await stat())[2] === '自己ベスト 3', 'クイズ: リロードしても自己ベストが残る');
      // キーボード: m・f・n で答える（その言語に無い性のキーは無視）・Enter で次へ・Esc で一覧
      st = await qs();
      if (!st.chs.includes('n')) { await page.keyboard.press('n'); ok(!(await qs()).res, 'クイズ: その言語に無い性（n）のキーは無視'); }
      await page.keyboard.press('m'); await page.waitForTimeout(30);
      ok((await qs()).res && !!(await page.evaluate(() => document.querySelector('.qz-res .qz-verdict').textContent)), 'クイズ: m キーで答えるとその場で結果が出る');
      await page.keyboard.press('f'); ok((await stat())[0].includes('第 1 問'), 'クイズ: 答えた後の f キーは無視（二重回答しない）');
      await page.keyboard.press('Enter'); await page.waitForTimeout(30);
      ok(!(await qs()).res && (await stat())[0].includes('第 2 問'), 'クイズ: Enter で次の問題へ');
      ok(await page.evaluate(() => document.activeElement.id === 'qz-q'), 'クイズ: 次の問題では出題語にフォーカス（読み上げ用）');
      await page.keyboard.press('Escape'); await page.waitForTimeout(100);
      ok(new URL(page.url()).hash === '#/' && (await cards()) >= 1, 'クイズ: Esc で一覧へ');
      await page.click('#quizbtn'); await page.waitForTimeout(100);
      ok((await stat())[0].includes('第 1 問'), 'クイズ: 入口から入り直すと第1問から');
      // 出題言語: すべて解除（先頭の言語だけ）・全部オフ不可・保存・辞書言語/UI言語と別
      await page.evaluate(() => { localStorage.setItem('ng.dict', JSON.stringify(['en', 'fr'])); });
      await page.click('[data-qreset]'); await page.waitForTimeout(50);
      const on = () => page.evaluate(() => [...document.querySelectorAll('.qz-langs [data-qlang]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.qlang));
      ok(JSON.stringify(await on()) === '["fr"]' && JSON.stringify((await lsq()).langs) === '["fr"]', 'クイズ: すべて解除は先頭の言語（fr）だけ残る・保存される');
      await page.click('[data-qlang=fr]'); ok(JSON.stringify(await on()) === '["fr"]', 'クイズ: 最後の1つは外せない（全部オフ不可）');
      for (let i = 0; i < 4; i++) { st = await qs(); ok(st.c === 'fr', `クイズ: 出題言語 fr だけが出る (${st.c})`); await page.keyboard.press('m'); await page.keyboard.press('Enter'); }
      await page.click('[data-qlang=ru]'); await page.click('[data-qlang=de]');
      ok(JSON.stringify(await on()) === '["fr","de","ru"]' && JSON.stringify((await lsq()).langs) === '["fr","de","ru"]', 'クイズ: 出題言語の並びは辞書言語と同じ（fr de ru）');
      await page.reload(); await ready();
      ok(JSON.stringify(await on()) === '["fr","de","ru"]', 'クイズ: 出題言語はリロードで残る');
      ok((await page.evaluate(() => localStorage.getItem('ng.dict'))) === '["en","fr"]' && (await page.evaluate(() => localStorage.getItem('ng.ui'))) === 'ja', 'クイズ: 辞書言語 ng.dict・UI言語 ng.ui は変わらない');
      await page.click('[data-qall]'); ok((await on()).length === 8, 'クイズ: すべて選択で8言語');
      // ja ⇄ en の切替で出題が保たれ、文言が変わる
      st = await qs(); await setUi(page, 'en'); await page.waitForTimeout(50);
      ok((await qs()).word === st.word && /Question 1 of 10/.test((await stat())[0]) && /Gender quiz/.test(await page.locator('.quiz h2').innerText()), 'クイズ: UI言語を切り替えても出題は同じで文言が英語になる');
      ok(!(await overflow()), `クイズ: en でも横はみ出しなし (${width}px)`);
      await setUi(page, 'ja');
      await page.evaluate(() => localStorage.removeItem('ng.dict'));
      // About の使い方に1行
      await page.goto(ENTRY + '#/about'); await ready();
      ok(/クイズ/.test(await page.locator('#list .about').innerText()), 'クイズ: About の使い方に説明がある');
      // 壊れた保存値・保存できない環境でも動く
      await page.evaluate(() => localStorage.setItem('ng.quiz', '{broken')); await page.goto(ENTRY + '#/quiz'); await page.reload(); await ready();
      await page.keyboard.press('m'); ok((await qs()).res && (await page.evaluate(() => localStorage.getItem('ng.quiz'))) === '{broken', 'クイズ: 壊れた保存値でも動き、上書きしない');
      await page.evaluate(() => localStorage.removeItem('ng.quiz'));
      const ctx3 = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
      await ctx3.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
      await ctx3.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '1' }));
      const p3q = await ctx3.newPage(); const e3 = []; p3q.on('pageerror', (e) => e3.push(String(e))); p3q.on('console', (m) => { if (m.type() === 'error') e3.push(m.text()); });
      await p3q.goto(ENTRY + '#/quiz'); await p3q.waitForFunction(() => window.__ng && window.__ng.ready);
      for (let i = 0; i < 10; i++) { await p3q.keyboard.press('m'); await p3q.keyboard.press('Enter'); }
      ok((await p3q.locator('.qz-score').count()) === 1 && (await p3q.locator('.qz-note').count()) === 1 && e3.length === 0, `クイズ: localStorage が使えなくても10問まで動く（保存できない旨の注記だけ出る）${e3.join('|')}`);
      await ctx3.close();
    }
    // 画面の状態は URL に従う: 戻った先で入力欄・件数・×が URL と一致する
    {
      const qv = () => page.inputValue('#q'), hash = () => decodeURIComponent(new URL(page.url()).hash);
      const xs = () => page.evaluate(() => getComputedStyle(document.getElementById('qx')).display !== 'none');
      const home = async (label) => { await page.waitForTimeout(150); ok(hash() === '#/' && (await qv()) === '' && !(await xs()) && (await cards()) === homeN, `${label}: トップは入力欄が空・×なし・最初の件数`); };
      await page.goto(ENTRY + '#/'); await ready();
      const homeN = await cards();
      // 検索へは語リンク（pushState）で入る。入力欄の打鍵は replaceState なので戻る対象にならない
      const toSearch = async () => { await page.goto(ENTRY + '#/'); await ready(); await page.locator('#list .word.link').first().click(); await page.waitForTimeout(150); };
      await toSearch();
      ok((await qv()) !== '' && (await xs()), '語リンクで検索へ: 入力欄に語・×あり');
      await page.click('#back'); await home('検索→アプリの戻る');
      await toSearch(); await page.goBack(); await home('検索→ブラウザの戻る');
      await toSearch(); await page.click('#qx'); await home('検索→×');
      await toSearch(); await page.keyboard.press('Escape'); await home('検索→Esc');
      await toSearch(); const q1 = await qv();
      await page.click('#rnd'); await page.waitForTimeout(150);
      await page.click('#back'); await page.waitForTimeout(150);
      ok((await qv()) === q1 && hash() === '#/q/' + q1 && (await xs()), '検索→意味カード→戻る: 入力欄が検索語に戻り×あり');
      await page.click('#back'); await home('その先の戻る');
      await page.goto(ENTRY + '#/q/' + encodeURIComponent(q)); await ready();
      ok((await qv()) === q && (await xs()), '#/q/… 直アクセスで入力欄に語が入る');
      await page.goto(ENTRY + '#/'); await page.waitForTimeout(150);
      await page.goBack(); await page.waitForTimeout(150);
      await page.goForward(); await home('直アクセス→トップ→戻る→進む');
      await toSearch(); await setUi(page, 'en'); await page.waitForTimeout(100); await page.click('#back'); await home('検索→言語切替→戻る');
      await setUi(page, 'ja');
      ok((await cards()) === homeN, 'トップのカード数が最初と同じ');
    }

    // 凡例の記号が語の行の実物と同じ幅・色・見た目か（getComputedStyle）
    {
      await page.goto(ENTRY + '#/'); await ready();
      const r = await page.evaluate(() => {
        const sty = (e, ps) => { const c = getComputedStyle(e); return ps.map((p) => c[p]).join('|'); };
        const out = [];
        for (const k of ['same', 'near', 'far']) {
          const li = document.querySelector(`.legend .meter i.b-${k}`), ri = document.querySelector(`#list .c-bar .meter i.b-${k}`);
          if (!li) { out.push([`bar ${k}`, 0, 0, 'missing']); continue; } if (!ri) continue;
          const w = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10 + '/' + Math.round(e.parentNode.getBoundingClientRect().width);
          out.push([`bar ${k}`, w(li) + ' ' + sty(li, ['backgroundColor', 'height']), w(ri) + ' ' + sty(ri, ['backgroundColor', 'height'])]);
        }
        for (const g of ['m', 'f', 'n', 'mf', 'x']) {
          const li = document.querySelector(`.legend .badge.g-${g}`), ri = document.querySelector(`#list .badge.g-${g}`);
          const ps = ['color', 'backgroundColor', 'backgroundImage', 'fontSize', 'width', 'height'];
          const pb = (e) => getComputedStyle(e, '::before').backgroundImage + '|' + getComputedStyle(e, '::before').content; // n・mf の罫の色（型抜きの ::before）
          if (li && ri) out.push([`badge ${g}（色つき）`, sty(li, ps) + '|' + pb(li), sty(ri, ps) + '|' + pb(ri)]);
          else if (li && !ri && !['x', 'mf'].includes(g)) out.push([`badge ${g}`, 0, 0, '語の行に無い']);
        }
        const lu = document.querySelector('.legend .unv'), ru = document.querySelector('#list .unv');
        if (lu && ru) out.push(['stamp', sty(lu, ['color', 'fontSize', 'transform', 'borderImageSource']), sty(ru, ['color', 'fontSize', 'transform', 'borderImageSource'])]);
        return out;
      });
      for (const [name, a, b, miss] of r) ok(!miss && a === b, `凡例の${name}が語の行と一致 (${a} / ${b})`);
    }

    // ヘッダーの統計の札: 数は meanings.json から数えた値と一致し、UI言語で切り替わる
    {
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
      const words = data.meanings.reduce((a, m) => a + Object.values(m.words).reduce((b, ws) => b + ws.length, 0), 0);
      const txt = await page.evaluate(() => ['st-m', 'st-w'].map((i) => document.getElementById(i).textContent));
      ok(txt[0] === `意味 ${data.meanings.length}` && txt[1] === '語 ' + words.toLocaleString('ja-JP'), `統計の札が実数と一致 (${txt.join(' / ')})`);
      ok((await page.evaluate(() => [...document.querySelectorAll('#stats .stat')].map((e) => e.id).join())) === 'st-m,st-w', '統計の札は「意味」「語」の2つだけ（意味が先頭）');
      await setUi(page, 'en'); const en = await page.evaluate(() => document.getElementById('st-m').textContent);
      ok(en === `${data.meanings.length} meanings`, `統計の札が UI 言語で切り替わる (${en})`);
      await setUi(page, 'ja');
    }

    // フッター: 左=訪問カウンター（取得できたときだけ）、右=ビルド版。取得できなくても版は右に固定。本番の API は叩かない（スタブ）
    {
      await page.goto(ENTRY + '#/'); await ready(); await page.waitForTimeout(300);
      const f = await page.evaluate(() => { const c = document.getElementById('visit-counter'), v = document.querySelector('.build-version'), foot = document.querySelector('.site-foot'); return { cd: getComputedStyle(c).display, ct: c.textContent, vr: v.getBoundingClientRect().right, fr: foot.getBoundingClientRect().right - parseFloat(getComputedStyle(foot).paddingRight), cl: c.getBoundingClientRect().left, vl: v.getBoundingClientRect().left, vt: v.textContent }; });
      ok(f.cd !== 'none' && /^Views 4,321$/.test(f.ct) && f.cl < f.vl, `カウンターが左に「Views N」（英語固定・千区切り）（${f.ct}）`);
      ok(/^(Updated|最終更新) \d{4}-\d\d-\d\d$/.test(f.vt) && Math.abs(f.vr - f.fr) < 1, `更新日（${f.vt}）が右端（時刻・ハッシュなし）`);
      await setUi(page, 'ja'); const vtJa = await page.evaluate(() => [document.getElementById('visit-counter').textContent, document.querySelector('.build-version').textContent]);
      ok(/^Views /.test(vtJa[0]) && /^最終更新 \d{4}-\d\d-\d\d$/.test(vtJa[1]), `日本語UIでもカウンターは英語・ラベルは「最終更新」（${vtJa.join(' | ')}）`);
      await setUi(page, 'en'); const vtEn = await page.evaluate(() => document.querySelector('.build-version').textContent);
      ok(/^Updated /.test(vtEn), `英語UIのラベルは Updated（${vtEn}）`);
      const c2 = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' }); await c2.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.abort());
      const p2f = await c2.newPage(); await p2f.goto(ENTRY + '#/'); await p2f.waitForFunction(() => window.__ng && window.__ng.ready); await p2f.waitForTimeout(300);
      const g = await p2f.evaluate(() => { const c = document.getElementById('visit-counter'), v = document.querySelector('.build-version'), foot = document.querySelector('.site-foot'); return { cd: getComputedStyle(c).display, vr: v.getBoundingClientRect().right, fr: foot.getBoundingClientRect().right - parseFloat(getComputedStyle(foot).paddingRight) }; });
      ok(g.cd === 'none' && Math.abs(g.vr - g.fr) < 1, `カウンターが取れないと何も出さず、版は右に固定 (display ${g.cd}, 右端差 ${(g.vr - g.fr).toFixed(1)}px)`);
      await c2.close();
      ok(visitUrls.length > 0 && visitUrls.every((u) => u.includes('action=get') && !u.includes('increment')), '本番ホスト以外（localhost）では get だけで increment しない');
      ok(visitHits >= 1, `カウンターの API はスタブに向いた（${visitHits} 回。本番は叩いていない）`);
    }

    // 声の性別トグル: 左上（右上の UI 言語切替と重ならない）、押すと切り替わり、UI 言語を変えても保たれる。音声が使えない環境では出ない
    {
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
      const tts = await page.evaluate(() => !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined');
      const vis = await page.evaluate(() => getComputedStyle(document.querySelector('.vg')).display !== 'none');
      ok(vis === tts, `声のトグルは音声が使えるときだけ出る (tts ${tts}, 表示 ${vis})`);
      if (tts) {
        const pos = await page.evaluate(() => { const v = document.querySelector('header .vg').getBoundingClientRect(), u = document.getElementById('uilang').getBoundingClientRect(); return { vl: v.left, vr: v.right, vt: v.top, ul: u.left, ut: u.top }; });
        ok(pos.vl < 20 && pos.vt < 20 && pos.vr < pos.ul && Math.abs(pos.vt - pos.ut) < 3, `声のトグルが左上で UI 言語の切替と重ならない (left ${pos.vl.toFixed(0)}, top ${pos.vt.toFixed(0)}, 右端 ${pos.vr.toFixed(0)} < ${pos.ul.toFixed(0)})`);
        await page.locator('.vg button[data-g=m]').click();
        await setUi(page, 'en'); await page.goto(ENTRY + '#/m/m001'); await ready();
        const st = await page.evaluate(() => ['f', 'm'].map((g) => document.querySelector(`.vg button[data-g=${g}]`).getAttribute('aria-pressed')).join());
        ok(st === 'false,true', `男声に切り替わり、UI 言語を変えても保たれる (${st})`);
        await page.locator('.vg button[data-g=f]').click(); await setUi(page, 'ja');
      }
    }

    // 検索の「一致」の添え書き: 表示中の辞書言語で一致したら出さない（語の行の反転で足りる）。非表示の言語の語・定義に一致したときだけ言語名つきで出す
    {
      const m1 = data.meanings.find((m) => m.id === 'm001'), itw = ((m1 && m1.words.it) || [])[0], itg = m1 && m1.gloss && m1.gloss.it;
      if (itw && itg) {
        await page.goto(ENTRY + '#/'); await ready(); await setUi(page, 'ja');
        await page.evaluate(() => localStorage.removeItem('ng.dict'));
        await page.goto(ENTRY + '#/q/' + encodeURIComponent(itw.word)); await page.reload(); await ready(); await page.waitForTimeout(250);
        const vis = await page.locator('article[data-id=m001] .matched').count();
        ok(vis === 0, `辞書言語に出ている語で一致したら添え書きを出さない (${vis})`);
        await page.evaluate(() => localStorage.setItem('ng.dict', JSON.stringify(['ja', 'en'])));
        await page.reload(); await ready(); await page.waitForTimeout(250);
        const hid = await page.locator('article[data-id=m001] .matched').allTextContents();
        ok(hid.length === 1 && hid[0].includes('イタリア語') && hid[0].includes(itw.word) && !/\bit\b/.test(hid[0]), `非表示の言語の語に一致 → 言語名つきで出る (${hid.join('|')})`);
        const gw = itg.split(/[ ,.]/).filter((x) => x.length >= 6)[0];
        await page.goto(ENTRY + '#/q/' + encodeURIComponent(gw)); await page.reload(); await ready(); await page.waitForTimeout(250);
        const gt = await page.locator('article[data-id=m001] .matched').allTextContents();
        ok(gt.length === 1 && gt[0].includes('定義に一致'), `定義に一致 → 「定義に一致」(${gt.join('|')})`);
        await page.evaluate(() => localStorage.removeItem('ng.dict')); await page.goto(ENTRY + '#/'); await page.reload(); await ready();
      }
    }

    // 並び順: 辞書言語チップ・語の行・UI切替（UI言語を変えても同じ）
    {
      for (const lg of ['ja', 'en']) {
        await page.goto(ENTRY + '#/'); await ready(); await setUi(page, lg); await page.waitForTimeout(100);
        await page.evaluate(() => localStorage.removeItem('ng.dict')); await page.reload(); await ready();
        const chips = await page.evaluate(() => [...document.querySelectorAll('#dictchips button')].map((b) => b.dataset.w));
        const rws = await page.evaluate(() => [...document.querySelectorAll('#list .card:first-child .row')].map((r) => r.dataset.lang));
        const exp = ORDER.filter((c) => chips.includes(c));
        ok(chips.join() === exp.join() && chips[0] === 'en' && chips[1] === 'ja', `[${lg}] 辞書言語チップの並び (${chips.join(',')})`);
        ok(rws.join() === ORDER.filter((c) => rws.includes(c)).join(), `[${lg}] 語の行の並び (${rws.join(',')})`);
        const sw = await page.evaluate(() => [...document.querySelectorAll('#uilang button[data-c], #uilangsel option')].map((b) => b.dataset.c || b.value));
        ok(sw[0] === 'en' && sw[1] === 'ja', `[${lg}] UI言語切替は English が左 (${sw.join(',')})`);
        const ai = await page.evaluate(() => { const a = document.getElementById('dictchips').getBoundingClientRect(), b = document.getElementById('dictsel').getBoundingClientRect(); const lastChip = document.getElementById('dictchips').lastElementChild.getBoundingClientRect(); return b.top > lastChip.bottom - 2 || b.left - lastChip.right >= 10 || lastChip.left - b.right >= 10; });
        ok(ai, `[${lg}] 選択/解除ボタンはチップ列から離れている`);
      }
    }

    // UI言語と辞書言語は独立: 辞書言語の選択だけが語の行に出る
    {
      await page.goto(ENTRY + '#/'); await ready();
      const rows = () => page.evaluate(() => [...document.querySelectorAll('#list .card:first-child .row')].map((r) => r.dataset.lang).join(','));
      const ui = () => page.evaluate(() => document.documentElement.lang);
      const all = (await rows()).split(',').length;
      ok(all >= 8, `辞書言語の初期は全言語（${all} 行）`);
      const ui0 = await ui();
      await page.click('#dictchips button[data-w=de]'); await page.waitForTimeout(100);
      const r1 = await rows();
      ok(!r1.split(',').includes('de') && r1.split(',').length === all - 1 && (await ui()) === ui0, '辞書言語を外すと語の行から消え、UI言語は変わらない');
      ok((await page.evaluate(() => localStorage.getItem('ng.dict'))).indexOf('de') < 0 && (await page.evaluate(() => localStorage.getItem('ng.ui'))) !== (await page.evaluate(() => localStorage.getItem('ng.dict'))), '保存キーが別（ng.dict / ng.ui）');
      await setUi(page, ui0 === 'ja' ? 'en' : 'ja'); await page.waitForTimeout(100);
      ok((await rows()) === r1 && (await ui()) !== ui0, 'UI言語を変えても辞書言語の選択は変わらない');
      await page.reload(); await ready();
      ok((await rows()) === r1, '辞書言語の選択が再読み込み後も残る');
      // 最低1言語は残る
      for (const c of r1.split(',')) { await page.evaluate((c) => { const b = document.querySelector(`#dictchips button[data-w=${c}]`); if (b.getAttribute('aria-pressed') === 'true') b.click(); }, c); }
      ok((await rows()).split(',').filter(Boolean).length === 1, '辞書言語は全部オフにならない（1言語は残る）');
      ok(await page.evaluate(() => !document.getElementById('dictreset').disabled), '英語以外が残っているとき「すべて解除」は押せる');
      ok(!(await page.evaluate(() => document.getElementById('dictsel').disabled)), 'このとき「すべて選択」は押せる');
      await page.click('#dictsel'); await page.waitForTimeout(100);
      ok((await rows()).split(',').length === all, '「すべて選択」で全言語に戻る');
      ok(await page.evaluate(() => { const b = document.getElementById('dictsel'); return b.disabled && b.getAttribute('aria-disabled') === 'true' && !document.getElementById('dictreset').disabled; }), '全選択のとき「すべて選択」は disabled');
      await page.click('#dictreset'); await page.waitForTimeout(100);
      ok((await rows()) === ORDER[0] && (await page.evaluate(() => JSON.parse(localStorage.getItem('ng.dict')).join())) === ORDER[0], '「すべて解除」は先頭の英語だけオン（ng.dict も）');
      ok(await page.evaluate(() => { const b = document.getElementById('dictreset'); return b.disabled && b.getAttribute('aria-disabled') === 'true'; }), '解除後（英語だけのとき）「すべて解除」は disabled＋aria-disabled');
      await page.click('#dictsel'); await page.waitForTimeout(100);
      // 非表示の言語の語にだけ一致 → 他の言語で一致と出る
      await page.evaluate(() => document.querySelector('#dictchips button[data-w=fr]').click());
      await page.fill('#q', q); await page.waitForTimeout(100);
      ok((await page.locator('#list .card').count()) >= 1, '辞書言語に関係なく全言語の語が検索に当たる');
      await page.click('#dictsel');
      await setUi(page, 'ja'); await page.fill('#q', ''); await page.waitForTimeout(100);
    }

    // 定義の領域に表示言語以外（英語併記）が出ない
    for (const lg of ALL ? ['ja', 'en', 'ar'] : ['ja', 'en']) {
      await page.goto(ENTRY + '#/'); await ready(); await setUi(page, lg); await page.waitForTimeout(100);
      const gl = await page.evaluate(() => [...document.querySelectorAll('#list .card .ib')].filter((b) => b.querySelector('.gl')).map((b) => ({ n: b.querySelectorAll('.gl').length, subs: b.querySelectorAll('.gl.sub').length, langs: [...b.querySelectorAll('.gl')].map((g) => g.lang), txt: b.innerText })));
      ok(gl.length > 0 && gl.every((g) => g.n === 1 && g.subs === 0 && g.langs.every((l) => l === lg)) && !gl.some((g) => /(^|\n)en: /.test(g.txt)), `${lg} 表示: 定義は表示言語のみ（英語併記なし）`);
    }
    await setUi(page, 'ja');

    // 共有 URL を新しいタブで直に開く
    for (const hash of [`#/m/${first.id}`, '#/q/' + encodeURIComponent(q)]) {
      const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(String(e)));
      await p2.goto(ENTRY + hash); await p2.waitForFunction(() => window.__ng && window.__ng.ready);
      ok((await p2.locator('#list .card').count()) >= 1, `共有 URL を直に開ける ${decodeURIComponent(hash)}`);
      await p2.close();
    }
    const p3 = await ctx.newPage(); await p3.goto(base + '#/m/m999'); await p3.waitForFunction(() => window.__ng && window.__ng.ready);
    ok((await p3.locator('#empty').isVisible()), '存在しない意味は「見つからない」表示'); await p3.close();
    ok(errors.length === 0, `コンソールエラー無し${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  }
  // スマホ〜タブレット幅（320〜1000px。760px で検索欄の2段が1行に、1040px で語の表が列そろえに切り替わる）の配置: 横スクロールなし、検索入力が十分な幅で1行目、戻る・ランダムは入力の下、プレースホルダが欠けない
  for (const width of [320, 375, 414, 600, 759, 760, 768, 800, 840, 900, 960, 1000]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '4321' }));
    const page = await ctx.newPage(); await page.goto(ENTRY); await page.waitForFunction(() => window.__ng && window.__ng.ready);
    for (const lg of ALL ? ['ja', 'en', 'zh', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi'] : ['ja', 'en']) {
      await setUi(page, lg);
      for (const h of ['#/', `#/m/${first.id}`, '#/about', '#/quiz']) {
        await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(150);
        const m = await page.evaluate(() => {
          const q = document.getElementById('q'), cs = getComputedStyle(q), c = document.createElement('canvas').getContext('2d'); c.font = cs.fontSize + ' ' + cs.fontFamily;
          const qr = q.getBoundingClientRect(), br = document.getElementById('back').getBoundingClientRect(), rr = document.getElementById('rnd').getBoundingClientRect();
          return { sw: document.documentElement.scrollWidth, iw: innerWidth, qw: qr.width, ph: c.measureText(q.placeholder).width, avail: qr.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), stack: br.top >= qr.bottom - 1 && rr.top >= qr.bottom - 1, bh: br.height, rh: rr.height };
        });
        const tag = `${width}px ${lg} ${h}`;
        ok(m.sw <= m.iw, `${tag}: 横スクロールなし (${m.sw}/${m.iw})`);
        if (width < 760) { ok(m.qw >= 200, `${tag}: 検索入力が十分な幅 (${Math.round(m.qw)}px)`); ok(m.stack, `${tag}: 戻る・ランダムは検索入力の下の行`); ok(m.bh >= 44 && m.rh >= 44, `${tag}: 戻る・ランダムのタップ領域 44px 以上`); }
        ok(m.ph <= m.avail, `${tag}: プレースホルダが欠けない (${Math.round(m.ph)}/${Math.round(m.avail)})`);
      }
    }
    await ctx.close();
  }
  // ---- ダークテーマ: OS 設定への自動追従・手動トグル（ライト／自動／ダーク）・保存 ng.theme（触るまで書かない）・UI言語/辞書言語と直交 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP', colorScheme: 'light' });
    await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '4321' }));
    const page = await ctx.newPage(); await page.goto(ENTRY); await page.waitForFunction(() => window.__ng && window.__ng.ready);
    const th = () => page.evaluate(() => ({ t: document.documentElement.dataset.theme, s: localStorage.getItem('ng.theme'), pr: [...document.querySelectorAll('#themesw button[aria-pressed=true]')].map((b) => b.dataset.t).join(), f: getComputedStyle(document.body).filter }));
    let st = await th();
    ok(st.t === 'light' && st.s === null && st.pr === 'auto' && st.f === 'none', `テーマ: 触るまで localStorage に書かず、OS がライトならライト・自動が押下 (${JSON.stringify(st)})`);
    await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 5000 }).catch(() => {}); st = await th();
    ok(st.t === 'dark' && st.s === null && st.pr === 'auto', 'テーマ: 自動のまま OS をダークにすると追従する（保存は書かない）');
    await page.locator('#themesw button[data-t=light]').click(); st = await th();
    ok(st.t === 'light' && st.s === 'light' && st.pr === 'light', 'テーマ: OS がダークでも「ライト」で上書きでき、ng.theme=light に保存');
    await page.emulateMedia({ colorScheme: 'light' }); await page.locator('#themesw button[data-t=dark]').click(); st = await th();
    ok(st.t === 'dark' && st.s === 'dark' && st.pr === 'dark' && st.f !== 'none', 'テーマ: OS がライトでも「ダーク」で上書きでき、ng.theme=dark に保存');
    await page.reload(); await page.waitForFunction(() => window.__ng && window.__ng.ready); st = await th();
    ok(st.t === 'dark' && st.pr === 'dark', 'テーマ: 再読み込み後も保存した選択が効く');
    const early = await (async () => { const p = await ctx.newPage(); await p.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { window.__early = document.documentElement.dataset.theme; }); }); await p.goto(ENTRY); const v = await p.evaluate(() => window.__early); await p.close(); return v; })();
    ok(early === 'dark', 'テーマ: 初回描画前（DOMContentLoaded 時点）にすでにダーク（白いちらつきなし）');
    // 直交: UI言語・辞書言語を変えてもテーマは変わらず、テーマを変えても ng.ui・ng.dict は変わらない
    const before = await page.evaluate(() => ({ ui: localStorage.getItem('ng.ui'), dict: localStorage.getItem('ng.dict') }));
    await setUi(page, 'en'); st = await th();
    ok(st.t === 'dark' && st.s === 'dark', 'テーマ: UI言語を切り替えてもテーマは変わらない');
    await page.locator('#themesw button[data-t=auto]').click(); st = await th();
    const after = await page.evaluate(() => ({ ui: localStorage.getItem('ng.ui'), dict: localStorage.getItem('ng.dict') }));
    ok(st.s === 'auto' && st.t === 'light' && after.ui === 'en' && after.dict === before.dict, 'テーマ: 「自動」に戻すと OS（ライト）に従い、ng.ui・ng.dict には触らない');
    ok((await page.locator('#themesw button[data-t=dark]').getAttribute('aria-label')) === 'Dark' && (await page.locator('#themesw').getAttribute('aria-label')) === 'Theme', 'テーマ: ボタンに名前（UI言語に追従）');
    await ctx.close();
  }
  // ダーク: 1280/768/375px × ja・en × 5 画面。横はみ出し0・コンソールエラー0・文字コントラスト（反転後の色を計算）・性の色（m 青・f マゼンタ・n 緑）・挿絵が見える・新しい画像を読まない
  {
    // filter（invert(1) hue-rotate(180deg) brightness(.93)）を通した後の色を計算する（CSS フィルタ仕様の行列）
    const FN = () => {
      const hr = (d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928], [.213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283], [.213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072]]; };
      const H = hr(180);
      window.__F = (rgb) => { let x = rgb.map((v) => 1 - v / 255); x = H.map((r) => Math.min(1, Math.max(0, r[0] * x[0] + r[1] * x[1] + r[2] * x[2]))); return x.map((v) => Math.round(v * .93 * 255)); };
      window.__lum = (v) => { const f = (c) => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(v[0]) + .7152 * f(v[1]) + .0722 * f(v[2]); };
      window.__cr = (a, b) => { let x = window.__lum(a), y = window.__lum(b); if (x < y) [x, y] = [y, x]; return (x + .05) / (y + .05); };
      window.__rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      window.__hue = (v) => { const [r, g, b] = v.map((x) => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
    };
    const BG = [0x1c, 0x18, 0x13]; // html の地（フィルタの外）
    for (const width of [1280, 768, 375]) {
      for (const lg of ['ja', 'en']) {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lg === 'ja' ? 'ja-JP' : 'en-US', colorScheme: 'dark' });
        await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '4321' }));
        const page = await ctx.newPage(); const errs = [], imgs = new Set();
        page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
        page.on('request', (r) => { if (r.resourceType() === 'image') imgs.add(new URL(r.url()).pathname); });
        await page.goto(ENTRY); await page.waitForFunction(() => window.__ng && window.__ng.ready); await page.evaluate(FN); await setUi(page, lg);
        await page.evaluate(() => { try { localStorage.setItem('ng.fav', JSON.stringify([])); } catch {} });
        for (const h of ['#/', `#/m/${first.id}`, '#/quiz', '#/about', '#/fav']) {
          await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(200);
          const tag = `dark ${width}px ${lg} ${h}`;
          const m = await page.evaluate(([BG]) => {
            const root = document.documentElement, body = document.body;
            const low = []; let n = 0;
            for (const e of document.querySelectorAll('body *')) {
              if (!e.childNodes.length || ![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
              if (e.closest('script,style,svg,option,.sr,[hidden]')) continue;
              const cs = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none') continue;
              if (e.closest('button:disabled,[aria-disabled=true],.chip[aria-pressed=false],[aria-pressed=true],.fb,.g-m,.hit,.playing,.stamp,.tag,.g-n,.g-mf,.g-f,.stat')) continue; // 塗り・枠つき・薄くする部品は別に測る
              let op = 1; for (let a = e; a; a = a.parentElement) op *= parseFloat(getComputedStyle(a).opacity);
              if (op < .99) continue;
              // 「—」(.nm) と未検証の判子と近さの数値は装飾的な記号なので対象外にしない（同じ墨色）。全部 墨色か性の色
              const fg = window.__F(window.__rgb(cs.color)); n++;
              const c = window.__cr(fg, BG); if (c < 4.5) low.push(`${e.className || e.tagName}:${(e.textContent || '').trim().slice(0, 8)}:${c.toFixed(2)}`);
            }
            const art = document.querySelector('img.pic'); let artOk = null;
            if (art) artOk = art.complete && art.naturalWidth > 0;
            return { sw: root.scrollWidth, iw: innerWidth, th: root.dataset.theme, filt: getComputedStyle(body).filter, low, n, artOk, bg: getComputedStyle(root).backgroundColor };
          }, [BG]);
          ok(m.th === 'dark' && m.filt !== 'none', `${tag}: ダークが効いている`);
          if (h === '#/') { const pl = await page.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(document.querySelector('h1')); const hr = g.getBoundingClientRect(), th = R('#themesw'), ul = R('#uilang'), o = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top); return { left: th.right <= ul.left + 1, gap: R('.vg').right <= th.left - 8 || R('.vg').left >= th.right + 8, o: o(th, hr) || o(th, R('#stats')) || o(th, R('#intro')) || o(th, R('.vg')) }; });
            ok(pl.left && pl.gap && !pl.o, `${tag}: テーマ切替は言語切替の左隣で、声・タイトル・説明・統計札と重ならない`); }
          ok(m.sw <= m.iw, `${tag}: 横はみ出し 0 (${m.sw}/${m.iw})`);
          ok(m.low.length === 0, `${tag}: 文字コントラスト 4.5:1 以上（${m.n} 要素）${m.low.length ? ': ' + m.low.slice(0, 4).join(' | ') : ''}`);
          if (h.startsWith('#/m/')) ok(m.artOk === true, `${tag}: 挿絵が読み込まれている（既存の art のまま）`);
        }
        ok(errs.length === 0, `dark ${width}px ${lg}: コンソールエラー無し${errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''}`);
        ok([...imgs].every((u) => !/dark|night/i.test(u)), `dark ${width}px ${lg}: ダーク用の新しい画像を読んでいない`);
        // 性の札: About の凡例（m f n mf）で、反転後の色・コントラスト・色相
        await page.evaluate(() => { location.hash = '#/about'; }); await page.waitForTimeout(200);
        const sx = await page.evaluate(([BG]) => {
          const out = {}; const PAPER = window.__F(window.__rgb(getComputedStyle(document.documentElement).getPropertyValue('--paper') ? (() => { const d = document.createElement('i'); d.style.color = getComputedStyle(document.documentElement).getPropertyValue('--paper'); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })() : 'rgb(0,0,0)'));
          for (const g of ['m', 'f', 'n', 'mf']) {
            const e = document.querySelector('.legend .badge.g-' + g); if (!e) { out[g] = null; continue; }
            const cs = getComputedStyle(e), gt = window.__F(window.__rgb(cs.getPropertyValue('--gt').trim().startsWith('#') ? (() => { const d = document.createElement('i'); d.style.color = cs.getPropertyValue('--gt'); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })() : cs.color));
            const stops = (cs.getPropertyValue('--gc').match(/#[0-9a-f]{6}/gi) || []).map((hx) => window.__F([1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16))));
            out[g] = { gt, hue: window.__hue(gt), crText: window.__cr(gt, BG), crFill: stops.length ? Math.min(...stops.map((s) => window.__cr(PAPER, s))) : null };
          }
          return out;
        }, [BG]);
        const T = `dark ${width}px ${lg}`;
        ok(sx.m && sx.f && sx.n && sx.mf, `${T}: 性の札 m・f・n・mf が About の凡例にある`);
        if (sx.m && sx.f && sx.n && sx.mf) {
          ok(sx.m.crText >= 4.5 && sx.f.crText >= 4.5 && sx.n.crText >= 4.5 && sx.mf.crText >= 4.5, `${T}: 性の色の文字（暗い地に対して）4.5:1 以上 (m ${sx.m.crText.toFixed(1)} f ${sx.f.crText.toFixed(1)} n ${sx.n.crText.toFixed(1)} mf ${sx.mf.crText.toFixed(1)})`);
          ok(sx.m.crFill >= 4.5, `${T}: m の塗り札: 塗りに対する文字（紙色）が 4.5:1 以上 (${sx.m.crFill.toFixed(1)})`);
          ok(sx.m.hue >= 190 && sx.m.hue <= 250, `${T}: m は青系 (hue ${Math.round(sx.m.hue)})`);
          ok(sx.f.hue >= 300 && sx.f.hue <= 345, `${T}: f はマゼンタ系 (hue ${Math.round(sx.f.hue)})`);
          ok(sx.n.hue >= 100 && sx.n.hue <= 140 && Math.max(...sx.n.gt) - Math.min(...sx.n.gt) >= 50 && sx.n.gt[1] >= 150, `${T}: n は本当の緑（オリーブではない。rgb ${sx.n.gt.join(',')}, hue ${Math.round(sx.n.hue)}）`);
          ok(Math.max(...sx.mf.gt) - Math.min(...sx.mf.gt) <= 12, `${T}: mf は無彩色 (${sx.mf.gt.join(',')})`);
        }
        await ctx.close();
      }
    }
  }
  // 右上の操作群（テーマ＋UI言語）: 言語が増えても崩れない。テスト内だけで UI言語の札を11個（ダミー名）に差し替え、折り返しても重ならない・はみ出さない・押せる大きさ（設定の PUBLIC_UI_LANGS は2言語のまま）
  {
    const NAMES = ['日本語', 'English', 'Deutsch', 'Français', 'Español', 'Italiano', 'Português', 'Русский', 'العربية', 'हिन्दी', '中文'];
    for (const scheme of ['light', 'dark']) for (const width of [1280, 768, 701, 600, 375]) {
      const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
      await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '4321' }));
      const page = await ctx.newPage(); await page.goto(ENTRY); await page.waitForFunction(() => window.__ng && window.__ng.ready);
      await page.evaluate((N) => { const u = document.getElementById('uilang'); u.innerHTML = ''; N.forEach((n, i) => { const x = document.createElement('button'); x.type = 'button'; x.dataset.c = 'x' + i; x.textContent = n; x.className = 'k' + (i % 3); u.appendChild(x); }); }, NAMES);
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), o = (a, b) => !(a.right <= b.left + .5 || b.right <= a.left + .5 || a.bottom <= b.top + .5 || b.bottom <= a.top + .5), g = document.createRange(); g.selectNodeContents(document.querySelector('h1'));
        const hr = R('.hdr-r'), bt = [...document.querySelectorAll('#themesw button,#uilang button')].map((e) => e.getBoundingClientRect());
        return { sw: document.documentElement.scrollWidth <= innerWidth, ov: [g.getBoundingClientRect(), R('#stats'), R('#intro'), R('.search'), R('.vg')].some((x) => o(hr, x)), inV: hr.left >= 0 && hr.right <= innerWidth, minH: Math.min(...bt.map((x) => x.height)), minW: Math.min(...bt.map((x) => x.width)) }; });
      ok(r.sw && !r.ov && r.inV && r.minH >= 28 && r.minW >= 28, `右上に11言語（ダミー）: ${scheme} ${width}px 横はみ出し0・タイトル/統計札/説明/検索バー/声と重ならない・札 28px 以上 ${JSON.stringify(r)}`);
      await ctx.close();
    }
  }
  // サイトアイコン: 全部 200・画像で返り、index.html に旧「NG」の data URI が残っていない
  {
    const html = await (await fetch(base)).text();
    ok(!/rel="icon"[^>]*data:/.test(html) && !/href="data:image/.test(html), 'index.html に data URI のアイコンが残っていない');
    for (const [u, re] of [['assets/favicon-16.png', /image\/png/], ['assets/favicon-32.png', /image\/png/], ['assets/favicon-48.png', /image\/png/], ['apple-touch-icon.png', /image\/png/], ['assets/icon-192.png', /image\/png/], ['assets/icon-512.png', /image\/png/], ['favicon.ico', /image\/(x-icon|vnd\.microsoft\.icon)/]]) {
      const r = await fetch(base + u); ok(r.status === 200 && re.test(r.headers.get('content-type') || ''), `アイコン ${u} が 200 (${r.headers.get('content-type')})`);
    }
    for (const u of ['assets/icon-maskable-192.png', 'assets/icon-maskable-512.png']) { const r = await fetch(base + u); ok(r.status === 200 && /image\/png/.test(r.headers.get('content-type') || ''), `アイコン ${u} が 200`); }
    // PWA manifest・共有カード・SEO
    const mr = await fetch(base + 'manifest.webmanifest'); const mf = await mr.json().catch(() => null);
    ok(mr.status === 200 && mf && mf.name === 'Noun Gender' && mf.display === 'standalone' && mf.start_url && mf.background_color === '#e6d9b4', 'manifest.webmanifest が 200・JSON として妥当');
    const pngSize = async (u) => { const b = Buffer.from(await (await fetch(base + u)).arrayBuffer()); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
    for (const ic of (mf?.icons || [])) { const r = await fetch(base + ic.src); ok(r.status === 200 && (await pngSize(ic.src)) === ic.sizes && ['any', 'maskable'].includes(ic.purpose), `manifest のアイコン ${ic.src} が ${ic.sizes}（${ic.purpose}）`); }
    ok((mf?.icons || []).some((i) => i.purpose === 'maskable') && (mf?.icons || []).some((i) => i.sizes === '512x512' && i.purpose === 'any'), 'manifest に any 512 と maskable がある');
    const og = await fetch(base + 'og-image.png'); ok(og.status === 200 && /image\/png/.test(og.headers.get('content-type') || '') && (await pngSize('og-image.png')) === '1200x630', 'og-image.png が 200 で 1200x630');
    const meta = (re) => (html.match(re) || [])[1];
    ok(meta(/<link rel="canonical" href="([^"]+)"/) === 'https://noun-gender.llll-ll.com/', 'canonical が本番トップ');
    ok(meta(/<link rel="manifest" href="([^"]+)"/) === 'manifest.webmanifest', 'index.html が manifest を指す');
    ok(meta(/<meta property="og:image" content="([^"]+)"/) === 'https://noun-gender.llll-ll.com/og-image.png' && meta(/og:image:width" content="(\d+)"/) === '1200' && meta(/og:image:height" content="(\d+)"/) === '630', 'og:image・width・height');
    ok(meta(/<meta property="og:url" content="([^"]+)"/) === 'https://noun-gender.llll-ll.com/' && meta(/<meta property="og:type" content="([^"]+)"/) === 'website' && !!meta(/<meta property="og:site_name" content="([^"]+)"/) && !!meta(/<meta property="og:locale" content="([^"]+)"/), 'og:url・type・site_name・locale');
    ok(meta(/<meta name="twitter:card" content="([^"]+)"/) === 'summary_large_image' && !!meta(/twitter:title" content="([^"]+)"/) && !!meta(/twitter:description" content="([^"]+)"/) && meta(/twitter:image" content="([^"]+)"/) === 'https://noun-gender.llll-ll.com/og-image.png', 'twitter:card・title・description・image');
    const desc = meta(/<meta name="description" content="([^"]+)"/) || '';
    ok(!/__[A-Z_]+__/.test(html) && new RegExp(`${data.langs.length} languages, ${data.meanings.length} meanings`).test(desc), `description の数字がデータと一致（${data.langs.length}言語・${data.meanings.length}意味）`);
    try { const ld = JSON.parse(meta(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)); const t = ld['@graph'].map((x) => x['@type']); ok(t.includes('WebSite') && t.includes('DefinedTermSet') && ld['@graph'][0].inLanguage.length === data.langs.length, 'JSON-LD（WebSite・DefinedTermSet）が妥当'); } catch (e) { ok(false, 'JSON-LD が JSON として読めない: ' + e.message); }
    const rb = await fetch(base + 'robots.txt'); const rt = await rb.text();
    ok(rb.status === 200 && /User-agent: \*/.test(rt) && /Allow: \//.test(rt) && /Sitemap: https:\/\/noun-gender\.llll-ll\.com\/sitemap\.xml/.test(rt), 'robots.txt が 200・Allow・Sitemap');
    const sm = await fetch(base + 'sitemap.xml'); const st = await sm.text();
    ok(sm.status === 200 && /<urlset/.test(st) && /<loc>https:\/\/noun-gender\.llll-ll\.com\/<\/loc>/.test(st), 'sitemap.xml が 200・トップを含む');
    const hs = await fetch(base); ok((hs.headers.get('x-content-type-options') || '') === 'nosniff' || /localhost|127\.0\.0\.1/.test(base), 'X-Content-Type-Options: nosniff（ローカルの簡易サーバーは対象外）');
  }
  // ---- 段階⑤: 意味ごとの静的ページ・OG 画像・sitemap と、意味カードの X 共有ボタン ----
  {
    const mp = await fetch(base + 'm/m019/');
    const mph = await mp.text();
    ok(mp.status === 200 && mph.includes('<meta property="og:image" content="https://noun-gender.llll-ll.com/og/m019.jpg">') && mph.includes('<meta name="twitter:card" content="summary_large_image">'), `静的ページ /m/m019/ が 200・og:image と twitter:card を含む (${mp.status})`);
    const og = await fetch(base + 'og/m019.jpg');
    const ogb = Buffer.from(await og.arrayBuffer());
    // ローカルの簡易サーバーは .jpg に Content-Type を付けない（application/octet-stream）ので、種別は JPEG のマジックバイトで見る
    ok(og.status === 200 && ogb.length > 0 && ogb[0] === 0xff && ogb[1] === 0xd8 && ogb[2] === 0xff, `OG 画像 /og/m019.jpg が 200・JPEG (${og.status}, ${og.headers.get('content-type')}, ${ogb.length} bytes)`);
    const sm5 = await (await fetch(base + 'sitemap.xml')).text();
    ok(sm5.includes('<loc>https://noun-gender.llll-ll.com/m/m019/</loc>'), 'sitemap.xml に /m/m019/ がある');
    const ctx5 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
    await ctx5.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '1' }));
    const p5 = await ctx5.newPage();
    await p5.goto(ENTRY + '#/m/m019'); await p5.waitForFunction(() => window.__ng && window.__ng.ready, null, { timeout: 8000 });
    const share = p5.locator('#list .card[data-id=m019] a.share');
    ok((await share.count()) === 1 && (await p5.locator('#list .card[data-id=m019] .fav').count()) === 1, '意味カード m019 に X 共有ボタン（星の隣）がある');
    const href5 = (await share.getAttribute('href')) || '';
    ok(href5.startsWith('https://twitter.com/intent/tweet') && href5.includes(encodeURIComponent('https://noun-gender.llll-ll.com/m/m019/')), `共有ボタンのリンク先が X intent で静的ページ /m/m019/ を指す (${href5.slice(0, 80)})`);
    const text5 = new URL(href5).searchParams.get('text') || '';
    ok(text5.endsWith(' #LanguageLearning'), `共有ボタンの投稿文の末尾に #LanguageLearning がある (${text5.slice(-40)})`);
    await ctx5.close();
  }
  // ---- 言語チップの整列（トップの辞書言語・クイズの出題言語）: 幅一定のグリッドで左右の端がそろい、「すべて選択／解除」はチップの下の別行で等幅2列・グリッドと同じ幅 ----
  {
    const measure = (sel) => {
      const grid = document.querySelector(sel + ' .chipgrid'), acts = document.querySelector(sel + ' .dictacts'), bar = grid.closest('.dictbar');
      const R = (e) => e.getBoundingClientRect(), g = R(grid), a = R(acts);
      const chips = [...grid.children].map((c) => ({ r: R(c), clip: c.scrollWidth > c.clientWidth + 1 }));
      const rows = []; for (const c of chips) { const k = Math.round(c.r.top); (rows.find((r) => Math.abs(r.k - k) < 3) || rows[rows.push({ k, items: [] }) - 1]).items.push(c.r); }
      const per = Math.max(...rows.map((r) => r.items.length)), w0 = chips[0].r.width;
      const btns = [...acts.children].map((b) => R(b)), lastBottom = Math.max(...chips.map((c) => c.r.bottom));
      return { n: chips.length, rows: rows.length, per, sameW: chips.every((c) => Math.abs(c.r.width - w0) < 1.5), clip: chips.some((c) => c.clip),
        fullRowsAligned: rows.filter((r) => r.items.length === per).every((r) => Math.abs(Math.max(...r.items.map((i) => i.right)) - g.right) < 1.5 && Math.abs(Math.min(...r.items.map((i) => i.left)) - g.left) < 1.5),
        partialLeft: rows.filter((r) => r.items.length < per).every((r) => Math.abs(Math.min(...r.items.map((i) => i.left)) - g.left) < 1.5 || (getComputedStyle(grid).direction === 'rtl' && Math.abs(Math.max(...r.items.map((i) => i.right)) - g.right) < 1.5)), // 最終行は行頭そろえ（ar は右）
        singleRowFull: rows.length > 1 || Math.abs(Math.max(...chips.map((c) => c.r.right)) - g.right) < 1.5,
        actsBelow: a.top - lastBottom, actsSameW: btns.length === 2 && Math.abs(btns[0].width - btns[1].width) < 1.5, actsSpan: Math.abs(Math.min(btns[0].left, btns[1].left) - g.left) < 1.5 && Math.abs(Math.max(btns[0].right, btns[1].right) - g.right) < 1.5 && Math.abs(a.left - g.left) < 1.5 && Math.abs(a.right - g.right) < 1.5,
        label: R(bar.firstElementChild).bottom <= g.top + 1, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, h: [...grid.children].every((c) => Math.abs(R(c).height - 28) < 1) };
    };
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', colorScheme: theme });
      await ctx.route(/api\.nostalgic\.llll-ll\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: '1' }));
      const page = await ctx.newPage();
      const rd = () => page.waitForFunction(() => window.__ng && window.__ng.ready, null, { timeout: 8000 });
      await page.addInitScript((t) => { try { localStorage.setItem('ng.theme', t); } catch { /* 無視 */ } }, theme);
      for (const [name, hash, sel, wait] of [['トップ', '#/', '#dictbar', '#dictchips button'], ['クイズ', '#/quiz', '.qz-langs', '.qz-langs [data-qlang]']]) for (const lg of ALL ? ORDER : ['ja', 'en']) {
        await page.goto(ENTRY + hash); await rd(); await setUi(page, lg); await page.waitForSelector(wait); await page.waitForTimeout(80);
        const tag = `[${name} ${width}px ${theme} ${lg}]`;
        const chk = async (note) => {
          const m = await page.evaluate(measure, sel);
          ok(m.sameW && m.fullRowsAligned && m.partialLeft && m.singleRowFull && !m.clip && m.h, `チップ整列 ${tag}${note}: ${m.n}個・${m.rows}行×最大${m.per}列・列幅一定・右端そろい・文字が切れない`);
          ok(m.actsBelow >= 8 && m.actsSameW && m.actsSpan && m.label && !m.overflow, `ボタン行 ${tag}${note}: チップの下（${Math.round(m.actsBelow)}px 離れ）・等幅2列・グリッドと同じ幅・横はみ出し0`);
          return m;
        };
        const m0 = await chk('');
        if (width === 375) ok(m0.per === 3, `チップ列数 ${tag}: 375px は3列 (${m0.per})`);
        if (width === 1280 && name === 'トップ') ok(m0.rows === 1, `チップ行数 ${tag}: 1280px は1行 (${m0.rows})`);
        // 言語の数が変わっても崩れない（その場でチップを増減して測る。保存・設定は触らない）
        for (const n of [3, 8, 14]) {
          await page.evaluate(([sel, n]) => { const g = document.querySelector(sel + ' .chipgrid'); g.dataset.keep ??= g.innerHTML; g.innerHTML = g.dataset.keep; const b = [...g.children]; while (g.children.length > n) g.lastElementChild.remove(); for (let i = 0; g.children.length < n; i++) g.appendChild(b[i % b.length].cloneNode(true)); }, [sel, n]);
          await chk(`（${n}個に増減）`);
        }
        await page.evaluate((sel) => { const g = document.querySelector(sel + ' .chipgrid'); if (g.dataset.keep) g.innerHTML = g.dataset.keep; }, sel); // 増減した分を元へ戻す（次の言語の測定に持ち越さない）
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  if (srv) await srv.close();
}
console.log(fails ? `FAILED ${fails}` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
