#!/usr/bin/env bash
# 全量流水线：逐片 下载（核对 sha256）→ 解压加工 → 上传 R2 → 删本地。
# 下一片的下载与当前片的加工并行；上一片的上传与当前片的加工并行。
# 用法：bash scripts/final-edition/run_all.sh <工作目录> [起始片号] [结束片号]
# 断点续跑：已完成的片记在 <工作目录>/done.txt，重跑会跳过。
set -euo pipefail

WORK=${1:?工作目录}
FROM=${2:-0}
TO=${3:-59}
REPO=$(cd "$(dirname "$0")/../.." && pwd)
BASE=https://github.com/Renhuai123/ziwei-doushu/releases/download/final-edition
MANIFEST=$WORK/MANIFEST.json
mkdir -p "$WORK/dl" "$WORK/out" "$WORK/sum" "$WORK/logs"
touch "$WORK/done.txt"
[ -f "$MANIFEST" ] || curl -fsSL "$BASE/MANIFEST.json" -o "$MANIFEST"

log() { echo "[$(date '+%m-%d %H:%M:%S')] $*"; }
field() { python3 -I -c "import json,sys;s=json.load(open(sys.argv[1]))['shards'][int(sys.argv[2])];print(s[sys.argv[3]])" "$MANIFEST" "$1" "$2"; }

fetch() { # 下载并核对第 $1 片，成功后文件就位
  local i=$1 f sha got
  f=$(field "$i" file); sha=$(field "$i" sha256)
  for attempt in 1 2 3 4 5; do
    curl -fL --retry 5 --retry-delay 5 -C - -s -o "$WORK/dl/$f.part" "$BASE/$f" || true
    got=$(shasum -a 256 "$WORK/dl/$f.part" 2>/dev/null | cut -d' ' -f1 || true)
    if [ "$got" = "$sha" ]; then mv "$WORK/dl/$f.part" "$WORK/dl/$f"; return 0; fi
    log "第 $i 片校验不符（第 $attempt 次），重新下载"; rm -f "$WORK/dl/$f.part"
  done
  return 1
}

pending=()
for i in $(seq "$FROM" "$TO"); do grep -qx "$i" "$WORK/done.txt" || pending+=("$i"); done
log "待处理 ${#pending[@]} 片：${pending[*]:-无}"
[ ${#pending[@]} -gt 0 ] || exit 0

up_pid=""; up_idx=""
wait_upload() {
  if [ -n "$up_pid" ]; then
    if wait "$up_pid"; then
      echo "$up_idx" >> "$WORK/done.txt"; rm -rf "$WORK/out/$(printf %02d "$up_idx")"
      log "第 $up_idx 片上传完成（已完成 $(wc -l < "$WORK/done.txt" | tr -d ' ')/60）"
    else
      log "第 $up_idx 片上传有失败，保留本地文件，稍后重跑会补传"
    fi
    up_pid=""; up_idx=""
  fi
}

dl_pid=""
log "下载第 ${pending[0]} 片"; fetch "${pending[0]}" & dl_pid=$!
for n in "${!pending[@]}"; do
  i=${pending[$n]}; f=$(field "$i" file); nn=$(printf '%02d' "$i")
  wait "$dl_pid" || { log "第 $i 片下载失败，停止"; wait_upload; exit 1; }
  next=${pending[$((n+1))]:-}
  if [ -n "$next" ]; then log "预下载第 $next 片"; fetch "$next" & dl_pid=$!; fi

  log "加工第 $i 片 $f"
  mkdir -p "$WORK/out/$nn"
  zstd -dc --long=27 "$WORK/dl/$f" | python3 -I "$REPO/scripts/final-edition/process_shard.py" "$WORK/out/$nn" "$WORK/sum/$nn.jsonl" > "$WORK/logs/proc-$nn.log" 2>&1
  rm -f "$WORK/dl/$f"
  log "第 $i 片加工完成：$(ls "$WORK/out/$nn" | grep -c '\.json\.zst$') 个对象"

  wait_upload
  (cd "$REPO" && npx tsx scripts/final-edition/upload.mts "$WORK/out/$nn" > "$WORK/logs/up-$nn.log" 2>&1) & up_pid=$!; up_idx=$i
done
wait_upload
log "全部结束"
