# shellcheck shell=bash
# bin/run-tests.sh、bin/test-env.sh、bin/build-image.sh 共用：全機測試鎖、限資源的 Docker 參數、測試映像。
# 只用 macOS 內建 bash 3.2 有的語法。說明見 docs/testing.md。

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TAG="${TAG:-[temple]}"

# ---- 資源上限（可用環境變數改，但不要改大：Kiri 的 Docker VM 只有 2 顆 CPU、8GB，正式後端就占 4GB 上限）
TEMPLE_TEST_CPUS="${TEMPLE_TEST_CPUS:-1}"           # 每個測試／臨時容器最多 1 顆 CPU
TEMPLE_TEST_MVN_MEMORY="${TEMPLE_TEST_MVN_MEMORY:-2g}"
TEMPLE_TEST_VITEST_WORKERS="${TEMPLE_TEST_VITEST_WORKERS:-4}"
TEMPLE_TEST_PW_WORKERS="${TEMPLE_TEST_PW_WORKERS:-1}"
NICE="nice -n 10"

# 正式環境：任何工具都不能動這三個容器、也不能把測試指到這個 port
PROTECTED_CONTAINERS="temple-backend temple-postgres temple-legacy-mariadb"
PROTECTED_PROJECTS="temple-admin temple-legacy"
PROD_PORT=47180

say() { printf '%s %s\n' "$TAG" "$*"; }
die() { printf '%s %s\n' "$TAG" "$*" >&2; exit 2; }

is_protected_container() {
  local n
  for n in $PROTECTED_CONTAINERS; do [ "$1" = "$n" ] && return 0; done
  return 1
}

is_protected_project() {
  local n
  for n in $PROTECTED_PROJECTS; do [ "$1" = "$n" ] && return 0; done
  return 1
}

# ---------------------------------------------------------------- 全機測試鎖
# temple-admin 自己的鎖（不跟別的專案共用）：~/.cache/temple-admin-test.lock 是一個目錄，
# mkdir 成功＝拿到（原子操作）；裡面的 owner.json 記 {"pid", "start"（ps -o lstart=）, "what", "since"}。
# 別的腳本照這個格式拿、放，就排在同一個隊裡（reprint 的 withlock.sh 也是這個格式）。
# 持有者行程已不在（pid 不存在或啟動時間對不上，避免 pid 被重用）就當殘留清掉。
# 拿到的行程結束（正常、失敗、Ctrl-C、kill）時由 trap 釋放；kill -9 留下的殘留下一個人會清掉。
TEMPLE_TEST_LOCK="${TEMPLE_TEST_LOCK:-$HOME/.cache/temple-admin-test.lock}"
LOCK_HELD=0

proc_started() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//;s/ *$//'; }

lock_owner_field() {
  python3 -c 'import json,sys
try: print(json.load(open(sys.argv[1])).get(sys.argv[2]) or "")
except Exception: pass' "$TEMPLE_TEST_LOCK/owner.json" "$1" 2>/dev/null
}

lock_describe() {
  if [ -s "$TEMPLE_TEST_LOCK/owner.json" ]; then
    printf 'pid %s：%s（%s 開始）' "$(lock_owner_field pid)" "$(lock_owner_field what)" "$(lock_owner_field since)"
  else
    printf '（持有者資訊寫入中）'
  fi
}

# 回傳 0＝殘留已清掉，可以馬上再試
lock_clear_stale() {
  local pid started age
  if [ ! -s "$TEMPLE_TEST_LOCK/owner.json" ]; then
    [ -d "$TEMPLE_TEST_LOCK" ] || return 0
    age=$(( $(date +%s) - $(stat -f %m "$TEMPLE_TEST_LOCK" 2>/dev/null || date +%s) ))
    if [ "$age" -gt 10 ]; then
      say "鎖沒有持有者資訊超過 10 秒，當殘留清掉"
      rm -rf "$TEMPLE_TEST_LOCK"; return 0
    fi
    return 1
  fi
  pid=$(lock_owner_field pid); started=$(lock_owner_field start)
  [ -n "$pid" ] || return 1   # 讀不懂就不清，寧可多等
  if [ "$(proc_started "$pid")" != "$started" ]; then
    say "鎖的持有者 $(lock_describe) 已經不在，清掉"
    rm -rf "$TEMPLE_TEST_LOCK"; return 0
  fi
  return 1
}

lock_release() {
  if [ "$LOCK_HELD" = 1 ] && [ "$(lock_owner_field pid)" = "$$" ]; then
    rm -rf "$TEMPLE_TEST_LOCK"
  fi
  LOCK_HELD=0
}

# lock_acquire <在跑什麼>：排隊直到拿到鎖；每 30 秒報一次在等誰
lock_acquire() {
  local what="$1" t0 last now
  mkdir -p "$(dirname "$TEMPLE_TEST_LOCK")"
  t0=$(date +%s); last=$(( t0 - 30 ))
  while :; do
    if mkdir "$TEMPLE_TEST_LOCK" 2>/dev/null; then
      python3 -c 'import json,sys; print(json.dumps({"pid": int(sys.argv[1]), "start": sys.argv[2], "what": sys.argv[3],
"since": sys.argv[4]}, ensure_ascii=False))' "$$" "$(proc_started $$)" "$what" "$(date +%H:%M:%S)" > "$TEMPLE_TEST_LOCK/owner.json"
      LOCK_HELD=1
      now=$(date +%s)
      [ "$now" -gt "$t0" ] && say "拿到全機測試鎖（等了 $(( now - t0 ))s）" || say "拿到全機測試鎖"
      return 0
    fi
    lock_clear_stale && continue
    now=$(date +%s)
    if [ $(( now - last )) -ge 30 ]; then
      say "等全機測試鎖 ${TEMPLE_TEST_LOCK}：$(lock_describe)；已等 $(( now - t0 ))s"
      last=$now
    fi
    sleep 2
  done
}

# ---------------------------------------------------------------- Docker

docker_ok() { docker info >/dev/null 2>&1 || die "Docker 沒開（Kiri）"; }

# 列出在跑的臨時環境／測試容器（不含正式的三個），給使用者知道 VM 上還有誰
list_temp_containers() {
  docker ps --format '{{.Names}}|{{.Label "com.docker.compose.project"}}|{{.Label "tw.temple.test-env"}}|{{.Status}}' |
    while IFS='|' read -r name project testenv status; do
      is_protected_container "$name" && continue
      if [ -n "$testenv" ] || case "$name" in temple-test-*) true;; *) false;; esac ||
         { case "$project" in temple-*) true;; *) false;; esac && ! is_protected_project "$project"; }; then
        printf '%s\t%s\t%s\n' "$name" "${project:--}" "$status"
      fi
    done
}

# 測試用 JDK 映像：eclipse-temurin:25-jdk＋ffmpeg（ChantAudioTest 要）。
# tag 帶 tools/test-image/Dockerfile 的雜湊：Dockerfile 沒改就永遠用同一個，不會重 build。
test_image_tag() {
  local h
  h=$(shasum -a 256 "$ROOT/tools/test-image/Dockerfile" | cut -c1-12)
  printf 'temple-test-jdk:%s' "$h"
}

ensure_test_image() {
  local img; img=$(test_image_tag)
  if docker image inspect "$img" >/dev/null 2>&1; then return 0; fi
  say "測試映像 $img 不存在（第一次或 tools/test-image/Dockerfile 改了），build 一次"
  $NICE docker buildx build --load -q -t "$img" "$ROOT/tools/test-image" >/dev/null || die "build $img 失敗"
}
