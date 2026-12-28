// Noun Gender: 意味から引く名詞の性の辞典。静的サイトの本体。
// データは meanings.json（scripts/build_site.py が data/meanings/*.json から生成）を fetch して描画する。
// URL: #/（一覧）・#/m/m001（1つの意味）・#/q/検索語（検索）・#/fav（覚えたい）・#/quiz（性当てクイズ）・#/about（このサイトについて）。戻る・進むは history で効く。
import { UI_LANGS, PUBLIC_UI_LANGS, DICT_LANG_ORDER, LANG_NAMES, FALLBACK_LANG, BRAND, DOMAIN, BCP47, makeT } from './i18n.js';
import { SET_SIZE, LANG_GENDERS, buildPool, pickItem, recentLimit, toggleLang, resetLangs, loadStore, saveStore } from './quiz.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const stripMark = (t) => t.replace(/\*\*/g, '');
const SAFE = (f) => { try { return f(); } catch { return undefined; } };

// ---- 正規化（検索の足場）----
// 大小・アクセント・母音記号・かな種（カタカナ→ひらがな）・全角半角・アポストロフィ・ß を畳む
export function norm(s) {
  return String(s)
    .normalize('NFKC').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[’‘`´]/g, "'").replace(/ß/g, 'ss').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}
const needsSpace = (art) => !/['’]$/.test(art) && art !== 'ال'; // l' や アラビア語の ال は語に直づけ
const withArt = (art, w) => (art ? art + (needsSpace(art) ? ' ' : '') : '') + w;

// ---- 状態 ----
const PAGE = { home: 10, search: 8 };
let D = null, M = [], byId = new Map(), LC = [];
let uiLang = 'en', t = makeT('en');
let route = { type: 'home', q: '', id: '' };
let shown = PAGE.home;
let depth = 0;
// 辞書言語: 語の行に出す語の言語（UI言語とは独立。保存キー ng.dict）。検索は辞書言語に関係なく全言語の語に当たる
let dictLangs = new Set();
const dictList = () => LC.filter((c) => dictLangs.has(c));
function loadDictLangs() {
  let a = SAFE(() => JSON.parse(localStorage.getItem('ng.dict') || 'null'));
  a = Array.isArray(a) ? a.filter((c) => LC.includes(c)) : [];
  dictLangs = new Set(a.length ? a : LC);
}
function setDictLangs(set) { dictLangs = set; SAFE(() => localStorage.setItem('ng.dict', JSON.stringify(dictList()))); applyDictBar(); render(); }
function applyDictBar() {
  $('dictlbl').textContent = t('dictLbl');
  $('dictsel').textContent = t('dictSelAll'); $('dictreset').textContent = t('dictReset');
  document.querySelectorAll('#dictbar button[data-w]').forEach((b) => { b.textContent = langName(b.dataset.w); b.setAttribute('aria-pressed', dictLangs.has(b.dataset.w)); b.lang = uiLang; });
  const isAll = dictLangs.size === LC.length, isReset = dictLangs.size === 1 && dictLangs.has(LC[0]);
  for (const [id, off] of [['dictsel', isAll], ['dictreset', isReset]]) { const b = $(id); b.disabled = off; b.setAttribute('aria-disabled', off); }
}
function buildDictBar() {
  const bar = $('dictchips');
  LC.forEach((c) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.w = c; b.className = 'chip k' + ((c.charCodeAt(0) + c.charCodeAt(1)) % 3);
    b.onclick = () => { const n = new Set(dictLangs); if (n.has(c)) { if (n.size > 1) n.delete(c); } else n.add(c); setDictLangs(n); };
    bar.appendChild(b);
  });
  $('dictsel').onclick = () => setDictLangs(new Set(LC));
  $('dictreset').onclick = () => setDictLangs(new Set([LC[0]]));
  applyDictBar();
}
// ---- 覚えたい（ブラウザ内だけ。保存キー ng.fav＝意味IDの配列・追加順。サーバー・アカウントは使わない。UI言語・辞書言語の設定とは別物）----
let favIds = [], favOk = false;
function loadFavs() {
  favOk = false; favIds = [];
  try {
    const k = 'ng.fav', raw = localStorage.getItem(k);
    if (raw !== null) { const a = JSON.parse(raw); if (!Array.isArray(a)) return; favIds = [...new Set(a.filter((x) => typeof x === 'string'))]; }
    localStorage.setItem(k, JSON.stringify(favIds)); // 書けるかの確認も兼ねる
    favOk = true;
  } catch { favOk = false; favIds = []; } // 使えない・壊れた値: 静かに無効化（既存の値は触らない）
}
const favValid = () => (D ? favIds.filter((id) => byId.has(id)) : favIds);
function toggleFav(id) {
  if (!favOk) return;
  const had = favIds.includes(id), next = had ? favIds.filter((x) => x !== id) : [...favIds, id];
  try { localStorage.setItem('ng.fav', JSON.stringify(next)); } catch { favOk = false; favIds = []; syncFavUi(); return; }
  favIds = next; syncFavUi();
}
const ICON_STAR = '<svg class="star" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M10 2.6l2.3 4.9 5.3.7-3.9 3.7 1 5.3L10 14.6l-4.7 2.6 1-5.3L2.4 8.2l5.3-.7z"/></svg>';
const favBtn = (id) => { const on = favIds.includes(id); return favOk ? `<button type="button" class="tool fav" data-fav="${id}" aria-pressed="${on}" title="${esc(t(on ? 'favOnTitle' : 'favAdd'))}" aria-label="${esc(t(on ? 'favOn' : 'favAdd'))}">${ICON_STAR}</button>` : ''; };
function syncFavUi() {
  document.querySelectorAll('button.fav[data-fav]').forEach((b) => {
    if (!favOk) { b.remove(); return; }
    const on = favIds.includes(b.dataset.fav);
    b.setAttribute('aria-pressed', on); b.title = t(on ? 'favOnTitle' : 'favAdd'); b.setAttribute('aria-label', t(on ? 'favOn' : 'favAdd'));
  });
  const fl = $('favlist');
  if (fl) { fl.hidden = !favOk; const n = favValid().length; fl.querySelector('.rl').innerHTML = `<span class="fl">${esc(t('favList', { n: '' }).trim())}</span> <span class="fn">${n}</span>`; fl.title = fl.dataset.label = t('favList', { n }); fl.setAttribute('aria-label', t('favList', { n })); fl.setAttribute('aria-current', route.type === 'fav' ? 'page' : 'false'); }
}
let entries = [], glossEntries = [], exactMap = new Map();

// ---- 見る言語 ----
// 選べる言語: 公開する言語だけ。URL に ?ui=all を付けたときだけ準備済みの全言語（検査用）。URL・保存値・ブラウザ言語はここに無い言語を選べない
const ALL_UI = SAFE(() => new URLSearchParams(location.search).get('ui') === 'all');
const CHOICES = ALL_UI ? UI_LANGS : PUBLIC_UI_LANGS;
function detectUiLang() {
  const saved = SAFE(() => localStorage.getItem('ng.ui') || localStorage.getItem('ng.view'));
  if (saved && CHOICES.includes(saved)) return saved;
  const first = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase().split('-')[0];
  return CHOICES.includes(first) ? first : (CHOICES.includes(FALLBACK_LANG) ? FALLBACK_LANG : CHOICES[0]);
}
let dn = null;
const langName = (c) => { try { return (dn && dn.of(c)) || c; } catch { return c; } };

function applyStatic() {
  const h = document.documentElement;
  h.lang = uiLang; h.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
  dn = SAFE(() => new Intl.DisplayNames([uiLang], { type: 'language' })) || null;
  const p = $('intro'); p.textContent = t('intro');
  $('q').placeholder = t('placeholder'); $('q').setAttribute('aria-label', t('search')); $('qx').setAttribute('aria-label', t('clear')); $('qx').title = t('clear');
  $('backlbl').textContent = t('back'); $('aboutlink').textContent = t('aboutLink'); $('quizlink').textContent = t('quizLink'); $('uilang').setAttribute('aria-label', t('uiLangLbl'));
  $('more').textContent = '';
  const rnd = $('rnd'); if (rnd) { rnd.querySelector('.rl').textContent = t('random'); rnd.title = t('random'); }
  const qb = $('quizbtn'); if (qb) { qb.querySelector('.rl').textContent = t('quizLink'); qb.title = t('quizTitle'); qb.setAttribute('aria-label', t('quizTitle')); }
  document.querySelectorAll('#uilang button[data-c]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.c === uiLang); });
  const sel = $('uilangsel'); if (sel) { sel.value = uiLang; sel.setAttribute('aria-label', t('uiLangLbl')); }
  const vg = document.querySelector('.vg');
  if (vg) { vg.querySelector('.vgl').textContent = t('voice'); const f = vg.querySelector('[data-g=f]'), m = vg.querySelector('[data-g=m]'); f.textContent = t('voiceF'); f.title = t('voiceFTitle'); m.textContent = t('voiceM'); m.title = t('voiceMTitle'); }
  if ($('dictchips').children.length) applyDictBar();
  if ($('themesw').children.length) applyTheme();
  renderLegend(); renderStats(); renderVisits(); renderBuild(); syncFavUi();
}

// ---- 音声（Web Speech API）・コピー ----
const TTS = !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined';
let vgender = 'f', speaking = null;
const FEM = /female|woman|girl|zira|samantha|amelie|am[eé]lie|marie|julie|hortense|anna|helena|elsa|katja|paola|alice|luciana|francisca|joana|monica|m[oó]nica|paulina|yuri|kyoko|haruka|ayumi|nanami|mei-?jia|ting-?ting|xiaoxiao|yaoyao|huihui|milena|tatyana|irina|maged?a|zariyah|laila|hemant?i|kalpana|lekha/i;
const MAL = /\bmale\b|\bman\b|david|mark|thomas|daniel|jorge|diego|luca|cosimo|stefan|hedda?n|ichiro|otoya|kangkang|yunyang|yunxi|pavel|maxim|naayf|hemant\b|ravi|rishi|henri|claude|google.*(uk|us) english/i;
function pickVoice(lang) {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  if (!vs.length) return null;
  const exact = vs.filter((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()), pool = exact.length ? exact : vs;
  const want = vgender === 'f' ? FEM : MAL, avoid = vgender === 'f' ? MAL : FEM;
  return pool.find((v) => want.test(v.name) && !avoid.test(v.name)) || pool.find((v) => !avoid.test(v.name)) || pool[0];
}
function clearPlaying() { document.querySelectorAll('.playing').forEach((e) => e.classList.remove('playing')); speaking = null; }
function speak(text, lang, mark) {
  if (!TTS) return;
  speechSynthesis.cancel(); clearPlaying();
  const u = new SpeechSynthesisUtterance(text); u.lang = BCP47[lang] || lang;
  const v = pickVoice(u.lang); if (v) u.voice = v;
  if (mark) { mark.classList.add('playing'); speaking = mark; }
  u.onend = u.onerror = () => { if (speaking === mark) clearPlaying(); };
  speechSynthesis.speak(u);
}
function flash(btn, txt) { const old = btn.innerHTML; btn.classList.add('flash'); btn.textContent = txt; setTimeout(() => { btn.innerHTML = old; btn.classList.remove('flash'); }, 900); }
function copyText(btn, text) {
  let p; try { p = navigator.clipboard.writeText(text); } catch (e) { p = Promise.reject(e); }
  Promise.resolve(p).then(() => flash(btn, '✓'), () => flash(btn, '×'));
}
const ICON_SPK = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v4h3l4 3.5v-11L6 8z"/><path d="M13 7.5c1.2 1.4 1.2 3.6 0 5"/><path d="M15.5 5.5c2.3 2.6 2.3 6.4 0 9"/></svg>';
const ICON_DICE = '<svg class="dice" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="14" height="14" rx="2.5"/><circle cx="7" cy="7" r=".6"/><circle cx="10" cy="10" r=".6"/><circle cx="13" cy="13" r=".6"/><circle cx="13" cy="7" r=".6"/><circle cx="7" cy="13" r=".6"/></svg>';
const ICON_QUIZ = '<svg class="dice qzi" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.6 7.8c.2-1.3 1.2-2 2.4-2 1.3 0 2.3.8 2.3 1.9 0 1.7-2.3 1.7-2.3 3.4"/><circle cx="10" cy="13.9" r=".5"/></svg>';
const ICON_CP = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="6.5" width="9" height="11" rx="1"/><path d="M4.5 13.5V3.5h8"/></svg>';
const ICON_SHARE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 12.5v-9"/><path d="M6.2 5.8L10 2.2l3.8 3.6"/><path d="M4 9.5V17h12V9.5"/></svg>';
// 共有: 意味ごとの静的ページ（/m/{id}/）を X で共有する。文は見出し語（titleText の平文）＋今の UI 言語の定義の抜粋＋ハッシュタグ
const SHARE_HASHTAG = '#LanguageLearning'; // scripts/build_site.py の SHARE_HASHTAG と揃える
const shareBtn = (m) => {
  const gl = pick(m.gloss), excerpt = gl ? (gl.t.length > 100 ? gl.t.slice(0, 100) + '…' : gl.t) : '';
  const text = titleText(m) + (excerpt ? ' — ' + excerpt : '') + ' ' + SHARE_HASHTAG;
  const url = `https://noun-gender.llll-ll.com/m/${m.id}/`;
  const href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return `<a class="tool share" href="${esc(href)}" target="_blank" rel="noopener" title="${esc(t('share'))}" aria-label="${esc(t('share'))}">${ICON_SHARE}</a>`;
};
const spkBtn = (text, lang) => `<button type="button" class="tool spk" data-say="${esc(text)}" data-lang="${lang}" title="${esc(t('speak'))}" aria-label="${esc(t('speak'))}"${TTS ? '' : ' hidden'}>${ICON_SPK}</button>`;

// ---- クイズ（#/quiz）: 1問ごとに、答えた直後にその場で正誤と正解を見せる。出題ロジックは quiz.js（画面に依存しない）。
// 保存キーは ng.quiz（出題言語と自己ベスト）。辞書言語 ng.dict・UI言語 ng.ui とは別物。保存できない環境でも動く（保存だけ無効）
let QL = [], QPOOL = [], Q = null, qstore = { langs: [], best: 0, ok: false };
const EV_KEY = { kaikki: 'evKaikki', claude: 'evClaude', codex: 'evCodex' };
function initQuiz() {
  QL = LC.filter((c) => (D.langs.find((l) => l.c === c) || {}).g && LANG_GENDERS[c]); // 性のある言語（辞書言語と同じ並び）
  QPOOL = buildPool(M, QL);
}
let qloaded = false;
function loadQuizStore() { if (qloaded) return; qloaded = true; qstore = loadStore(SAFE(() => localStorage), QL); } // 保存は最初にクイズを開いたときに読む（開かない人の localStorage には何も書かない）
const qSave = () => saveStore(SAFE(() => localStorage), qstore);
function quizStart() { Q = { streak: 0, recent: [], idx: 0, right: 0, missed: [], cur: null, over: false }; quizAsk(); }
function quizAgain() { Q.idx = 0; Q.right = 0; Q.missed = []; Q.over = false; quizAsk(); } // 連続正解は引き継ぐ
function quizAsk() {
  const it = pickItem(QPOOL, qstore.langs, Q.recent);
  if (!it) { Q.cur = null; return; }
  Q.cur = { ...it, ans: null };
  Q.recent.push(it.key);
  const lim = recentLimit(QPOOL, qstore.langs); while (Q.recent.length > lim) Q.recent.shift();
}
const ICON_OK = '<svg class="qi" viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10.5l4.2 4.2L16.5 5.5"/></svg>';
const ICON_NG = '<svg class="qi" viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>';
const gName = (g) => t('g' + g);
const quizWord = (c, w) => `<span class="mk${w.article && !needsSpace(w.article) ? ' nsp' : ''}" lang="${c}" dir="${c === 'ar' ? 'rtl' : 'ltr'}">${w.article ? `<span class="art">${esc(w.article)}</span>` : ''}<span class="word">${esc(w.word)}</span></span>`;
function quizShell() {
  const on = new Set(qstore.langs);
  const chips = QL.map((c) => `<button type="button" class="chip k${(c.charCodeAt(0) + c.charCodeAt(1)) % 3}" data-w="${c}" data-qlang="${c}" lang="${uiLang}" aria-pressed="${on.has(c)}">${esc(langName(c))}</button>`).join('');
  const isAll = on.size === QL.length, isReset = on.size === 1 && on.has(QL[0]);
  return `<section class="quiz" aria-labelledby="quiz-h"><h2 class="title" id="quiz-h">${esc(t('quizTitle'))}</h2>
   <p class="qz-lead">${esc(t('quizLead'))}</p>
   <div class="dictbar qz-langs"><span>${esc(t('quizLangs'))}</span><span class="chipgrid">${chips}</span><span class="dictacts"><button type="button" class="chip all qz-all" data-qall${isAll ? ' disabled aria-disabled="true"' : ''}>${esc(t('quizLangsAll'))}</button><button type="button" class="chip all qz-rst" data-qreset${isReset ? ' disabled aria-disabled="true"' : ''}>${esc(t('quizLangsReset'))}</button></span></div>
   ${qstore.ok ? '' : `<p class="qz-note">${esc(t('quizSaveOff'))}</p>`}
   <div id="qz-body"></div><p class="sr" id="qz-live" role="status" aria-live="polite" aria-atomic="true"></p></section>`;
}
function quizStats() {
  const n = Q.idx + (Q.cur && !Q.cur.ans ? 1 : 0);
  return `<div class="stats qz-stats"><span class="tag stat main">${esc(t('quizProgress', { n: Math.min(n, SET_SIZE), total: SET_SIZE }))}</span><span class="tag stat">${esc(t('quizStreak', { n: Q.streak }))}</span><span class="tag stat">${esc(t('quizBest', { n: qstore.best }))}</span></div>`;
}
function quizResultHtml() {
  const it = Q.cur, m = M[it.mi], w = m.words[it.c][it.wi], right = it.ans === it.g;
  const ev = (w.evidence || []).map((e) => t(EV_KEY[e] || e)).join(' ・ ');
  return `<div class="qz-res ${right ? 'ok' : 'ng'}">
   <p class="qz-verdict">${right ? ICON_OK : ICON_NG}<b>${esc(t(right ? 'quizRight' : 'quizWrong'))}</b></p>
   <p class="qz-line"><span class="il">${esc(t('quizAnswer'))}</span>${quizWord(it.c, w)}${badge(it.g)}<span class="qz-gn">${esc(gName(it.g))}</span>${spkBtn(withArt(w.article, w.word), it.c)}${favBtn(m.id)}</p>
   ${right ? '' : `<p class="qz-line"><span class="il">${esc(t('quizYours'))}</span>${badge(it.ans)}<span class="qz-gn">${esc(gName(it.ans))}</span></p>`}
   ${ev ? `<p class="qz-line qz-ev"><span class="il">${esc(t('quizEvidence'))}</span><span>${esc(ev)}</span></p>` : ''}
   <p class="qz-line"><a class="qz-link" href="#/m/${m.id}" data-nav>${esc(t('quizCard'))}</a></p></div>`;
}
function quizOverHtml() {
  const miss = Q.missed.map((x) => {
    const m = M[x.mi], w = m.words[x.c][x.wi], gl = pick(m.gloss);
    return `<li class="qz-miss"><span class="qz-line">${quizWord(x.c, w)}${badge(x.g)}<span class="qz-gn">${esc(gName(x.g))}</span><span class="qz-lg" lang="${uiLang}">${esc(langName(x.c))}</span>${favBtn(m.id)}</span>
     <a class="qz-link qz-mg" href="#/m/${m.id}" data-nav lang="${gl ? gl.lang : uiLang}">${esc(gl ? gl.t : m.id)}</a></li>`;
  }).join('');
  return `${quizStats()}<article class="card qz-card"><div class="cardhead"><span class="title" id="qz-over" tabindex="-1">${esc(t('quizOver'))}</span></div>
   <p class="qz-score">${esc(t('quizScore', { n: Q.right, total: SET_SIZE }))}</p>
   ${Q.missed.length ? `<h3 class="il qz-h">${esc(t('quizReview'))}</h3><ul class="qz-missl">${miss}</ul>` : `<p>${esc(t('quizPerfect'))}</p>`}
   <div class="qz-acts"><button type="button" class="k1" data-qagain>${esc(t('quizAgain'))}</button><button type="button" class="k2" data-qquit>${esc(t('quizQuit'))}</button></div></article>`;
}
function quizBodyHtml() {
  if (Q.over) return quizOverHtml();
  const it = Q.cur;
  if (!it) return `<p class="empty">${esc(t('quizNone'))}</p>`;
  const m = M[it.mi], w = m.words[it.c][it.wi], gl = pick(m.gloss), n = parseInt(m.id.slice(1), 10) || 0;
  const ask = t('quizAsk', { lang: langName(it.c) });
  const btns = LANG_GENDERS[it.c].map((g) => {
    const cls = it.ans ? (g === it.g ? ' right' : g === it.ans ? ' miss' : ' dim') : '';
    const mark = it.ans ? (g === it.g ? '<span class="qz-mk ok"></span>' : g === it.ans ? '<span class="qz-mk ng"></span>' : '') : '';
    const lab = gName(g) + (it.ans ? `（${t(g === it.g ? 'quizRight' : 'quizWrong')}）` : '');
    return `<button type="button" class="qz-ch${cls}" data-g="${g}" aria-keyshortcuts="${g}" aria-label="${esc(lab)} (${g})"${it.ans ? ' aria-disabled="true"' : ''}>${badge(g)}<span class="qz-gn">${esc(gName(g))}</span>${mark}</button>`;
  }).join('');
  const last = Q.idx >= SET_SIZE;
  return `${quizStats()}<article class="card qz-card v${n % 3}" data-id="${m.id}">
   <div class="cardhead">${m.art ? `<img class="pic" src="${esc(m.art)}" alt="" width="72" height="72" onerror="this.remove()">` : ''}<span class="title qz-q" id="qz-q" tabindex="-1" lang="${it.c}" dir="${it.c === 'ar' ? 'rtl' : 'ltr'}">${esc(w.word)}</span></div>
   <p class="qz-def"><span class="il">${esc(t('def'))}</span><span class="gl" lang="${gl ? gl.lang : uiLang}" dir="auto">${gl ? (gl.fb ? fb('fbGloss', gl.lang) : '') + esc(gl.t) : esc(t('noDef'))}</span></p>
   <p class="qz-ask" id="qz-ask">${esc(ask)}</p>
   <div class="qz-choices" role="group" aria-labelledby="qz-ask">${btns}</div>
   ${it.ans ? quizResultHtml() + `<div class="qz-nextw"><button type="button" class="k1 qz-next" data-qnext>${esc(t(last ? 'quizFinish' : 'quizNext'))}</button></div>` : ''}
   <p class="qz-keys">${esc(t('quizKeys'))}</p></article>`;
}
function quizBody(focus) {
  const b = $('qz-body'); if (!b) return;
  b.innerHTML = quizBodyHtml(); syncFavUi();
  if (focus === 'next') { const x = b.querySelector('.qz-next'); if (x) x.focus(); }
  else if (focus === 'q') { const x = b.querySelector('#qz-q') || b.querySelector('#qz-over'); if (x) x.focus({ preventScroll: false }); }
}
function quizAnswer(g) {
  const it = Q && Q.cur; if (!it || it.ans || Q.over || !LANG_GENDERS[it.c].includes(g)) return;
  it.ans = g; Q.idx++;
  const right = g === it.g, w = M[it.mi].words[it.c][it.wi];
  if (right) { Q.right++; Q.streak++; if (Q.streak > qstore.best) { qstore.best = Q.streak; qSave(); } }
  else { Q.streak = 0; Q.missed.push({ mi: it.mi, c: it.c, wi: it.wi, g: it.g, yours: g }); }
  quizBody('next');
  const live = $('qz-live'); if (live) live.textContent = `${t(right ? 'quizRight' : 'quizWrong')}。${t('quizAnswer')}: ${withArt(w.article, w.word)}、${gName(it.g)}（${it.g}）`;
}
function quizNext() {
  if (!Q || Q.over || !Q.cur || !Q.cur.ans) return;
  if (Q.idx >= SET_SIZE) Q.over = true; else quizAsk();
  const live = $('qz-live'); if (live) live.textContent = '';
  quizBody('q');
}
function quizSetLangs(next) {
  qstore.langs = next; qSave();
  if (Q && Q.cur && !Q.cur.ans && !next.includes(Q.cur.c)) quizAsk(); // 答える前の問題の言語が外れたら、数えずに出し直す
  render();
}
function quizQuit() { Q = null; nav('#/', true); }
function openQuiz() { if (route.type === 'quiz') return; Q = null; nav(hashFor('quiz')); }
function onQuizClick(e) {
  const a = e.target.closest('a[data-nav]'); if (a) { e.preventDefault(); nav(a.getAttribute('href')); return true; }
  const cl = e.target.closest('[data-qlang]'); if (cl) { const c = cl.dataset.qlang; quizSetLangs(toggleLang(qstore.langs, c, QL)); const b = document.querySelector(`#list [data-qlang="${c}"]`); if (b) b.focus(); return true; }
  if (e.target.closest('[data-qall]')) { quizSetLangs([...QL]); return true; }
  if (e.target.closest('[data-qreset]')) { quizSetLangs(resetLangs(QL)); return true; }
  const ch = e.target.closest('.qz-ch'); if (ch) { quizAnswer(ch.dataset.g); return true; }
  if (e.target.closest('[data-qnext]')) { quizNext(); return true; }
  if (e.target.closest('[data-qagain]')) { quizAgain(); render(); quizBody('q'); return true; }
  if (e.target.closest('[data-qquit]')) { quizQuit(); return true; }
  return false;
}
function onQuizKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || !Q) return false;
  const tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
  if (typing) return false;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['m', 'f', 'n'].includes(k)) { if (Q.cur && !Q.cur.ans && !Q.over) { e.preventDefault(); quizAnswer(k); } return true; }
  if (k === 'Enter' && !(tg && tg.closest && tg.closest('button, a'))) { if (Q.cur && Q.cur.ans && !Q.over) { e.preventDefault(); quizNext(); return true; } }
  return false;
}

// ---- 検索の索引 ----
const TIER_RANK = { same: 3, near: 2, related: 1 };
function buildIndex() {
  entries = []; glossEntries = []; exactMap = new Map();
  M.forEach((m, mi) => {
    for (const c of LC) {
      (m.words[c] || []).forEach((w, wi) => {
        const keys = [norm(w.word)];
        if (w.article) keys.push(norm(withArt(w.article, w.word)));
        entries.push({ mi, c, wi, kind: 'word', keys, tr: TIER_RANK[w.tier] || 0 });
        if (w.plural) {
          const pk = [norm(w.plural)];
          if (w.pluralArticle) pk.push(norm(withArt(w.pluralArticle, w.plural)));
          entries.push({ mi, c, wi, kind: 'plural', keys: pk, tr: TIER_RANK[w.tier] || 0 });
        }
        const k = keys[0]; if (!exactMap.has(k)) exactMap.set(k, new Set()); exactMap.get(k).add(mi);
      });
      if (m.gloss[c]) glossEntries.push({ mi, c, k: norm(m.gloss[c]) });
    }
  });
}
export function search(q) {
  const nq = norm(q); if (!nq) return [];
  const per = new Map();
  const slot = (mi) => { let r = per.get(mi); if (!r) { r = { mi, score: 0, hits: [], gl: [] }; per.set(mi, r); } return r; };
  for (const e of entries) {
    let best = 0;
    for (const k of e.keys) { const r = k === nq ? 100 : k.startsWith(nq) ? 60 : k.includes(nq) ? 30 : 0; if (r > best) best = r; }
    if (!best) continue;
    if (e.kind === 'plural') best *= 0.8;
    const r = slot(e.mi); r.hits.push({ c: e.c, i: e.wi, kind: e.kind }); r.score = Math.max(r.score, best + e.tr);
  }
  if ([...nq].length >= 2) {
    for (const g of glossEntries) if (g.k.includes(nq)) { const r = slot(g.mi); r.gl.push(g.c); r.score = Math.max(r.score, 10); }
  }
  return [...per.values()].sort((a, b) => b.score - a.score || a.mi - b.mi);
}
const jumpCount = (mi, w) => { const s = exactMap.get(norm(w.word)); return s ? s.size - (s.has(mi) ? 1 : 0) : 0; };

// ---- 描画の部品 ----
function pick(obj) { // 規則は1つ: 選択言語 → 足場（en）→ 無し。足場を使ったら fb: true（呼び出し側が .fb の印を付ける）
  if (!obj) return null;
  if (obj[uiLang] != null) return { t: obj[uiLang], fb: false, lang: uiLang };
  if (obj[FALLBACK_LANG] != null) return { t: obj[FALLBACK_LANG], fb: true, lang: FALLBACK_LANG };
  return null;
}
const fb = (key, lang) => `<span class="fb">${esc(t(key, { lang: langName(lang) }))}</span>`;
const unvStamp = () => `<span class="unv stamp" title="${esc(t('unverifiedTitle'))}">${esc(t('unverified'))}</span>`;
const BAR = { same: 100, near: 66, related: 34 };
const barHtml = (tier) => `<span class="sim"><span class="meter" title="${esc(t(tier))}"><i class="b-${tier === 'related' ? 'far' : tier}" style="width:${BAR[tier] || 34}%"></i></span></span>`;
// 「なし」の記号の規則（docs/site-architecture.md「表示規約」）。空白＝その言語にそもそもその概念が無い／「—」＝概念はあるが値が無い・当てはまらない。「?」は出さない。
// 直書きせず、ここ（HAS と noneMark）だけで決める。HAS.gender はデータの langs[].g と一致する（smoke_site.mjs で照合）
const HAS = {
  gender: new Set(['fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi']),
  article: new Set(['fr', 'de', 'es', 'it', 'pt', 'ar']),
  plural: new Set(['en', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi']),
};
const NONE = { gender: ['gender', 'noneGender'], pgender: ['gender', 'nonePgender'], article: ['article', 'noneArticle'], plural: ['plural', 'nonePlural'] };
function noneMark(lang, kind) {
  const [concept, key] = NONE[kind];
  if (!HAS[concept].has(lang)) return '';
  const why = esc(t(key));
  return `<span class="nm${kind === 'gender' || kind === 'pgender' ? ' badge g-x' : ''}" role="img" tabindex="0" title="${why}" aria-label="${why}" data-tip="${why}">—</span>`;
}
const badge = (g) => `<span class="badge g-${g}">${g}</span>`;
const genderMark = (c, g, kind = 'gender') => (!HAS.gender.has(c) ? '' : g === '—' ? noneMark(c, kind) : badge(g));
const PL_ART_GENDER = { es: { los: 'm', las: 'f' }, it: { i: 'm', gli: 'm', le: 'f' }, pt: { os: 'm', as: 'f' } };
function pluralGender(c, w) {
  if (c === 'de' || c === 'ru') return '—'; // 複数形に性の区別が無い
  const byArt = PL_ART_GENDER[c] && w.pluralArticle && PL_ART_GENDER[c][w.pluralArticle.toLowerCase()];
  return byArt || w.gender;
}

function cellHtml(mi, w, c, hit, plhit) {
  const say = withArt(w.article, w.word);
  const cpy = say + (HAS.gender.has(c) && w.gender && w.gender !== '—' ? ` (${w.gender})` : '');
  let pl = '';
  if (w.plural) {
    const pgm = genderMark(c, pluralGender(c, w), 'pgender'), pg = pgm ? ' ' + pgm : '';
    const pa = w.pluralArticle ? esc(w.pluralArticle) + (needsSpace(w.pluralArticle) ? ' ' : '') : noneMark(c, 'article') ? noneMark(c, 'article') + ' ' : '';
    pl = `<span class="pl${plhit ? ' hit' : ''}" dir="ltr">${esc(t('plural'))} ${c === 'ar' ? '<bdi dir="rtl">' : ''}${pa}<b>${esc(w.plural)}</b>${c === 'ar' ? '</bdi>' : ''}${pg}</span>`;
  }
  else if (noneMark(c, 'plural')) pl = `<span class="pl">${esc(t('plural'))} ${noneMark(c, 'plural')}</span>`;
  const n = jumpCount(mi, w);
  const wordHtml = n
    ? `<span class="word link" lang="${c}" role="link" tabindex="0" data-w="${esc(w.word)}" title="${esc(t('jumpTitle', { n }))}">${esc(w.word)}</span><span class="jump" aria-hidden="true">+${n}</span>`
    : `<span class="word" lang="${c}">${esc(w.word)}</span>`;
  const art = w.article ? `<span class="art">${esc(w.article)}${needsSpace(w.article) ? ' ' : ''}</span>` : noneMark(c, 'article');
  return `<span class="cell">
   <span class="c-word${hit ? ' hit' : ''}" dir="${c === 'ar' ? 'rtl' : 'ltr'}">${art}${wordHtml}</span>
   <span class="c-badge">${genderMark(c, w.gender)}</span><span class="c-pl">${pl}</span>
   <span class="c-tools">${spkBtn(say, c)}<button type="button" class="tool cp" data-copy="${esc(cpy)}" title="${esc(t('copy') + ': ' + cpy)}" aria-label="${esc(t('copy'))}">${ICON_CP}</button></span>
   <span class="c-bn"><span class="c-bar">${barHtml(w.tier)}</span>
   <span class="c-num"><span class="band b-${w.tier === 'related' ? 'far' : w.tier}">${esc(t(w.tier))}</span></span></span>
   <span class="c-unv">${w.checked ? '' : unvStamp()}</span></span>`;
}
function rowHtml(m, mi, c, hits) {
  const ws = m.words[c] || [];
  let inner;
  if (!ws.length) inner = `<span class="none">${esc(t('noWord'))}</span>`;
  else {
    inner = ws.map((w, i) => {
      const hw = hits.some((h) => h.c === c && h.i === i && h.kind === 'word');
      const hp = hits.some((h) => h.c === c && h.i === i && h.kind === 'plural');
      return { w, i, hw, hp, r: (hw ? 10 : 0) + (TIER_RANK[w.tier] || 0) };
    }).sort((a, b) => b.r - a.r || a.i - b.i).map((x) => cellHtml(mi, x.w, c, x.hw, x.hp)).join('');
  }
  return `<div class="row" data-lang="${c}"><div class="lang"><b class="lc">${c}</b><span class="ln">${esc(langName(c))}</span></div><div class="cells">${inner}</div></div>`;
}
function titleHtml(m) {
  const same = (c) => (m.words[c] || []).filter((w) => w.tier === 'same').map((w) => esc(w.word)).join(' / ');
  const dl = dictList(), hl = dl.includes(uiLang) ? uiLang : dl[0];
  const own = same(hl);
  if (own) return own;
  let alt = '', altLang = '';
  for (const c of dl) { alt = same(c); if (alt) { altLang = c; break; } }
  return `<span class="scaf">${esc(t('noSame', { lang: langName(hl) }))}</span> ${alt}${alt ? fb('fbWord', altLang) : ''}`;
}
function cardHtml(r) {
  const m = M[r.mi], hits = r.hits || [];
  const gl = pick(m.gloss), ex = pick(m.example), hy = pick(m.broader);
  const dp = pick(DOMAIN[m.domain]), dom = dp ? dp.t : m.domain;
  // 一致の添え書きは「語の行の強調で見えない一致」だけ: 辞書言語に出していない言語の語、定義の文。表示中の語・複数形は行の反転で足りるので出さない
  const matchedBits = [...new Set(hits.filter((h) => !dictLangs.has(h.c)).map((h) => t('matchedWord', { lang: langName(h.c), w: m.words[h.c][h.i][h.kind === 'plural' ? 'plural' : 'word'] })))];
  if ((r.gl || []).length) matchedBits.push(t('matchedGlossLine'));
  const matched = matchedBits.length ? `<div class="matched">${matchedBits.map(esc).join(' ・ ')}</div>` : '';
  const order = dictList();
  const n = parseInt(m.id.slice(1), 10) || 0;
  return `<article class="card v${n % 3}" data-id="${m.id}">
   <div class="cardhead">${m.art ? `<img class="pic" src="${esc(m.art)}" alt="${esc(gl ? gl.t : '')}" width="72" height="72" onerror="this.remove()">` : ''}<span class="title">${titleHtml(m)}</span>
    <span class="tag" data-dom="${esc(m.domain)}" lang="${dp ? dp.lang : uiLang}">${esc(dom)}</span>${dp && dp.fb ? '<span class="fb">' + esc(FALLBACK_LANG) + '</span>' : ''}${favBtn(m.id)}${shareBtn(m)}</div>
   <div class="rows">
    ${hy ? `<div class="ib"><div class="ilw"><span class="il">${esc(t('kindOf'))}</span></div><div class="ic">${esc(hy.t)}${hy.fb ? ' <span class="fb fb-l">en</span>' : ''}</div></div>` : ''}
    <div class="ib"><div class="ilw"><span class="il">${esc(t('def'))}</span></div><div class="ic"><div class="gl" lang="${gl ? gl.lang : uiLang}" dir="auto">${gl ? (gl.fb ? fb('fbGloss', gl.lang) : '') + esc(gl.t) : `<span class="none">${esc(t('noDef'))}</span>`}</div></div></div>
    ${ex ? `<div class="ib"><div class="ilw"><span class="il">${esc(t('exl'))}</span></div><div class="ic ex" lang="${ex.lang}" dir="auto">${ex.fb ? fb('fbExample', ex.lang) : ''}<i>${rich(ex.t)}</i>${spkBtn(stripMark(ex.t), ex.lang)}</div></div>` : ''}
   ${matched}<div class="rtop"></div>
   ${order.map((c) => rowHtml(m, r.mi, c, hits)).join('')}</div></article>`;
}

function renderLegend() {
  const sw = (marker, txt) => `<div class="sw"><span class="swm">${marker}</span><span>${esc(txt)}</span></div>`;
  const bar = (tier, key) => sw(barHtml(tier), t(key));
  $('legend').setAttribute('aria-label', t('lgAbout'));
  $('legend').innerHTML = `
    <div class="lb"><span class="il">${esc(t('lgAbout'))}</span><div class="lcnt"><p>${esc(t('lgAbout1'))}</p><p>${esc(t('lgAbout2'))}</p></div></div>
    <div class="lb"><span class="il">${esc(t('lgTier'))}</span><div class="lcnt">${bar('same', 'same')}${bar('near', 'near')}${bar('related', 'related')}<p>${esc(t('lgTierNote'))}</p></div></div>
    <div class="lb"><span class="il">${esc(t('lgGender'))}</span><div class="lcnt">
      ${sw(badge('m'), t('gm'))}${sw(badge('f'), t('gf'))}${sw(badge('n'), t('gn'))}${sw(badge('mf'), t('gmf'))}${sw(noneMark('fr', 'gender'), t('gx'))}</div></div>
    <div class="lb"><span class="il">${esc(t('lgMarks'))}</span><div class="lcnt">
      ${sw(unvStamp(), t('lgMarkUnv'))}${sw('<span class="fb">en</span>', t('lgMarkFb'))}${sw('<span class="word link" style="cursor:auto">plaisir</span><span class="jump">+1</span>', t('lgMarkJump'))}</div></div>
    <div class="lb"><span class="il">${esc(t('lgShortcuts'))}</span><div class="lcnt"><p class="kbd">${esc(t('lgKeys'))}</p></div></div>`;
}

// ---- ルーティング ----
function parseHash(h) {
  const s = (h || '').replace(/^#/, '');
  let m;
  if ((m = s.match(/^\/m\/([A-Za-z0-9_-]+)\/?$/))) return { type: 'meaning', id: m[1], q: '' };
  if (/^\/fav\/?$/.test(s)) return { type: 'fav', q: '', id: '' };
  if (/^\/about\/?$/.test(s)) return { type: 'about', q: '', id: '' };
  if (/^\/quiz\/?$/.test(s)) return { type: 'quiz', q: '', id: '' };
  if ((m = s.match(/^\/q\/(.*)$/))) { let q = m[1]; try { q = decodeURIComponent(q); } catch { /* そのまま */ } return { type: 'search', q, id: '' }; }
  return { type: 'home', q: '', id: '' };
}
const hashFor = (type, v) => type === 'about' ? '#/about' : type === 'quiz' ? '#/quiz' : type === 'fav' ? '#/fav' : type === 'meaning' ? '#/m/' + v : type === 'search' ? '#/q/' + encodeURIComponent(v) : '#/';

function nav(hash, replace) {
  if (replace) history.replaceState({ d: depth }, '', hash);
  else { depth++; history.pushState({ d: depth }, '', hash); }
  applyRoute(!replace);
}
function applyRoute(scroll) {
  route = parseHash(location.hash);
  shown = route.type === 'search' || route.type === 'fav' ? PAGE.search : PAGE.home;
  if ($('q').value !== route.q) $('q').value = route.q;
  syncX();
  render();
  if (scroll) window.scrollTo({ top: Math.max(0, $('status').getBoundingClientRect().top + scrollY - 16), behavior: 'instant' });
}
function render() {
  const list = $('list'), em = $('empty'), more = $('morewrap');
  const isAbout = route.type === 'about', isQuiz = route.type === 'quiz';
  $('back').disabled = depth === 0 && !isAbout && !isQuiz;
  $('legend').hidden = isAbout || isQuiz; $('dictbar').hidden = isAbout || isQuiz;
  $('quizbtn') && $('quizbtn').setAttribute('aria-current', isQuiz ? 'page' : 'false');
  if (!D) { $('status').textContent = t('loading'); return; }
  let rows, total;
  if (isQuiz) {
    $('status').textContent = ''; em.hidden = true; more.hidden = true;
    document.title = `${t('quizTitle')} - ${BRAND}`;
    loadQuizStore(); if (!Q) quizStart();
    list.innerHTML = quizShell(); quizBody();
    return;
  }
  if (isAbout) {
    $('status').textContent = ''; em.hidden = true; more.hidden = true;
    document.title = `${t('aboutTitle')} - ${BRAND}`;
    list.innerHTML = aboutHtml();
    return;
  }
  if (route.type === 'meaning') {
    const mi = M.findIndex((m) => m.id === route.id);
    rows = mi >= 0 ? [{ mi, hits: [], gl: [] }] : []; total = rows.length;
    $('status').textContent = mi >= 0 ? t('statusOne', { id: route.id }) : '';
    em.textContent = t('notFound');
    document.title = mi >= 0 ? `${stripMark(titleText(M[mi]))} - ${BRAND}` : BRAND;
  } else if (route.type === 'fav') {
    const ids = favOk ? favValid().slice().reverse() : []; // 新しく付けた順
    total = ids.length; rows = ids.slice(0, shown).map((id) => ({ mi: byId.get(id), hits: [], gl: [] }));
    $('status').textContent = favOk ? t('statusFav', { n: total }) : '';
    em.textContent = t(favOk ? 'favEmpty' : 'favOff');
    document.title = `${t('favList', { n: total })} - ${BRAND}`;
  } else if (route.type === 'search' && route.q.trim()) {
    const res = search(route.q); total = res.length; rows = res.slice(0, shown);
    $('status').textContent = t('statusQuery', { q: route.q, n: total });
    em.textContent = t('empty', { q: route.q });
    document.title = `${route.q} - ${BRAND}`;
  } else {
    total = M.length; rows = M.slice(0, shown).map((_, mi) => ({ mi, hits: [], gl: [] }));
    $('status').textContent = '';
    em.textContent = '';
    document.title = BRAND;
  }
  list.innerHTML = rows.map(cardHtml).join('');
  em.hidden = rows.length > 0;
  syncFavUi();
  const left = total - rows.length;
  more.hidden = !(left > 0);
  if (left > 0) $('more').textContent = t('more', { n: left });
}
// ---- About（#/about）: 紙とインクの凡例ブロック（.lb）を節として並べる。数は meanings.json から実行時に数える ----
function aboutHtml() {
  const v = { nl: LC.length, nm: fmt(M.length) };
  const paras = (key) => t(key, v).split('\n').map((x) => `<p>${rich(x)}</p>`).join('');
  const blk = (hk, inner) => `<div class="lb"><h3 class="il">${esc(t(hk))}</h3><div class="lcnt">${inner}</div></div>`;
  const sw = (marker, txt) => `<div class="sw"><span class="swm">${marker}</span><span>${esc(txt)}</span></div>`;
  const colors = `${sw(badge('m'), t('gm'))}${sw(badge('f'), t('gf'))}${sw(badge('n'), t('gn'))}${sw(badge('mf'), t('gmf'))}`;
  const link = (href, key) => `<a href="${href}" target="_blank" rel="noopener">${esc(t(key))}</a>`;
  return `<section class="legend about" aria-labelledby="about-h"><h2 class="title" id="about-h">${esc(t('aboutTitle'))}</h2>
   ${blk('aboutWhatH', paras('aboutWhat'))}${blk('aboutUseH', paras('aboutUse'))}
   ${blk('aboutColorH', colors + paras('aboutColor'))}${blk('aboutDataH', paras('aboutData'))}
   ${blk('aboutLimitH', paras('aboutLimit'))}${blk('aboutSrcH', `<p>${esc(t('aboutSrc'))}</p>`.replace('Wiktionary', '<a href="https://www.wiktionary.org/" target="_blank" rel="noopener">Wiktionary</a>'))}
   ${blk('aboutAuthH', `<p>${esc(t('aboutAuth'))}</p><p class="links">${link('https://github.com/kako-jun/noun-gender', 'aboutRepo')} ・ ${link('https://llll-ll.com/', 'aboutSite')} ・ ${link('https://github.com/sponsors/kako-jun', 'aboutSponsor')}</p>`)}</section>`;
}
function titleText(m) {
  const dl = dictList(), hl = dl.includes(uiLang) ? uiLang : dl[0];
  const own = (m.words[hl] || []).filter((w) => w.tier === 'same').map((w) => w.word);
  if (own.length) return own.join(' / ');
  const o = dl.map((c) => (m.words[c] || []).filter((w) => w.tier === 'same').map((w) => w.word)).find((a) => a.length);
  return (o || dl.map((c) => (m.words[c] || [])[0]).filter(Boolean).map((w) => w.word).slice(0, 1)).join(' / ') || m.id;
}

function setUiLang(c, persist) {
  uiLang = c; t = makeT(c);
  if (persist) SAFE(() => localStorage.setItem('ng.ui', c));
  applyStatic(); render();
}

// ---- テーマ（ライト・自動・ダーク）: 保存キー ng.theme（'light'|'auto'|'dark'）。触るまで何も書かない。UI言語・辞書言語とは別物。
// 実際の切替は html[data-theme=light|dark]（index.html の head のインラインで初回描画前に付け、ここで以後を引き継ぐ）。自動は OS の prefers-color-scheme に追従 ----
const THEMES = ['light', 'auto', 'dark'];
const ICON_THEME = {
  light: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10" cy="10" r="3.4"/><path class="s" d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4"/></svg>',
  auto: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle class="s" cx="10" cy="10" r="6.6"/><path d="M10 3.4a6.6 6.6 0 0 1 0 13.2z" fill="currentColor" stroke="none"/></svg>',
  dark: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path class="s" d="M16.2 12.3A6.8 6.8 0 0 1 7.7 3.8a6.8 6.8 0 1 0 8.5 8.5z"/></svg>',
};
const themeMQ = SAFE(() => matchMedia('(prefers-color-scheme: dark)'));
let themePref = 'auto';
function loadTheme() { const s = SAFE(() => localStorage.getItem('ng.theme')); themePref = THEMES.includes(s) ? s : 'auto'; }
function applyTheme() {
  const dark = themePref === 'dark' || (themePref === 'auto' && !!(themeMQ && themeMQ.matches));
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.querySelectorAll('#themesw button[data-t]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.t === themePref); const n = t('theme' + b.dataset.t[0].toUpperCase() + b.dataset.t.slice(1)); b.title = n; b.setAttribute('aria-label', n); });
  $('themesw').setAttribute('aria-label', t('themeLbl'));
}
function setTheme(p) { themePref = p; SAFE(() => localStorage.setItem('ng.theme', p)); applyTheme(); }
function buildTheme() {
  const box = $('themesw');
  THEMES.forEach((p, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.t = p; b.className = 'k' + i; b.innerHTML = ICON_THEME[p];
    b.onclick = () => setTheme(p);
    box.appendChild(b);
  });
  if (themeMQ) { const f = () => { if (themePref === 'auto') applyTheme(); }; if (themeMQ.addEventListener) themeMQ.addEventListener('change', f); else if (themeMQ.addListener) themeMQ.addListener(f); }
}

// ---- 右上の言語切替: 2言語ならセグメント（1タップ）、3言語以上はプルダウン ----
function buildUiLang() {
  const box = $('uilang');
  if (CHOICES.length <= 2) {
    CHOICES.forEach((c) => {
      const b = document.createElement('button');
      b.textContent = LANG_NAMES[c] || c; b.dataset.c = c; b.type = 'button'; b.lang = c;
      b.className = 'k' + ((c.charCodeAt(0) + c.charCodeAt(1)) % 3);
      b.onclick = () => setUiLang(c, true);
      box.appendChild(b);
    });
  } else {
    const sel = document.createElement('select'); sel.id = 'uilangsel';
    CHOICES.forEach((c) => { const o = document.createElement('option'); o.value = c; o.textContent = LANG_NAMES[c] || c; o.lang = c; sel.appendChild(o); });
    sel.onchange = () => setUiLang(sel.value, true);
    box.appendChild(sel);
  }
}

// 右上の操作群（.hdr-r）が折り返して2段以上になったら、その分だけヘッダーの上の余白を足してタイトル・統計札と重ならないようにする（1 段のうちは従来の配置のまま）
function fitHeader() {
  const hr = document.querySelector('.hdr-r'), hd = document.querySelector('header'); if (!hr || !hd) return;
  const h = hr.getBoundingClientRect().height, narrow = matchMedia('(max-width:700px)').matches;
  hd.style.removeProperty('--hpt');
  if (h > 34) hd.style.setProperty('--hpt', Math.round(10 + h + 8 - (narrow ? 30 : 0)) + 'px');
}
function watchHeader() {
  const hr = document.querySelector('.hdr-r'); if (!hr) return;
  if (window.ResizeObserver) new ResizeObserver(fitHeader).observe(hr); else addEventListener('resize', fitHeader);
  addEventListener('resize', fitHeader); fitHeader();
}

// ---- 起動 ----
function initChrome() {
  loadFavs();
  uiLang = detectUiLang(); t = makeT(uiLang);
  buildUiLang();
  loadTheme(); buildTheme(); applyTheme(); watchHeader();
  const r = document.createElement('button'); r.id = 'rnd'; r.type = 'button'; r.className = 'rnd k1'; r.innerHTML = ICON_DICE + '<span class="rl"></span>'; $('q').closest('.search').appendChild(r);
  r.onclick = () => {
    if (!M.length) return;
    const cur = route.type === 'meaning' ? route.id : '';
    const pool = M.filter((m) => m.id !== cur);
    const m = pool[Math.floor(Math.random() * pool.length)] || M[0];
    nav(hashFor('meaning', m.id));
  };
  const f = document.createElement('button'); f.id = 'favlist'; f.type = 'button'; f.className = 'rnd k0'; f.hidden = true; f.innerHTML = ICON_STAR + '<span class="rl"></span>'; $('q').closest('.search').appendChild(f);
  f.onclick = () => { if (route.type !== 'fav') nav(hashFor('fav')); };
  const qz = document.createElement('button'); qz.id = 'quizbtn'; qz.type = 'button'; qz.className = 'rnd k2'; qz.innerHTML = ICON_QUIZ + '<span class="rl"></span>'; $('q').closest('.search').appendChild(qz);
  qz.onclick = openQuiz;
  const g = document.createElement('span'); g.className = 'vg'; g.hidden = !TTS;
  g.innerHTML = '<span class="vgl"></span><button type="button" data-g="f" aria-pressed="true"></button><button type="button" data-g="m" aria-pressed="false"></button>';
  g.addEventListener('click', (e) => { const b = e.target.closest('button[data-g]'); if (!b) return; vgender = b.dataset.g; g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.g === vgender)); });
  document.querySelector('header').appendChild(g);
  applyStatic();
  depth = (history.state && history.state.d) || 0;
}

document.addEventListener('click', (e) => {
  const nm = e.target.closest('.nm');
  document.querySelectorAll('.nm.open').forEach((x) => { if (x !== nm) x.classList.remove('open'); });
  if (nm) nm.classList.toggle('open');
});
$('list').addEventListener('click', (e) => {
  if (route.type === 'quiz' && onQuizClick(e)) return;
  const sp = e.target.closest('.spk');
  if (sp) { const cell = sp.closest('.cell'), ex = sp.closest('.ic'), ql = sp.closest('.qz-line'); speak(sp.dataset.say, sp.dataset.lang, cell ? cell.querySelector('.c-word') : ex ? ex.querySelector('i') : ql && ql.querySelector('.mk')); return; }
  const fv = e.target.closest('.fav'); if (fv) { toggleFav(fv.dataset.fav); return; }
  const cp = e.target.closest('.cp'); if (cp) { copyText(cp, cp.dataset.copy); return; }
  const w = e.target.closest('.word.link'); if (w) nav(hashFor('search', w.dataset.w));
});
$('list').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const w = e.target.closest('.word.link'); if (w) nav(hashFor('search', w.dataset.w)); } });
$('more').onclick = () => { shown += PAGE.search; render(); };
$('back').onclick = () => { if (depth > 0) history.back(); else if (route.type === 'about' || route.type === 'quiz') nav('#/', true); };
$('aboutlink').onclick = (e) => { e.preventDefault(); if (route.type !== 'about') nav('#/about'); };
$('quizlink').onclick = (e) => { e.preventDefault(); openQuiz(); };
$('brand').onclick = () => nav('#/');
$('brand').addEventListener('keydown', (e) => { if (e.key === 'Enter') nav('#/'); });
function syncX() { $('qx').hidden = !$('q').value; }
$('qx').addEventListener('mousedown', (e) => e.preventDefault());
$('qx').onclick = () => { $('q').value = ''; $('q').dispatchEvent(new Event('input')); $('q').focus(); };
$('q').addEventListener('input', (e) => {
  const v = e.target.value; syncX();
  history.replaceState({ d: depth }, '', v.trim() ? hashFor('search', v) : '#/');
  route = parseHash(location.hash); shown = route.type === 'search' ? PAGE.search : PAGE.home; render();
});
window.addEventListener('popstate', (e) => { depth = (e.state && e.state.d) || 0; applyRoute(false); });
document.addEventListener('keydown', (e) => {
  if (route.type === 'quiz' && e.key !== 'Escape' && onQuizKey(e)) return;
  const tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable);
  if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); $('q').focus(); }
  else if (e.key === 'Escape') { if (route.type === 'search') nav('#/', true); else if (route.type === 'quiz') quizQuit(); else if (route.type === 'meaning' || route.type === 'about' || route.type === 'fav') nav('#/', true); }
});

// ヘッダーの統計の札（数は meanings.json から実行時に数える。読み込み前は「…」で幅を固定してある）
const fmt = (n) => n.toLocaleString(BCP47[uiLang] || uiLang);
function renderStats() {
  const v = D ? { m: M.length, w: M.reduce((a, m) => a + Object.values(m.words).reduce((b, ws) => b + ws.length, 0), 0) } : null;
  for (const [id, key, k] of [['st-m', 'statM', 'm'], ['st-w', 'statW', 'w']]) { const e = $(id); if (e) e.textContent = t(key, { n: v ? fmt(v[k]) : '…' }); }
}
// 訪問カウンター（任意表示: 失敗・オフライン・異常値では何も出さない。累計は旧サイトの id を引き継ぐ。参照: omaha-iwaku の counter.js）
let visitCount = null;
function renderVisits() { const e = $('visit-counter'); if (!e || visitCount === null) return; e.textContent = 'Views ' + visitCount.toLocaleString('en-US'); e.hidden = false; } // 単位は UI 言語に関係なく英語固定
function renderBuild() { const e = $('build-version'); if (e) e.textContent = t('updated') + ' ' + e.dataset.date; }
// 本番のホストで開かれたときだけ数える（increment）。workers.dev・localhost・プレビューは読むだけ（get）
const COUNT_HOST = 'noun-gender.llll-ll.com';
// 完全一致。本番に別名（www 等）を足しても、その名前では数えない（get だけ）。足すときはここを直す。
async function loadVisits() {
  try {
    const action = location.hostname === COUNT_HOST ? 'increment' : 'get';
    const r = await fetch(`https://api.nostalgic.llll-ll.com/visit?action=${action}&id=noun-gender-639f7fa2&format=text`, { cache: 'no-store' });
    if (!r.ok) return;
    const s = (await r.text()).trim();
    if (!/^\d+$/.test(s)) return;
    visitCount = Number(s); renderVisits();
  } catch { /* カウンターなし */ }
}

async function boot() {
  initChrome();
  render();
  try {
    const v = (document.querySelector('meta[name=ng-data]') || {}).content || '';
    const res = await fetch('meanings.json' + (v && v !== '__DATA_VERSION__' ? '?v=' + encodeURIComponent(v) : ''));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    D = await res.json();
  } catch (err) {
    $('status').textContent = t('loadError'); return;
  }
  M = D.meanings; LC = D.langs.map((l) => l.c).sort((a, b) => ((i) => (i < 0 ? 99 : i))(DICT_LANG_ORDER.indexOf(a)) - ((i) => (i < 0 ? 99 : i))(DICT_LANG_ORDER.indexOf(b)));
  loadDictLangs(); buildDictBar();
  byId = new Map(M.map((m, i) => [m.id, i]));
  buildIndex(); initQuiz();
  applyRoute(false); renderStats(); loadVisits();
  window.__ng = { ready: true, count: M.length };
}
boot();
