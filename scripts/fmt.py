#!/usr/bin/env python3
"""語ファイルを正規形（docs/data-model.md 4章）に書き直す。

実行:
    uv run python3 scripts/fmt.py              # data/words/ の全部を書き直す
    uv run python3 scripts/fmt.py PATH ...     # ファイルやディレクトリ（下の *.json 全部）を指定
    uv run python3 scripts/fmt.py --check      # 書き直さず、正規形でないファイルを一覧にする

正規形: UTF-8（BOM なし）・LF・インデント2・キーの順序・senses と retired は id の昇順・文字列は NFC・
整数は小数点なし。判定は scripts/validate_words.py の E03 と同じ（どちらも scripts/wordlib.py の canonicalize()）。
先頭の BOM は外して書き直す。UTF-8 や JSON として読めないファイル・同じキーが2回あるファイル・
大きすぎて有限の数として読めない数（1e400 など）があるファイルは書き直さない
（直し方が1つに決まらないため。scripts/validate_words.py の E01 で場所を確かめて手で直す）。
シンボリックリンク（ファイルもディレクトリも）は、たどらず・読まず・書き直さず、そう出す（validate_words.py の E04）。

終了コード:
    0 = 全部正規形（--check）・書き直し終わった
    1 = 正規形でないファイルがある（--check）・書き直せないファイルやシンボリックリンクがある
    2 = 引数のパスが無い
"""

import argparse
import os
import sys
from pathlib import Path

# scripts/__pycache__/ を作らない（wordlib を読み込む前に設定する。.gitignore にもある）
sys.dont_write_bytecode = True

import wordlib as wl  # noqa: E402

BOM = b"\xef\xbb\xbf"


def collect(paths: list[Path]) -> tuple[list[Path], list[Path]]:
    """(書き直す .json ファイル, 読まないシンボリックリンク) を返す。リンクの先のディレクトリには入らない。"""
    files, links = [], []
    for p in paths:
        if p.is_symlink():
            links.append(p)
        elif p.is_dir():
            found = []
            for dirpath, dirnames, filenames in os.walk(p):  # os.walk はリンクのディレクトリに入らない
                d = Path(dirpath)
                links += [d / n for n in dirnames if (d / n).is_symlink()]
                for n in filenames:
                    f = d / n
                    if f.is_symlink():
                        links.append(f)
                    elif n.endswith(".json"):
                        found.append(f)
            files += sorted(found)
        elif p.is_file():
            files.append(p)
        else:
            raise FileNotFoundError(p)
    return list(dict.fromkeys(files)), sorted(dict.fromkeys(links))


def formatted(raw: bytes) -> bytes:
    """正規形のバイト列を返す。直せないときは ValueError（理由つき）。"""
    try:
        word = wl.parse(raw.removeprefix(BOM))
    except UnicodeDecodeError as e:
        raise ValueError(f"UTF-8 として読めない（{e.start} バイト目）") from None
    except ValueError as e:
        lineno = getattr(e, "lineno", None)
        raise ValueError(f"JSON として読めない（{f'{lineno} 行 {e.colno} 列: {e.msg}' if lineno else e}）") from None
    try:
        return wl.canonicalize(word).encode("utf-8")
    except (KeyError, TypeError, AttributeError, ValueError):
        raise ValueError("形が崩れていて正規形を作れない（scripts/validate_words.py の E02 を確かめる）") from None


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except AttributeError:
        pass
    ap = argparse.ArgumentParser(description="語ファイルを正規形に書き直す（docs/data-model.md 4章）")
    ap.add_argument("paths", nargs="*", type=Path, help="ファイルかディレクトリ（既定は data/words/）")
    ap.add_argument("--check", action="store_true", help="書き直さず、正規形でないファイルを一覧にする")
    ap.add_argument("--root", type=Path, default=wl.ROOT, help="リポジトリの根（既定はこのスクリプトのリポジトリ）")
    args = ap.parse_args(argv)

    paths = args.paths
    if not paths:
        words = args.root / "data" / "words"
        # data/ や data/words/ そのものがリンクなら、たどらずに collect() がリンクとして出す
        link = next((d for d in (args.root / "data", words) if d.is_symlink()), None)
        if link is None and not words.is_dir():
            print("data/words/ がまだ無い（PR 3 の移行で作る）。整形する語ファイルは 0 件。")
            return 0
        paths = [link or words]
    try:
        files, links = collect(paths)
    except FileNotFoundError as e:
        print(f"整形できない: {e} が無い")
        return 2

    changed, broken = [], []
    for f in links:
        broken.append(f)
        print(f"{f.as_posix()}: シンボリックリンクなので、たどらず書き直さない（validate_words.py の E04）")
    for f in files:
        raw = f.read_bytes()
        try:
            new = formatted(raw)
        except ValueError as e:
            broken.append(f)
            print(f"{f.as_posix()}: 書き直せない: {e}")
            continue
        if new == raw:
            continue
        changed.append(f)
        if args.check:
            print(f"{f.as_posix()}: 正規形でない")
        else:
            f.write_bytes(new)
            print(f"{f.as_posix()}: 書き直した")

    print()
    verb = "正規形でない" if args.check else "書き直した"
    print(f"語ファイル {len(files) + len(links)} 件のうち、{verb}もの {len(changed)} 件、書き直せないもの {len(broken)} 件")
    if broken or (args.check and changed):
        if args.check and changed:
            print("直し方: uv run python3 scripts/fmt.py")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
