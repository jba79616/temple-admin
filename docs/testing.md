# 測試、臨時環境與映像：怎麼跑才不會把 Mac 燒起來

## 為什麼

2026-12-19 主人反映 Mac 很燙。查到的原因：

- 多個 worker 同時在 Docker 裡跑後端整套測試（`./mvnw test`），每次還另起臨時後端與 postgres，**容器都沒設 CPU 上限**。
  Kiri 的 Docker VM 只有 2 顆 CPU、8GB，正式網站 `temple-backend` 也在同一台 VM 上，常被吃滿。
- 一晚重 build `temple-admin` 映像好幾次（每次 1GB 多，還留下一堆 `before-*` tag）。

所以規則是：**只跑相關測試、全套只在推送前、重測試不每次跑、每個容器限 1 顆 CPU、容器用完即停、不重複 build。**
工具都在 `bin/`，下面每一條都有對應的指令。

## 規則（每個 worker 都要照做）

1. **日常改動只跑相關測試**：`bin/run-tests.sh related`。不要直接 `./mvnw test`、`npm test`、`vitest run`（沒帶檔名）。
2. **全套只在推送前跑一次**：`bin/run-tests.sh full`。它會先排隊拿全機測試鎖，同一時間全機只有一個人在跑重的東西。
3. **重測試不每次跑**：`ScanServerAccuracyTest`（產生整疊申報單、模擬掃描、整批辨識）、Playwright 端對端測試，
   只在改到相關功能、要上線前才跑，用 `--heavy`／`--e2e`，同樣要拿鎖。
4. **每個容器最多 1 顆 CPU、有記憶體上限**：用這裡的工具起的都已經限好了；自己另外寫 `docker run`／compose 也要加
   `--cpus 1 --memory …`（compose 是 `cpus: 1`、`mem_limit:`）。
5. **容器用完即停**：臨時環境用完 `bin/test-env.sh down <名字>`；開之前先 `bin/test-env.sh ps`（或 `docker ps`），
   VM 上已經有別人的臨時環境就等它停。
6. **不重複 build 映像**：改程式不用 build 映像（臨時環境掛載 worktree 打包好的程式，見下面）；
   只有 Dockerfile 或相依變了才 `bin/build-image.sh`。不要為了「留個備份」一直 `docker tag` 新的 1GB 映像。
7. **不碰正式環境**：工具不會動 `temple-backend`、`temple-postgres`、`temple-legacy-mariadb`，也拒絕把測試指到
   `127.0.0.1:47180`（正式網站）或 55432（正式資料庫）。

## 跑測試：`bin/run-tests.sh`

```bash
bin/run-tests.sh related              # 只跑改到的部分（對 origin/john/mock，含未 commit、未追蹤的檔）
bin/run-tests.sh related --base HEAD  # 只看還沒 commit 的改動
bin/run-tests.sh related --only frontend
bin/run-tests.sh full                 # 推送前：全套（拿鎖排隊）
bin/run-tests.sh related --dry-run    # 只印會跑什麼，不跑、不拿鎖、不 build
```

**related 怎麼選測試**

| 改到的檔 | 跑什麼 |
| --- | --- |
| `backend/src/test/java/**/XxxTest.java` | 那個測試類別 |
| `backend/src/main/java/**/Xxx.java`、測試輔助類別 | `XxxTest`／`XxxTests`／`XxxIT`／`TestXxx`，加上測試原始碼裡提到 `Xxx` 的測試類別；都沒有就只 `test-compile` |
| `backend/src/main/resources/db/migration/*` | `AuthTest`（起 Spring＋Testcontainers postgres，Flyway 會跑一遍） |
| 其他 `resources`（樣板、字型、json…） | 提到檔名的類別，再照上一列 |
| `backend/pom.xml`、Maven wrapper | 只 `test-compile`，並提醒推送前一定要 full |
| `frontend/**`（不含 `e2e/`） | `vitest related <改到的檔>`（只跑 import 圖碰得到的測試檔）＋ `tsc --noEmit` |
| `frontend/e2e/*.spec.ts` | 加 `--e2e` 才跑，只跑改到的 spec |

重測試 `ScanServerAccuracyTest` 就算被選到也會略過（印出來），要跑加 `--heavy`。

**限資源的做法**

- 所有行程 `nice -n 10`（Mac 上的 vitest、tsc、docker 指令，容器裡的 Maven 也再 nice 一次）。
- 後端在 Docker 跑：`docker run --cpus 1 --memory 2g`，映像 `temple-test-jdk:<雜湊>`（`tools/test-image/Dockerfile`：
  JDK 25＋ffmpeg）。原始碼與 `~/.m2` 用掛載，改程式不用重 build 這個映像；Dockerfile 沒改就永遠用同一個 tag。
- Testcontainers 起的 postgres 也限 1 顆 CPU、512MB（`TestcontainersConfiguration`）。
- 已經有別的 Maven／JDK 測試容器在跑時先等它跑完（兩個各 1 顆就把 VM 吃滿了）。
- vitest `--maxWorkers=4`；Playwright `--workers=1`。
- 上限可用環境變數調（`TEMPLE_TEST_CPUS`、`TEMPLE_TEST_MVN_MEMORY`、`TEMPLE_TEST_VITEST_WORKERS`、`TEMPLE_TEST_PW_WORKERS`），**不要調大**。

**重測試**

```bash
bin/test-env.sh up scan --app --memory 4g                                   # 先起臨時環境（見下面）
SCAN_E2E_URL=http://127.0.0.1:47190 bin/run-tests.sh related --heavy --only backend
E2E_BASE_URL=http://127.0.0.1:47190 bin/run-tests.sh related --e2e --only frontend   # 改到的 spec
E2E_BASE_URL=http://127.0.0.1:47190 bin/run-tests.sh full --e2e                      # 推送前全套＋全部 spec
bin/test-env.sh down scan
```

### 全機測試鎖

`~/.cache/temple-admin-test.lock`（temple-admin 自己的，不跟別的專案共用）。`full`、`--heavy`、`--e2e`、
`bin/build-image.sh` 真的要 build 時會先拿鎖，跑完（含失敗、Ctrl-C）釋放。

- 鎖是一個目錄：`mkdir` 成功就是拿到；裡面的 `owner.json` 記 `{"pid", "start"（ps -o lstart=）, "what", "since"}`。
- 拿不到就每 2 秒再試，每 30 秒印一次在等誰。持有者的 pid 不在了（或啟動時間對不上）就當殘留清掉；
  沒有 `owner.json` 超過 10 秒也當殘留；`owner.json` 讀不懂就不清，寧可多等。
- 看誰拿著：`cat ~/.cache/temple-admin-test.lock/owner.json`。別的腳本（例如手寫的 withlock.sh）要排同一個隊，
  照這個格式拿、放就好；用完一定要釋放。

### 跟 block-full-tests hook 的關係

本機 Claude Code 有一個 PreToolUse hook（`~/.claude/settings.json` 的 `block-full-tests`），會擋下直接跑整套測試的指令：
`npm test`、`vitest run` 沒帶檔名、`mvn`／`mvnw` 的 `test`／`verify`／`package`… 沒帶 `-Dtest=…` 或 `-DskipTests`，
以及包在 `docker run`、`bash -c` 裡的這些指令。只跑單一檔（`vitest <檔>`、`vitest related <檔>`、`mvn test -Dtest=Xxx`）
和呼叫 `run-tests.sh` 的指令放行。

這支腳本**不繞過** hook：它就是 hook 指定的入口，名字固定叫 `run-tests.sh`（hook 看指令名放行），不要改名，
也不要在指令前加 `RUN_TESTS_SH=1` 之類的變數硬過。被 hook 擋下時改用 `bin/run-tests.sh related`／`full`，不要換個寫法再試。

## 臨時環境：`bin/test-env.sh`

給 Playwright、掃描辨識、手動驗證用的一套臨時後端＋postgres（`tools/test-env/docker-compose.yml`，專案名 `temple-test-<名字>`）。
兩個容器都 `cpus: 1`；postgres `mem_limit: 512m`，後端預設 2g（`--memory 4g` 給整批 PDF／掃描辨識用）。

```bash
bin/test-env.sh ps                              # 先看 VM 上有沒有別人的臨時環境，有就等
bin/test-env.sh app                             # 打包這個 worktree 的程式（程式沒變就略過）
bin/test-env.sh up mytask --app                 # 起 http://127.0.0.1:47190，DB 127.0.0.1:55490，admin/admin123
bin/test-env.sh up mytask --app --dump ~/…/temple-xxx.dump   # 用一份 pg_dump 還原（只寫進臨時 DB）
bin/test-env.sh app && bin/test-env.sh restart mytask        # 改了程式：重打包、重啟後端，不 build 映像
bin/test-env.sh down mytask                     # 用完：停掉並刪除容器、資料、網路
bin/test-env.sh down-all                        # 一次停掉並刪除所有臨時環境容器（先 --dry-run 看會刪哪些）
```

- port 用 `--port`／`--pg-port` 換；正式的 47180、55432 會拒絕。
- 資料在容器的匿名 volume 與 `~/.cache/temple-admin-test-env/<名字>/`（音檔、掃描檔），`down` 時一起刪掉。
- `down-all` 會刪：`temple-test-*`、其他 `temple-*` 的 compose 臨時專案（例如手動起的 `temple-reprint`）、
  Maven 測試容器 `temple-test-mvn-*`、殘留的 Testcontainers postgres。**永遠不動** `temple-backend`、`temple-postgres`、
  `temple-legacy-mariadb`（專案 `temple-admin`、`temple-legacy`），也不刪任何具名 volume。
  它會連別的 worker 正在用的臨時環境一起關：worker 自己只用 `down <名字>`，`down-all` 留給主人收工或確認沒人在用時。

## 映像：不重複 build

- **改程式不 build 映像。** 臨時環境預設用正式在用的 `temple-admin:latest` 當執行環境（JRE、Chromium、中文字型、ffmpeg），
  `--app` 把 `bin/test-env.sh app` 打包好的程式（`backend/target/test-env-app`，Spring Boot 解開的 launcher 版面）
  唯讀掛到 `/app` 蓋掉映像裡的程式。打包＝前端 `vite build`＋Docker 裡 `mvnw package`（`--cpus 1`、不跑測試），
  比 build 整個映像少了 Chromium、apt 那幾層，而且程式沒變就直接略過。
- **只有相依變了才 build**：`bin/build-image.sh` 用 Dockerfile、`.dockerignore`、`backend/pom.xml`、Maven wrapper、
  `frontend/package.json`、`package-lock.json` 算雜湊，映像 `temple-admin:deps-<雜湊>` 已存在就什麼都不做；
  不存在才 build 一次（拿鎖、nice），之後 `bin/test-env.sh up <名字> --image temple-admin:deps-<雜湊> --app`。
  `up --app` 發現映像的相依跟 worktree 不同時會提醒。
- Dockerfile 本身是多階段＋快取：`npm ci` 只跟 `package-lock.json` 變、Maven 相依（`dependency:go-offline`）只跟 `pom.xml` 變、
  Chromium 那層只跟 Playwright 版本變，`/root/.npm`、`/root/.m2` 用 BuildKit 快取掛載。真的要 build 時也只重跑變了的層。
- BuildKit 的 builder 容器（`buildx_buildkit_kiri-build0`）沒辦法逐次限 CPU，所以重點是「少 build」。
- 正式網站上線（`docker compose up -d --build`）照舊，不歸這些工具管；上線前留一個 `before-*` tag 就夠，舊的用不到就 `docker rmi`。

## 實測（2026-12-19）

`bin/run-tests.sh related --base HEAD`，改動是 `WholeNumbers.java`、`AuthTest.java`、`RocDateInput.tsx` 各加一行：
選到 `AuthTest`（Spring＋Testcontainers）、`WholeNumbersTest`、vitest related 4 個測試檔，全部通過。
`docker stats` 每秒取樣：Maven 容器平均 78%、最高 117%（`--cpus 1` 是 100ms 週期的配額，單次取樣會略超過 100%），
Testcontainers postgres 最高 7.5%、記憶體上限 512MiB 生效。第一次執行另外 build 了一次 `temple-test-jdk` 映像（apt 裝 ffmpeg，約 3 分鐘），之後沿用。
