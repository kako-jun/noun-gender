#!/bin/bash
# D1 Reset Script
# スキーマを再作成してからCSVデータを同期する

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# 使えない（Issue #8 の PR 3 で旧 CSV を消した）: このスクリプトは data/*.csv を読むが、正本は data/words/ の語ファイルに
# 移り、CSV はもう無い。D1 を外すかどうかは PR 7 で kako-jun が決めるまで、このファイルは消さずに残す。
# 下の確かめは、CSV が無いまま D1 の中身を消してしまわないためのもの（D1 に触る前に止める）。
for csv in words translations_fr translations_de translations_es translations_it translations_pt \
           translations_ru translations_ar translations_hi translations_ja translations_zh \
           example_translations memory_tricks_creation; do
  if [ ! -f "$PROJECT_DIR/data/$csv.csv" ]; then
    echo "止めた: data/$csv.csv が無い。旧 CSV は Issue #8 の PR 3 で消した（正本は data/words/）。" >&2
    echo "このスクリプトは CSV から D1 に入れるもので、今は使えない。詳しくは docs/data-model.md の 9章。" >&2
    exit 1
  fi
done

echo "=============================================="
echo "D1 Database Reset"
echo "=============================================="

# スキーマを適用
echo ""
echo "Step 1: Applying schema..."
npx wrangler d1 execute noun-gender-db --remote --file="$SCRIPT_DIR/d1_schema.sql"

echo ""
echo "Step 2: Syncing data from CSV..."
uv run python3 "$SCRIPT_DIR/sync_to_d1.py"

echo ""
echo "=============================================="
echo "D1 Reset Complete!"
echo "=============================================="

# 最終確認
echo ""
echo "Verifying record counts..."
npx wrangler d1 execute noun-gender-db --remote --command "SELECT 'words_en' as tbl, COUNT(*) as cnt FROM words_en;" 2>&1 | grep -A3 '"results"'
