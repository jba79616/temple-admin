#!/usr/bin/env bash
# temple-admin 跑測試的唯一入口。說明（為什麼、規則、怎麼用）見 docs/testing.md。
#
#   bin/run-tests.sh related [--base REF]   只跑改到的部分（日常用）
#   bin/run-tests.sh full                   全套（只在推送前）：先排隊拿全機測試鎖
#
# 選項：
#   --base REF        related 比較的基準，預設 origin/john/mock（沒有就 john/mock、origin/HEAD）
#   --only backend|frontend   只跑後端或前端
#   --heavy           也跑重測試 ScanServerAccuracyTest（要 SCAN_E2E_URL 指到臨時環境；拿鎖）
#   --e2e             也跑 Playwright（要 E2E_BASE_URL 指到臨時環境；拿鎖）。related 只跑改到的 spec，full 跑全部
#   --dry-run         只印會跑什麼，不跑、不拿鎖、不 build
#
# 資源：所有行程 nice -n 10；Maven 在 Docker 跑（--cpus 1、--memory 2g，容器裡再 nice）；
#       vitest --maxWorkers=4；Playwright --workers=1。
# 最後一行印結果；有失敗 exit 非 0。
set -euo pipefail
TAG='[run-tests]'
# shellcheck source=lib/common.sh
. "$(dirname "$0")/lib/common.sh"

MODE=""; BASE=""; ONLY=""; HEAVY=0; E2E=0; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    related|full) MODE="$1" ;;
    --base) BASE="${2:?--base 要帶 REF}"; shift ;;
    --base=*) BASE="${1#--base=}" ;;
    --only) ONLY="${2:?--only 要帶 backend 或 frontend}"; shift ;;
    --only=*) ONLY="${1#--only=}" ;;
    --heavy) HEAVY=1 ;;
    --e2e) E2E=1 ;;
    --dry-run|-n) DRY=1 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) die "不認得的參數 $1（看 bin/run-tests.sh --help）" ;;
  esac
  shift
done
[ -n "$MODE" ] || die "要指定 related 或 full（看 bin/run-tests.sh --help）"
case "$ONLY" in ''|backend|frontend) ;; *) die "--only 只能是 backend 或 frontend" ;; esac

STARTED=$(date +%s)
RESULTS=""; FAILED=0
note() { RESULTS="${RESULTS}${RESULTS:+；}$*"; }
run() {   # run <說明> <指令...>：印出指令；dry-run 時不執行
  local what="$1"; shift
  if [ "$DRY" = 1 ]; then
    if [ "$1" = mvn_docker ]; then "$@"; else say "${what}：$*"; fi   # mvn_docker 自己印完整的 docker 指令
    return 0
  fi
  [ "$1" = mvn_docker ] || say "${what}：$*"
  if "$@"; then note "$what 通過"; else note "$what 失敗"; FAILED=1; fi
}

MVN_CONTAINER="temple-test-mvn-$$"
cleanup() {
  docker rm -f "$MVN_CONTAINER" >/dev/null 2>&1 || true
  lock_release
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# ---------------------------------------------------------------- 改到哪些檔

resolve_base() {
  local c
  if [ -n "$BASE" ]; then
    git -C "$ROOT" rev-parse --verify -q "$BASE^{commit}" >/dev/null || die "base $BASE 不存在"
    return
  fi
  for c in origin/john/mock john/mock origin/HEAD; do
    if git -C "$ROOT" rev-parse --verify -q "$c^{commit}" >/dev/null; then BASE=$c; return; fi
  done
  die "找不到 origin/john/mock、john/mock、origin/HEAD，請用 --base 指定"
}

CHANGED=""
if [ "$MODE" = related ]; then
  resolve_base
  CHANGED=$(cd "$ROOT" && {
    git diff --name-only "$BASE"...HEAD
    git diff --name-only HEAD
    git ls-files --others --exclude-standard
  } | sort -u | while read -r f; do [ -f "$ROOT/$f" ] && echo "$f"; done || true)
  say "對 $BASE 改到 $(printf '%s' "$CHANGED" | grep -c . || true) 個檔（含未 commit、未追蹤）"
fi

changed_matching() { printf '%s\n' "$CHANGED" | grep -E "$1" || true; }

# ---------------------------------------------------------------- 後端（Maven in Docker）

HEAVY_BACKEND_TESTS="ScanServerAccuracyTest"   # 重測試：related 不會選到，只有 --heavy 才跑（要拿鎖）
MIGRATION_SMOKE_TEST="AuthTest"                 # 改到 Flyway migration 時跑這個（會起 Spring＋Testcontainers postgres，驗 migrate）

is_heavy_test() { case " $HEAVY_BACKEND_TESTS " in *" $1 "*) return 0;; esac; return 1; }

TEST_SRC="$ROOT/backend/src/test/java"
all_test_classes() {
  find "$TEST_SRC" -name '*.java' 2>/dev/null | sed 's|.*/||;s|\.java$||' |
    grep -E '^(Test[A-Z][A-Za-z0-9_]*|[A-Za-z0-9_]+(Test|Tests|IT))$' | grep -v '^TestTempleAdminApplication$' | sort -u
}

# 依改到的檔選後端測試類別，結果放 BACKEND_TESTS（逗號分隔）、BACKEND_WHY
BACKEND_TESTS=""; BACKEND_WHY=""; BACKEND_COMPILE_ONLY=0; BACKEND_NOTE=""
add_test() {   # add_test <類別> <原因>
  case ",$BACKEND_TESTS," in *",$1,"*) return;; esac
  if is_heavy_test "$1" && [ "$HEAVY" = 0 ]; then
    BACKEND_WHY="${BACKEND_WHY}${BACKEND_WHY:+；}$1 是重測試，略過（要跑加 --heavy）"; return
  fi
  BACKEND_TESTS="${BACKEND_TESTS}${BACKEND_TESTS:+,}$1"
  BACKEND_WHY="${BACKEND_WHY}${BACKEND_WHY:+；}$1（$2）"
}

select_backend_tests() {
  local f cls t tests mains="" res base
  tests=$(all_test_classes)
  for f in $(changed_matching '^backend/'); do
    case "$f" in
      backend/src/test/java/*.java)
        cls=$(basename "$f" .java)
        if printf '%s\n' "$tests" | grep -qx "$cls"; then add_test "$cls" "改到的測試"
        else mains="$mains $cls"; fi ;;   # 測試輔助類別（Synth、TestcontainersConfiguration…）：找用到它的測試
      backend/src/main/java/*.java)
        mains="$mains $(basename "$f" .java)" ;;
      backend/src/main/resources/db/migration/*)
        add_test "$MIGRATION_SMOKE_TEST" "改到 migration $(basename "$f")" ;;
      backend/src/main/resources/*|backend/src/test/resources/*)
        # 資源檔（樣板、字型、json…）：找提到檔名的 Java 類別，當成改到那個類別
        base=$(basename "$f"); base=${base%.*}
        res=$(grep -rlw --include='*.java' -e "$base" "$ROOT/backend/src" 2>/dev/null | sed 's|.*/||;s|\.java$||' | sort -u || true)
        if [ -n "$res" ]; then
          for cls in $res; do
            if printf '%s\n' "$tests" | grep -qx "$cls"; then add_test "$cls" "用到 $(basename "$f")"
            else mains="$mains $cls"; fi
          done
        else BACKEND_COMPILE_ONLY=1; fi ;;
      backend/pom.xml|backend/.mvn/*|backend/mvnw)
        BACKEND_NOTE="改到 ${f}：相依或建置設定變了，推送前一定要跑 full"; BACKEND_COMPILE_ONLY=1 ;;
    esac
  done
  for cls in $mains; do
    for t in "${cls}Test" "${cls}Tests" "${cls}IT" "Test${cls}"; do
      printf '%s\n' "$tests" | grep -qx "$t" && add_test "$t" "$cls 的同名測試"
    done
    for t in $(grep -rlw --include='*.java' -e "$cls" "$TEST_SRC" 2>/dev/null | sed 's|.*/||;s|\.java$||' | sort -u); do
      printf '%s\n' "$tests" | grep -qx "$t" && add_test "$t" "用到 $cls"
    done
    BACKEND_COMPILE_ONLY=1   # 沒有測試提到也至少要編譯過
  done
}

# 有別的 Maven／JDK 測試容器在跑就等（兩個各 1 CPU 就把 VM 的 2 顆吃滿了）
wait_other_mvn() {
  local t0 last now others
  t0=$(date +%s); last=$(( t0 - 30 ))
  while :; do
    # 自己的 temple-test-mvn-*，或別人手動用 JDK／Maven 映像起的測試容器
    others=$(docker ps --format '{{.Names}}|{{.Image}}' | grep -v "^$MVN_CONTAINER|" |
      grep -E '^temple-test-mvn-|\|(temple-test-jdk|eclipse-temurin|maven):' | cut -d'|' -f1 || true)
    [ -z "$others" ] && return 0
    now=$(date +%s)
    if [ $(( now - last )) -ge 30 ]; then
      say "等別的 Maven 測試容器跑完：$(echo $others)；已等 $(( now - t0 ))s"; last=$now
    fi
    sleep 5
  done
}

mvn_docker() {   # mvn_docker <maven 參數...>
  local img; img=$(test_image_tag)
  local cmd=(docker run --rm --name "$MVN_CONTAINER" --label tw.temple.test-env=mvn
    --cpus "$TEMPLE_TEST_CPUS" --memory "$TEMPLE_TEST_MVN_MEMORY"
    -v /var/run/docker.sock:/var/run/docker.sock
    -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal --add-host host.docker.internal:host-gateway
    -e MAVEN_OPTS="-XX:MaxRAMPercentage=25 -XX:TieredStopAtLevel=1"
    -v "$ROOT/backend:/src" -v "$HOME/.m2:/root/.m2" -w /src)
  if [ "$HEAVY" = 1 ]; then
    local v; for v in SCAN_E2E_URL SCAN_E2E_FORM SCAN_E2E_OUT SCAN_E2E_SEED SCAN_E2E_HARSH; do
      [ -n "${!v:-}" ] && cmd+=(-e "$v=${!v}")
    done
  fi
  cmd+=("$img" nice -n 10 ./mvnw -B -ntp "$@")
  if [ "$DRY" = 1 ]; then say "Maven：$NICE ${cmd[*]}"; return 0; fi
  ensure_test_image
  wait_other_mvn
  say "Maven：$NICE ${cmd[*]}"
  local log="${TMPDIR:-/tmp}/temple-run-tests-$$.log" rc
  # 畫面只轉印重點，完整 log 留在暫存檔
  set +e
  $NICE "${cmd[@]}" 2>&1 | tee "$log" | grep -E --line-buffered 'Tests run:|BUILD|ERROR|FAIL'
  rc=${PIPESTATUS[0]}
  set -e
  say "Maven 完整 log：$log"
  return $rc
}

run_backend() {
  if [ "$MODE" = full ]; then
    local skip_heavy="" t
    if [ "$HEAVY" = 0 ]; then
      for t in $HEAVY_BACKEND_TESTS; do skip_heavy="${skip_heavy}${skip_heavy:+,}!$t"; done
      skip_heavy="-Dtest=$skip_heavy"
    fi
    run "後端全套" mvn_docker test ${skip_heavy:+"$skip_heavy" -Dsurefire.failIfNoSpecifiedTests=false}
    return
  fi
  select_backend_tests
  [ -n "$BACKEND_NOTE" ] && say "$BACKEND_NOTE"
  [ -n "$BACKEND_WHY" ] && say "後端相關測試：$BACKEND_WHY"
  if [ -n "$BACKEND_TESTS" ]; then
    run "後端相關測試" mvn_docker test "-Dtest=$BACKEND_TESTS" -Dsurefire.failIfNoSpecifiedTests=false
  elif [ "$BACKEND_COMPILE_ONLY" = 1 ]; then
    say "改到後端但找不到對應的測試類別，只跑 test-compile 確認能編譯"
    run "後端編譯" mvn_docker test-compile
  else
    say "後端沒有改到，略過"
  fi
}

# ---------------------------------------------------------------- 前端（vitest、tsc、Playwright）

FE="$ROOT/frontend"
need_node_modules() {
  [ -x "$FE/node_modules/.bin/vitest" ] || die "frontend/node_modules 不存在：先 cd frontend && npm ci（或從別的 worktree 用 cp -c -R 複製）"
}

run_frontend() {
  local files=() f
  if [ "$MODE" = full ]; then
    [ "$DRY" = 1 ] || need_node_modules
    run "前端 vitest 全套" bash -c "cd '$FE' && $NICE node_modules/.bin/vitest run --maxWorkers=$TEMPLE_TEST_VITEST_WORKERS --minWorkers=1"
    run "前端型別檢查" bash -c "cd '$FE' && $NICE node_modules/.bin/tsc --noEmit"
    return
  fi
  for f in $(changed_matching '^frontend/' | grep -vE '^frontend/(e2e/|node_modules/|public/)' | grep -E '\.(ts|tsx|js|jsx|mts|cts|json|css)$' || true); do
    files+=("${f#frontend/}")
  done
  if [ ${#files[@]} -eq 0 ]; then say "前端沒有改到，略過 vitest"; return; fi
  case " ${files[*]} " in *" package.json "*|*" package-lock.json "*|*" vite.config.ts "*)
    say "改到前端相依或 vite 設定：推送前一定要跑 full" ;; esac
  [ "$DRY" = 1 ] || need_node_modules
  # vitest related：只跑 import 圖裡碰得到這些檔的測試檔
  run "前端相關 vitest" bash -c "cd '$FE' && $NICE node_modules/.bin/vitest related --run --passWithNoTests --maxWorkers=$TEMPLE_TEST_VITEST_WORKERS --minWorkers=1 $(printf '%q ' "${files[@]}")"
  run "前端型別檢查" bash -c "cd '$FE' && $NICE node_modules/.bin/tsc --noEmit"
}

run_e2e() {
  local specs=() f
  [ -n "${E2E_BASE_URL:-}" ] || die "--e2e 要用 E2E_BASE_URL 指到臨時環境（bin/test-env.sh up 起的），不能對正式環境跑"
  case "$E2E_BASE_URL" in *":$PROD_PORT"*) die "E2E_BASE_URL 指到正式網站 port ${PROD_PORT}，拒絕" ;; esac
  if [ "$MODE" = related ]; then
    for f in $(changed_matching '^frontend/e2e/.*\.spec\.ts$'); do specs+=("${f#frontend/}"); done
    if [ ${#specs[@]} -eq 0 ]; then say "沒有改到 e2e spec，略過 Playwright（要全部跑用 full --e2e）"; return; fi
  fi
  run "Playwright" bash -c "cd '$FE' && $NICE node_modules/.bin/playwright test --workers=$TEMPLE_TEST_PW_WORKERS ${specs[*]:-}"
}

# ---------------------------------------------------------------- 主流程

[ "$DRY" = 1 ] || docker_ok
if [ "$DRY" = 0 ] && { [ "$MODE" = full ] || [ "$HEAVY" = 1 ] || [ "$E2E" = 1 ]; }; then
  what="temple-admin $(basename "$ROOT") $MODE"; [ "$HEAVY" = 1 ] && what="$what --heavy"; [ "$E2E" = 1 ] && what="$what --e2e"
  lock_acquire "$what"
  STARTED=$(date +%s)
elif [ "$DRY" = 1 ] && { [ "$MODE" = full ] || [ "$HEAVY" = 1 ] || [ "$E2E" = 1 ]; }; then
  say "（實際執行時會先排隊拿全機測試鎖 ${TEMPLE_TEST_LOCK}）"
fi
if [ "$DRY" = 0 ]; then
  others=$(list_temp_containers)
  [ -n "$others" ] && say "Docker VM 上還有這些臨時容器在跑（用完記得 bin/test-env.sh down）：" && printf '%s\n' "$others" | sed 's/^/    /'
fi

[ "$ONLY" = frontend ] || run_backend
[ "$ONLY" = backend ] || run_frontend
[ "$E2E" = 1 ] && run_e2e

if [ "$DRY" = 1 ]; then say "dry-run：以上指令都沒有執行"; exit 0; fi
lock_release
elapsed=$(( $(date +%s) - STARTED ))
if [ "$FAILED" = 0 ]; then say "通過（${MODE}：${RESULTS:-沒有要跑的}；耗時 ${elapsed}s）"; exit 0
else say "失敗（${MODE}：${RESULTS}；耗時 ${elapsed}s）"; exit 1; fi
