# temple-admin：給 AI worker 的規則

這台 Mac 的 Docker VM（Kiri）只有 2 顆 CPU、8GB，正式網站 `temple-backend`（127.0.0.1:47180）也跑在上面。
2026-12-19 主人反映 Mac 很燙：多個 worker 同時跑整套測試、臨時環境沒限 CPU、一晚重 build 映像好幾次。以下一定要照做，細節見 `docs/testing.md`。

## 測試

- **只跑相關測試**：`bin/run-tests.sh related`（依 git diff 選後端測試類別、vitest related）。先 `--dry-run` 看會跑什麼。
- **全套只在推送前跑一次**：`bin/run-tests.sh full`（排隊拿全機鎖 `~/.cache/temple-admin-test.lock`）。
- **重測試不每次跑**：`ScanServerAccuracyTest`（`--heavy`）、Playwright（`--e2e`）只在改到相關功能或上線前跑，會拿鎖排隊。
- 不要直接 `./mvnw test`、`npm test`、`vitest run`（沒帶檔名）、`docker run … mvnw test`；本機的 block-full-tests hook 會擋，
  被擋就改用 `bin/run-tests.sh`，不要換寫法或加環境變數硬過。

## 容器

- 開容器前先 `bin/test-env.sh ps`（或 `docker ps`）；VM 上已經有別人的臨時環境就等它停。
- 臨時後端／postgres 用 `bin/test-env.sh up <名字>`（已限 `cpus: 1` 與記憶體）；自己寫 `docker run`／compose 也一定要 `--cpus 1` 和記憶體上限。
- **用完即停**：`bin/test-env.sh down <名字>`。`down-all` 會關掉所有人的臨時環境，只在主人要求或確認沒人在用時跑。
- 不准動 `temple-backend`、`temple-postgres`、`temple-legacy-mariadb`，不准寫正式 DB（55432），測試不准指到 47180。

## 映像

- **改程式不 build 映像**：`bin/test-env.sh app` 打包 worktree 的程式，`up <名字> --app` 掛載進去；改了再 `app && restart <名字>`。
- **只有 Dockerfile／相依（pom.xml、package-lock.json）變了才 build**：`bin/build-image.sh`（已存在就不 build）。
- 不要為了備份一直 `docker tag` 新的 1GB 映像；`docker compose up -d --build` 只在主人要上線時跑。

## 其他

- 不要 commit `.env`、`.openidea/`、`docker-compose.override.yml`、`~/workspace/side/temple-admin-local` 裡的東西。
