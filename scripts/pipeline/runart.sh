#!/bin/bash
# usage: runart.sh subjects.tsv [PARALLEL=4]   （作業ディレクトリで実行）
# subjects.tsv: 1行1意味、タブ区切り「ID<TAB>題材の英語1文」。gen_art.sh を最大 PARALLEL 本並列で回し、
# 全部終わったら raw/ の不良（0バイト・壊れた PNG）と失敗（exit!=0）を一覧して、不良があれば終了コード 1。
# 背景実行の注意: `cmd && ( … ) &` は cd ごと背景に回る。呼ぶ側は `cd $WORK; (bash runart.sh …) &` と書く。
here=$(cd "$(dirname "$0")" && pwd)
tsv=$1; par=${2:-4}
[ -s "$tsv" ] || { echo "usage: runart.sh subjects.tsv [PARALLEL]" >&2; exit 2; }
mkdir -p gen raw
ids=()
while IFS=$'\t' read -r id subj; do
  [ -z "$id" ] && continue
  ids+=("$id")
  bash "$here/gen_art.sh" "$id" "$subj" &
  while [ "$(jobs -rp | wc -l)" -ge "$par" ]; do wait -n; done
done < "$tsv"
wait
bad=0
for id in "${ids[@]}"; do
  if ! grep -q "^exit=0 $id " gen/status.txt 2>/dev/null || grep -q "^bad $id " gen/status.txt 2>/dev/null || [ ! -s "raw/$id.png" ]; then
    echo "NG $id"; bad=1
  fi
done
echo "done: n=${#ids[@]} parallel=$par ng=$bad  (NG は gen/ID を退避して題材を変え、1回だけ再生成)"
exit $bad
