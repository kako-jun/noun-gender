#!/usr/bin/env python3
"""この環境で何ができるかを調べる（標準ライブラリのみ）。

  uv run python3 scripts/pipeline/check_env.py [--probe-image WORK]

画像は codex の有無・ログイン・画像生成の機能だけを見る（実際に作れるかは --probe-image で1枚作って確かめる。
そのぶん利用枠を使う）。codex 以外の画像の道具は調べられない。
"""
import argparse
import shutil
import subprocess
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
URLS = {"kaikki": "https://kaikki.org/dictionary/French/meaning/c/ch/chat.jsonl",
        "wiktionary": "https://en.wiktionary.org/w/index.php?title=chat&action=raw"}


def run(cmd):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return 1, ""
    return p.returncode, p.stdout + p.stderr


def codex_ready():
    if not shutil.which("codex"):
        return False, "codex が無い"
    if run(["codex", "login", "status"])[0] != 0:
        return False, "codex にログインしていない"
    return True, "codex あり・ログイン済み"


def codex_images():
    ok, why = codex_ready()
    if not ok:
        return False, why
    code, out = run(["codex", "features", "list"])
    for line in out.splitlines():
        parts = line.split()
        if parts and parts[0] == "image_generation":
            return (parts[-1] == "true"), f"codex の image_generation={parts[-1]}（実際の生成は未確認）"
    return False, "codex の画像生成の機能を確認できない"


def reachable(url):
    """(届くか, 届かない理由)。"""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "noun-gender-checker/1.0 (research script)"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status == 200, str(r.status)
    except OSError as e:
        return False, str(e)[:120]


def probe_image(work):
    work = Path(work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    subprocess.run(["bash", str(HERE / "gen_art.sh"), "probe", "A single apple."], cwd=work)
    return (work / "raw" / "probe.png").is_file()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--probe-image", metavar="WORK", help="1枚作って確かめる（WORK はリポの外の作業ディレクトリ）")
    a = ap.parse_args(argv)
    net = {name: reachable(url) for name, url in URLS.items()}
    for name, (ok, reason) in net.items():
        print(f"{name}: " + ("届く" if ok else f"届かない（{reason}）"))
    codex, why = codex_ready()
    print(f"性の独立判定（codex）: {'可' if codex else '不可'}（{why}）")
    images, why = codex_images()
    if a.probe_image:
        images = probe_image(a.probe_image)
        why = "1枚の生成に" + ("成功" if images else "失敗")
    print(f"挿絵（codex）: {'可' if images else '不可'}（{why}）")
    print("done: " + " ".join([f"external={'yes' if any(ok for ok, _ in net.values()) else 'no'}",
                               f"codex={'yes' if codex else 'no'}", f"images={'yes' if images else 'no'}"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
