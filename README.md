# temple-admin

宮廟安燈管理系統（個人 side project）。以「戶」為單位登記每年度的安燈、收款、日結，列印安燈卡與燈疏文。

需求與設計文件在 `docs/`：`design.md` 是定案的設計與資料模型，`screens.md` 是畫面規格，`open-source-survey.md` 是前期調研。

## 架構

| 層 | 技術 |
| --- | --- |
| 後端 | Spring Boot 4.1、Java 25、Spring Data JPA、Flyway、Spring Security（session 登入） |
| 資料庫 | PostgreSQL 16 |
| 前端 | React 19、Vite 7、TypeScript、react-router 7 |
| 部署 | 前端 build 進 `backend/src/main/resources/static/`，整個系統是一個 jar |

## 需求

- Java 25（本機用 sdkman：`sdk install java 25.0.3-tem`）
- Node.js 22
- Docker（跑 PostgreSQL 與整合測試）

## 本機啟動

```bash
# 1. 資料庫（port 55432，帳密 temple/temple）
docker compose up -d

# 2. 前端 build 進後端 static
cd frontend && npm install && npm run build && cd ..

# 3. 後端（Flyway 會自動建表與種子資料）
cd backend && ./mvnw spring-boot:run
```

開 http://localhost:8080 ，預設帳號 `admin` / `admin123`（第一次啟動時建立，請登入後到「使用者」重設密碼）。

### 本機設定（`.env`）

要改 port 等設定時，把 `.env.example` 複製成 repo 根目錄的 `.env`（不進 git）再改。後端和前端 Vite dev server 都讀這一個檔，例如 8080 被別的程式占用時（例如 OrbStack）：

```bash
cp .env.example .env
# 編輯 .env：
PORT=18080                # 後端 port；npm run dev 的 /api 代理也跟著轉到這裡
SERVER_ADDRESS=127.0.0.1  # 只綁本機
```

之後照常 `./mvnw spring-boot:run`、`npm run dev`，不用在指令前加環境變數。沒有 `.env` 時一切用預設值（後端 8080、Vite 5173）。同名環境變數比 `.env` 優先，例如 `PORT=9000 ./mvnw spring-boot:run` 臨時改 port（要讓 Vite 也跟著，同一個 shell 裡 `PORT=9000 npm run dev`）。

### 前端開發模式

```bash
cd frontend && npm run dev   # http://localhost:5173（VITE_PORT），/api 代理到後端的 PORT（預設 8080）
```

## 測試

```bash
cd backend && ./mvnw test     # 單元測試 + Testcontainers 整合測試（需要 Docker）
cd frontend && npm test       # vitest
cd frontend && npm run build  # 含 tsc 型別檢查
```

帖子（安斗邀請函）寄送名單在頁首「帖子名單」維護，標籤走「列印 → 帖子標籤」（地址不是臺灣的列標「國外不寄」、不印）；ADMIN 可在「舊資料匯入」頁下方用 CSV 匯入名單（欄名：戶號、姓名、地址、郵遞區號、收件人、備註、來源）。設計見 `docs/design.md` 第 8 節。

## 環境變數

以下變數都可以用環境變數設定，也可以寫在 repo 根目錄的 `.env`（見上方「本機設定」；環境變數優先）。

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `DB_URL` | `jdbc:postgresql://localhost:55432/temple` | 資料庫連線 |
| `DB_USER` / `DB_PASSWORD` | `temple` / `temple` | 資料庫帳密 |
| `PORT` | `8080` | 後端 HTTP port；Vite dev server 的 `/api` 代理也轉到這個 port |
| `SERVER_ADDRESS` | （所有介面） | 後端綁定的位址，設 `127.0.0.1` 只允許本機連線 |
| `VITE_PORT` | `5173` | Vite dev server 自己的 port（只有 `npm run dev` 用），不能和 `PORT` 相同 |
| `TEMPLE_ADMIN_USERNAME` / `TEMPLE_ADMIN_PASSWORD` | `admin` / `admin123` | 使用者表為空時建立的管理員 |
| `TEMPLE_PDF_CHANNELS` | `chrome,msedge` | 轉 PDF 用的瀏覽器，依序嘗試機器上已安裝的 Chrome、Edge；都沒有時「下載 PDF」會提示改用瀏覽器列印 |

資料庫時區請設為 `Asia/Taipei`（`docker-compose.yml` 已設定），應用層所有日期一律由程式指定，不依賴資料庫預設。

## 打包部署

```bash
cd frontend && npm run build && cd ../backend && ./mvnw -DskipTests package
java -jar backend/target/temple-admin-0.0.1-SNAPSHOT.jar
```
