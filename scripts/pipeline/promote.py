#!/usr/bin/env python3
"""後処理の最後: 挿絵まで揃った data/pending/mNNN.json を data/meanings/ へ移す（移した分だけがサイトに出る）。

  uv run --with jsonschema==4.26.0 python3 scripts/pipeline/promote.py [--dry-run]
"""
import argparse
from pathlib import Path

from jsonschema import Draft202012Validator

import ledger as lg


def promote(root, dry_run=False):
    validator = Draft202012Validator(lg.vm.load_schema())
    moved, kept = [], []
    for f in lg.meaning_files(lg.pending_dir(root)):
        errors, _ = lg.vm.check_meaning(lg.read_json(f), f.name, validator, complete=True,
                                        art_dir=Path(root) / "art")
        dest = lg.meanings_dir(root) / f.name
        if dest.exists():
            errors.append("data/meanings/ に同じ ID がある")
        if errors:
            kept.append((f.stem, errors))
            continue
        moved.append(f.stem)
        if not dry_run:
            f.replace(dest)
    return moved, kept


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(lg.ROOT))
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    moved, kept = promote(a.root, a.dry_run)
    for i in moved:
        print(f"公開 {i}")
    for i, errors in kept:
        print(f"残す {i}: {errors[0]}" + (f"（ほか {len(errors) - 1}件）" if len(errors) > 1 else ""))
    print(f"done: 移動={len(moved)} 残り={len(kept)}{'（dry-run）' if a.dry_run else ''}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
