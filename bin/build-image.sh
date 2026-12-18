#!/usr/bin/env bash
# 只在「相依」變了才 build temple-admin 映像（給臨時環境當執行環境用）。說明見 docs/testing.md。
#
#   bin/build-image.sh               相依雜湊對應的映像 temple-admin:deps-<雜湊> 已存在就什麼都不做；不存在才 build 一次
#   bin/build-image.sh --print-hash  只印相依雜湊
#   bin/build-image.sh --dry-run     只印會不會 build
#
# 相依＝Dockerfile、.dockerignore、backend/pom.xml、Maven wrapper、frontend/package.json、package-lock.json。
# 只改程式（.java、.tsx…）不算：臨時環境用 bin/test-env.sh app＋up --app 把這個 worktree 打包好的程式掛進去，
# 不用 build 映像。正式網站上線（docker compose up -d --build）不歸這支管。
set -euo pipefail
TAG='[build-image]'
# shellcheck source=lib/common.sh
. "$(dirname "$0")/lib/common.sh"

inputs_hash() {
  ( cd "$ROOT"
    for f in Dockerfile .dockerignore backend/pom.xml backend/.mvn/wrapper/maven-wrapper.properties \
             frontend/package.json frontend/package-lock.json; do
      [ -f "$f" ] && shasum -a 256 "$f"
    done ) | shasum -a 256 | cut -c1-12
}

case "${1:-}" in
  --print-hash) inputs_hash; exit 0 ;;
  ''|--dry-run) ;;
  *) sed -n '2,11p' "$0"; exit 2 ;;
esac

H=$(inputs_hash)
IMG="temple-admin:deps-$H"
if docker image inspect "$IMG" >/dev/null 2>&1; then
  say "$IMG 已存在（相依沒變），不 build。臨時環境：bin/test-env.sh up <名字> --image $IMG --app"
  exit 0
fi
if [ "${1:-}" = --dry-run ]; then
  say "（dry-run）會 build ${IMG}：$NICE docker buildx build --load --label tw.temple.build-inputs=$H -t $IMG $ROOT"
  exit 0
fi
# BuildKit 的 builder 容器沒辦法逐次限 CPU；所以只在相依變了才 build，而且同一時間只 build 一個（拿全機測試鎖）
lock_acquire "temple-admin build-image $H"
trap lock_release EXIT
# 拿到鎖後再看一次：可能剛剛別人 build 好了
if docker image inspect "$IMG" >/dev/null 2>&1; then say "$IMG 別人剛 build 好了，不 build"; exit 0; fi
say "相依變了（或第一次），build ${IMG}（Dockerfile 的快取掛載與分層會沿用，只重跑變了的那幾層）"
$NICE docker buildx build --load --label "tw.temple.build-inputs=$H" -t "$IMG" "$ROOT"
say "好了：${IMG}。臨時環境：bin/test-env.sh up <名字> --image $IMG --app"
