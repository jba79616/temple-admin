#!/usr/bin/env bash
# 臨時測試環境（docker compose 起的臨時後端＋postgres），每個容器 cpus 1＋記憶體上限。說明見 docs/testing.md。
#
#   bin/test-env.sh up <名字> [--port 47190] [--pg-port 55490] [--image TAG] [--app] [--dump 檔] [--memory 2g]
#       起 temple-test-<名字>：空的 DB（Flyway 建表，admin/admin123），或 --dump 還原一份 pg_dump（admin 密碼改成 admin123）。
#       --app：掛載這個 worktree 打包好的程式（先跑 bin/test-env.sh app），不用 build 映像。
#   bin/test-env.sh app                 打包這個 worktree 的程式到 backend/target/test-env-app（程式沒變就略過）
#   bin/test-env.sh restart <名字>      重啟後端（app 重新打包後用）
#   bin/test-env.sh down <名字>         停掉並刪除這個臨時環境（容器、資料、網路）
#   bin/test-env.sh down-all            停掉並刪除「所有」臨時環境容器：temple-test-*、別的 temple-* 臨時專案、
#                                       Maven 測試容器、殘留的 Testcontainers；不動 temple-backend、temple-postgres、temple-legacy-mariadb
#   bin/test-env.sh ps                  列出臨時環境容器
#   每個指令都可加 --dry-run 只印會做什麼。
set -euo pipefail
TAG='[test-env]'
# shellcheck source=lib/common.sh
. "$(dirname "$0")/lib/common.sh"

COMPOSE_DIR="$ROOT/tools/test-env"
DATA_ROOT="$HOME/.cache/temple-admin-test-env"
APP_DIR="$ROOT/backend/target/test-env-app"

CMD="${1:-}"; [ $# -gt 0 ] && shift
NAME=""; PORT=47190; PG_PORT=55490; IMAGE="temple-admin:latest"; USE_APP=0; DUMP=""; MEMORY=2g; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift ;;
    --pg-port) PG_PORT="$2"; shift ;;
    --image) IMAGE="$2"; shift ;;
    --app) USE_APP=1 ;;
    --dump) DUMP="$2"; shift ;;
    --memory) MEMORY="$2"; shift ;;
    --dry-run|-n) DRY=1 ;;
    -*) die "不認得的參數 $1" ;;
    *) [ -z "$NAME" ] && NAME="$1" || die "多了一個參數 $1" ;;
  esac
  shift
done

do_or_say() { if [ "$DRY" = 1 ]; then say "（dry-run）$*" >&2; else "$@"; fi; }

need_name() {
  [ -n "$NAME" ] || die "要給臨時環境一個名字，例如 bin/test-env.sh $CMD reprint"
  printf '%s' "$NAME" | grep -Eq '^[a-z0-9][a-z0-9-]*$' || die "名字只能用小寫英數與 -"
  PROJECT="temple-test-$NAME"
  is_protected_project "$PROJECT" && die "不能用這個名字"
  true
}

port_busy() { nc -z 127.0.0.1 "$1" >/dev/null 2>&1; }

compose() {
  local files=(-f "$COMPOSE_DIR/docker-compose.yml")
  [ "$USE_APP" = 1 ] && files+=(-f "$COMPOSE_DIR/app-mount.yml")
  TEST_ENV_NAME="$NAME" TEST_PORT="$PORT" TEST_PG_PORT="$PG_PORT" TEST_IMAGE="$IMAGE" TEST_MEMORY="$MEMORY" \
    TEST_DATA_DIR="$DATA_ROOT/$NAME" TEST_DUMP_DIR="$DATA_ROOT/$NAME/dump" TEST_APP_DIR="$APP_DIR" \
    docker compose -p "$PROJECT" "${files[@]}" "$@"
}

# ---------------------------------------------------------------- 打包程式（不 build 映像）

app_source_hash() {
  ( cd "$ROOT"
    git rev-parse HEAD:backend HEAD:frontend
    git diff HEAD -- backend frontend
    git ls-files -o --exclude-standard -- backend frontend | while read -r f; do [ -f "$f" ] && shasum "$f"; done
  ) | shasum | cut -c1-16
}

cmd_app() {
  local h; h=$(app_source_hash)
  if [ -f "$APP_DIR/.source-hash" ] && [ "$(cat "$APP_DIR/.source-hash")" = "$h" ]; then
    say "程式從上次打包後沒有改（${h}），不重打包：$APP_DIR"; return 0
  fi
  [ -x "$ROOT/frontend/node_modules/.bin/vite" ] || die "frontend/node_modules 不存在：先 cd frontend && npm ci"
  local img; img=$(test_image_tag)
  say "前端 build（nice）→ backend/src/main/resources/static"
  do_or_say bash -c "cd '$ROOT/frontend' && $NICE npm run build"
  say "後端打包（Docker，--cpus ${TEMPLE_TEST_CPUS}、--memory ${TEMPLE_TEST_MVN_MEMORY}，不跑測試）→ $APP_DIR"
  if [ "$DRY" = 0 ]; then ensure_test_image; fi
  do_or_say $NICE docker run --rm --name "temple-test-mvn-app-$$" --label tw.temple.test-env=mvn \
    --cpus "$TEMPLE_TEST_CPUS" --memory "$TEMPLE_TEST_MVN_MEMORY" -e MAVEN_OPTS=-XX:TieredStopAtLevel=1 \
    -v "$ROOT/backend:/src" -v "$HOME/.m2:/root/.m2" -w /src "$img" \
    sh -c 'nice -n 10 ./mvnw -B -ntp -q -Dmaven.test.skip=true package \
      && rm -rf target/test-env-app \
      && java -Djarmode=tools -jar target/temple-admin-*.jar extract --launcher --destination target/test-env-app'
  [ "$DRY" = 1 ] || echo "$h" > "$APP_DIR/.source-hash"
  say "打包好了：${APP_DIR}（bin/test-env.sh up <名字> --app 掛載；已經起著的用 restart <名字>）"
}

# ---------------------------------------------------------------- 起、停

warn_image_inputs() {
  # 映像的「相依」（Dockerfile、pom、package-lock）跟這個 worktree 不同時，--app 掛上去的程式可能跟映像裡的 Chromium 版本不合
  local want have
  want=$("$ROOT/bin/build-image.sh" --print-hash)
  have=$(docker image inspect "$IMAGE" --format '{{index .Config.Labels "tw.temple.build-inputs"}}' 2>/dev/null || true)
  if [ -z "$have" ] || [ "$have" = "<no value>" ]; then
    say "注意：映像 $IMAGE 沒有記錄相依雜湊；若這個分支改了 Dockerfile、pom.xml 或 package-lock.json，先 bin/build-image.sh 再用 --image 指定"
  elif [ "$have" != "$want" ]; then
    say "注意：映像 $IMAGE 的相依（${have}）跟這個 worktree（${want}）不同：Dockerfile／pom／package-lock 改了，先 bin/build-image.sh"
  fi
}

cmd_up() {
  need_name
  [ "$PORT" = "$PROD_PORT" ] && die "port $PROD_PORT 是正式網站"
  [ "$PG_PORT" = 55432 ] && die "port 55432 是正式資料庫"
  if [ "$DRY" = 0 ]; then
    docker_ok
    local others; others=$(list_temp_containers | grep -vF "$(printf '\t%s\t' "$PROJECT")" || true)
    [ -n "$others" ] && { say "Docker VM 上已經有別的臨時環境在跑（VM 只有 2 顆 CPU，能等就等它停）："; printf '%s\n' "$others" | sed 's/^/    /'; }
    docker ps -q --filter "label=com.docker.compose.project=$PROJECT" | grep -q . && die "$PROJECT 已經在跑；要重來先 bin/test-env.sh down $NAME"
    port_busy "$PORT" && die "port $PORT 已被占用，用 --port 換一個"
    port_busy "$PG_PORT" && die "port $PG_PORT 已被占用，用 --pg-port 換一個"
    docker image inspect "$IMAGE" >/dev/null 2>&1 || die "映像 $IMAGE 不存在（bin/build-image.sh 會依相依雜湊 build 一次）"
    [ "$USE_APP" = 0 ] || [ -d "$APP_DIR/BOOT-INF" ] ||
      die "還沒打包：先 bin/test-env.sh app"
  fi
  [ "$USE_APP" = 1 ] && [ "$DRY" = 0 ] && warn_image_inputs
  do_or_say mkdir -p "$DATA_ROOT/$NAME/audio" "$DATA_ROOT/$NAME/scans" "$DATA_ROOT/$NAME/dump"
  if [ -n "$DUMP" ]; then
    [ -f "$DUMP" ] || die "dump $DUMP 不存在"
    do_or_say cp -c "$DUMP" "$DATA_ROOT/$NAME/dump/restore.dump"
    do_or_say compose up -d --wait postgres
    say "還原 dump（只寫進臨時 DB）"
    do_or_say compose exec -T postgres nice -n 10 pg_restore -U temple -d temple --no-owner --exit-on-error /dump/restore.dump
    local hash
    hash=$(htpasswd -bnBC 10 "" admin123 | tr -d ':\n' | sed 's/^\$2y/$2a/')
    do_or_say compose exec -T postgres psql -q -U temple -d temple -c "update users set password_hash='$hash' where username='admin'"
  fi
  do_or_say compose up -d --wait
  [ "$DRY" = 1 ] || say "起好了：http://127.0.0.1:${PORT}（admin / admin123），DB 127.0.0.1:${PG_PORT}；用完一定要 bin/test-env.sh down $NAME"
}

# remove_project <專案名>：刪掉這個專案的所有容器（含匿名 volume）與網路；具名 volume 一律不動
remove_containers() {   # remove_containers <id|name>...（再擋一次正式容器）
  local c n keep=()
  for c in "$@"; do
    n=$(docker inspect --format '{{.Name}}' "$c" 2>/dev/null | sed 's|^/||')
    if is_protected_container "$n"; then say "略過正式容器 $n"; continue; fi
    keep+=("$c")
  done
  [ ${#keep[@]} -eq 0 ] && return 0
  do_or_say docker rm -f -v "${keep[@]}" >/dev/null
}

remove_project() {
  local p="$1" ids nets
  is_protected_project "$p" && { say "略過正式專案 $p"; return 0; }
  ids=$(docker ps -aq --filter "label=com.docker.compose.project=$p")
  if [ -n "$ids" ]; then
    say "刪除 ${p}：$(docker ps -a --filter "label=com.docker.compose.project=$p" --format '{{.Names}}' | tr '\n' ' ')"
    # shellcheck disable=SC2086
    remove_containers $ids
  fi
  nets=$(docker network ls -q --filter "label=com.docker.compose.project=$p")
  # shellcheck disable=SC2086
  [ -n "$nets" ] && do_or_say docker network rm $nets >/dev/null 2>&1 || true
}

cmd_down() {
  need_name
  remove_project "$PROJECT"
  do_or_say rm -rf "${DATA_ROOT:?}/$NAME"
  [ "$DRY" = 1 ] || say "已刪除 $PROJECT"
}

cmd_down_all() {
  local projects="" loose="" name project testenv id
  while IFS='|' read -r id name project testenv; do
    is_protected_container "$name" && continue
    if [ -n "$project" ] && case "$project" in temple-*) true;; *) false;; esac; then
      is_protected_project "$project" && continue
      case " $projects " in *" $project "*) ;; *) projects="$projects $project" ;; esac
    elif [ -n "$testenv" ] || case "$name" in temple-test-*) true;; *) false;; esac; then
      loose="$loose $id"
    fi
  done < <(docker ps -a --format '{{.ID}}|{{.Names}}|{{.Label "com.docker.compose.project"}}|{{.Label "tw.temple.test-env"}}')
  if [ -z "$projects" ] && [ -z "$loose" ]; then say "沒有臨時環境容器"; return 0; fi
  for project in $projects; do remove_project "$project"; done
  if [ -n "$loose" ]; then
    say "刪除測試容器：$(for id in $loose; do docker inspect --format '{{.Name}}' "$id" | sed 's|^/||'; done | tr '\n' ' ')"
    # shellcheck disable=SC2086
    remove_containers $loose
  fi
  for project in $projects; do
    case "$project" in temple-test-*) do_or_say rm -rf "${DATA_ROOT:?}/${project#temple-test-}" ;; esac
  done
  [ "$DRY" = 1 ] || say "完成；正式的 $PROTECTED_CONTAINERS 沒有動"
}

cmd_ps() {
  local out; out=$(list_temp_containers)
  if [ -z "$out" ]; then say "沒有臨時環境容器在跑"; else printf 'NAME\tPROJECT\tSTATUS\n%s\n' "$out"; fi
}

case "$CMD" in
  up) cmd_up ;;
  app) cmd_app ;;
  restart) need_name; do_or_say docker restart "$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=backend")" ;;
  down) cmd_down ;;
  down-all) cmd_down_all ;;
  ps) cmd_ps ;;
  ''|-h|--help|help) sed -n '2,16p' "$0" ;;
  *) die "不認得的指令 ${CMD}（看 bin/test-env.sh --help）" ;;
esac
