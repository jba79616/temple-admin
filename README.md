# temple-admin

宮廟安燈管理系統（個人 side project）。以「戶」為單位登記每年度的安燈、收款、日結，列印安燈卡與燈疏文。

需求與設計文件在 `docs/`：`design.md` 是定案的設計與資料模型，`screens.md` 是畫面規格，`open-source-survey.md` 是前期調研，`chant-audio.md` 是頌經錄音（音檔資料夾、備份）。

## 架構

| 層 | 技術 |
| --- | --- |
| 後端 | Spring Boot 4.1、Java 25、Spring Data JPA、Flyway、Spring Security（session 登入） |
| 資料庫 | PostgreSQL 16 |
| 前端 | React 19、Vite 7、TypeScript、react-router 7、shadcn/ui（Tailwind v4、Radix UI、TanStack Table） |
| 部署 | 前端 build 進 `backend/src/main/resources/static/`，整個系統是一個 jar；`docker compose` 把它和 PostgreSQL 一起跑 |
| 音訊 | 頌經錄音用後端 ffmpeg（映像已裝）；音檔放主機資料夾 `TEMPLE_AUDIO_DIR`，不進資料庫 |

## 需求

- Docker（跑整個系統、PostgreSQL 與整合測試）
- 只有不透過 Docker 開發時才需要：Java 25（本機用 sdkman：`sdk install java 25.0.3-tem`）、Node.js 22

## 用 Docker 啟動（平常使用）

```bash
cp .env.example .env     # 選用：改 port 等設定，見下方「本機設定」
docker compose up -d --build
```

- 會起兩個容器：`temple-postgres`（PostgreSQL 16，資料在 volume `temple-admin_temple_pg_data`）和 `temple-backend`（後端＋前端，映像 `temple-admin:latest`，`Dockerfile` 多階段建置：Node 22 建前端 → Maven 打包 → JRE 25 執行）。
- 開 http://localhost:8080 （`.env` 的 `PORT`），預設帳號 `admin` / `admin123`（第一次啟動時建立，請登入後到「使用者」重設密碼）。Flyway 會自動建表與 migrate。
- 對外的 port 只綁 `127.0.0.1`；要讓區網連線，在 `.env` 設 `SERVER_ADDRESS=0.0.0.0`。
- 兩個容器都是 `restart: unless-stopped`：Docker 開著就會自己起來、掛掉會自動重啟；用 `docker compose stop` 停掉的不會自己起。
- 「下載 PDF」在容器裡用 Playwright 內附的 Chromium（`TEMPLE_PDF_CHANNELS=chromium`），映像已裝好 Chromium 與中文字型。
- 「頌經錄音」的音檔放在主機的 `~/temple-admin-audio`（`.env` 的 `TEMPLE_AUDIO_DIR` 可改），bind mount 到容器的 `/data/audio`。**備份要資料庫（pg_dump）和這個資料夾一起**，做法與 Linux 主機的權限設定見 `docs/chant-audio.md`。

常用指令（都在 repo 根目錄跑）：

```bash
docker compose logs -f backend      # 看後端 log
docker compose ps                   # 狀態
docker compose up -d --build        # 改了程式（前端或後端）後重建並換掉後端容器，資料庫不受影響
docker compose stop                 # 停止（容器與資料都保留）
docker compose down                 # 刪除容器但保留資料 volume；不要加 -v，-v 會刪掉資料庫
```

## 本機開發（不用 Docker 跑後端）

```bash
# 1. 只起資料庫（port 55432，帳密 temple/temple）；Docker 版後端有在跑的話先停掉，避免搶同一個 port
docker compose up -d postgres
docker compose stop backend

# 2. 前端 build 進後端 static
cd frontend && npm install && npm run build && cd ..

# 3. 後端（Flyway 會自動建表與種子資料）
cd backend && ./mvnw spring-boot:run
```

開 http://localhost:8080 。PDF 用機器上裝的 Chrome / Edge。

### 本機設定（`.env`）

要改 port 等設定時，把 `.env.example` 複製成 repo 根目錄的 `.env`（不進 git）再改。後端、前端 Vite dev server 和 `docker compose` 都讀這一個檔，例如 8080 被別的程式占用時：

```bash
cp .env.example .env
# 編輯 .env：
PORT=18080                # 後端 port；npm run dev 的 /api 代理、docker compose 對外的 port 也跟著
SERVER_ADDRESS=127.0.0.1  # 只綁本機
```

之後照常 `docker compose up -d`，或 `./mvnw spring-boot:run`、`npm run dev`，不用在指令前加環境變數。沒有 `.env` 時一切用預設值（後端 8080、Vite 5173）。同名環境變數比 `.env` 優先，例如 `PORT=9000 ./mvnw spring-boot:run` 臨時改 port（要讓 Vite 也跟著，同一個 shell 裡 `PORT=9000 npm run dev`）。

`SERVER_ADDRESS` 沒設時：本機直接跑的後端聽所有介面；`docker compose` 只綁 `127.0.0.1`。

### 前端開發模式

```bash
cd frontend && npm run dev   # http://localhost:5173（VITE_PORT），/api 代理到後端的 PORT（預設 8080）
```

## 測試

一律用 `bin/run-tests.sh`（限 CPU、只跑相關的；規則與原理見 `docs/testing.md`，給 AI worker 的規則在 `AGENTS.md`）：

```bash
bin/run-tests.sh related --dry-run   # 看會跑什麼
bin/run-tests.sh related             # 日常：依 git diff 只跑相關的後端測試類別（Docker，--cpus 1）、vitest related、tsc
bin/run-tests.sh full                # 推送前：全套（全機排隊拿鎖 ~/.cache/temple-admin-test.lock）
```

後端測試在 Docker 裡跑（JDK 25＋ffmpeg 的 `temple-test-jdk` 映像，含 Testcontainers 整合測試），本機不用裝 Java。

端對端冒煙測試（Playwright，會真的開單、建戶，**只能對測試資料庫跑**，不要指到正式環境）要先起臨時環境：

```bash
cd frontend && npx playwright install chromium   # 第一次
bin/test-env.sh app && bin/test-env.sh up e2e --app                   # 臨時後端 http://127.0.0.1:47190（cpus 1）
E2E_BASE_URL=http://127.0.0.1:47190 bin/run-tests.sh full --e2e       # 帳密 E2E_USER / E2E_PASSWORD，預設 admin / admin123
bin/test-env.sh down e2e                                              # 用完即停
```

前端元件用 shadcn/ui（`frontend/components.json`，style radix-vega）；要加元件在 `frontend/` 跑 `npx shadcn@latest add <元件>`，檔案放在 `src/components/ui`。

申報單整批掃描匯入：列印申報單時勾「印可掃描版」，收回來用掃描器整疊掃成 PDF，到選單「掃描匯入」上傳，一戶一戶用鍵盤確認（Enter 存檔、→ 下一戶）。流程、鍵盤、判讀規則、資料保存見 `docs/scan-import.md`。

帖子（安斗邀請函）寄送名單在選單「帖子名單」維護，標籤走「列印 → 帖子標籤」（地址不是臺灣的列標「國外不寄」、不印；印出來位置偏了，用標籤頁工具列的「印校正頁」對光量，再填「上下位移」「左右位移」）；ADMIN 可在「舊資料匯入」頁下方用 CSV 匯入名單（欄名：戶號、姓名、地址、郵遞區號、收件人、備註、來源）。設計見 `docs/design.md` 第 8 節。

## 環境變數

以下變數都可以用環境變數設定，也可以寫在 repo 根目錄的 `.env`（見上方「本機設定」；環境變數優先）。

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `DB_URL` | `jdbc:postgresql://localhost:55432/temple` | 資料庫連線（Docker 版固定連 `postgres:5432`） |
| `DB_USER` / `DB_PASSWORD` | `temple` / `temple` | 資料庫帳密 |
| `PORT` | `8080` | 後端 HTTP port；Vite dev server 的 `/api` 代理也轉到這個 port；Docker 版是對外發布的 host port |
| `SERVER_ADDRESS` | 本機：所有介面；Docker：`127.0.0.1` | 後端綁定的位址（Docker 版是 host port 綁的位址），設 `127.0.0.1` 只允許本機連線、`0.0.0.0` 開放區網 |
| `VITE_PORT` | `5173` | Vite dev server 自己的 port（只有 `npm run dev` 用），不能和 `PORT` 相同 |
| `TEMPLE_ADMIN_USERNAME` / `TEMPLE_ADMIN_PASSWORD` | `admin` / `admin123` | 使用者表為空時建立的管理員 |
| `TEMPLE_AUDIO_DIR` | `~/temple-admin-audio` | 頌經錄音的音檔資料夾（原始錄音、片頭片尾、匯出的 MP3）。Docker 版是主機上 bind mount 到容器 `/data/audio` 的資料夾；要另外備份，見 `docs/chant-audio.md` |
| `TEMPLE_FFMPEG` / `TEMPLE_FFPROBE` | `ffmpeg` / `ffprobe` | 不用 Docker 時 ffmpeg 的位置（`brew install ffmpeg` 後在 PATH 上就不用設） |
| `TEMPLE_SCAN_DIR` | `~/temple-admin-scans` | 申報單掃描匯入的掃描檔資料夾（上傳的 PDF 與每頁影像，含個資；不進資料庫，「設定 → 掃描檔保留天數」到了自動刪，不用備份）。Docker 版是主機上 bind mount 到容器 `/data/scans` 的資料夾，見 `docs/scan-import.md` |
| `TEMPLE_PDF_CHANNELS` | `chrome,msedge`（Docker：`chromium`） | 轉 PDF 用的瀏覽器（Playwright channel），依序嘗試機器上已安裝的 Chrome、Edge；`chromium` 是 Playwright 內附的 Chromium（映像裡已裝）。都沒有時「下載 PDF」會提示改用瀏覽器列印 |

資料庫時區請設為 `Asia/Taipei`（`docker-compose.yml` 已設定），應用層所有日期一律由程式指定，不依賴資料庫預設。

## 打包部署

用 Docker（建議）：`docker compose up -d --build`，映像建置不需要本機有 Java 或 Node。

不用 Docker：

```bash
cd frontend && npm run build && cd ../backend && ./mvnw -DskipTests package
java -jar backend/target/temple-admin-0.0.1-SNAPSHOT.jar
```
