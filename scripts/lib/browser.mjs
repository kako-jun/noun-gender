// playwright の読み込みとブラウザ起動（検査・スモークテスト共通）。
// playwright が別の場所にあるときは PW_FROM=<node_modules の親> を、ブラウザは CHROME_EXE を指定する。
// 指定が無く、既定のブラウザが無いときは ~/.cache/ms-playwright の最新の chrome-headless-shell を探す。
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';

export function loadPlaywright() {
  const req = createRequire(import.meta.url);
  for (const n of ['playwright', 'playwright-core']) { try { return req(n); } catch { /* 次へ */ } }
  if (process.env.PW_FROM) {
    const r = createRequire(path.join(process.env.PW_FROM, '/'));
    for (const n of ['playwright', 'playwright-core']) { try { return r(n); } catch { /* 次へ */ } }
  }
  console.error('playwright が見つかりません（npm i -D playwright か PW_FROM=<node_modules の親>）');
  process.exit(2);
}

function findHeadlessShell() {
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of ['chrome-headless-shell-linux64', 'chrome-linux']) {
      const f = path.join(base, d, sub, 'chrome-headless-shell');
      if (fs.existsSync(f)) return f;
    }
  }
  return undefined;
}

export async function launch(pw) {
  const args = ['--no-sandbox'];
  if (process.env.CHROME_EXE) return pw.chromium.launch({ executablePath: process.env.CHROME_EXE, args });
  try { return await pw.chromium.launch({ args }); } catch (e) {
    const exe = findHeadlessShell();
    if (!exe) throw e;
    return pw.chromium.launch({ executablePath: exe, args });
  }
}
