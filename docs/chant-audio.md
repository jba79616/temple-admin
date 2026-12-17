# 頌經錄音

選單「頌經錄音」：每年每種燈（光明燈、太歲燈、文昌燈……；八卦轉運斗 23 型合成一個）上傳錄音筆的檔案，系統自動排順序、剪輯、統一音量、接上片頭片尾，匯出 MP3 拷到隨身碟或手機接音響播放。

分析與取捨見 `temple-admin-local/audio/ANALYSIS.md`（不進 git）；這份只寫跟維護有關的事。

## 設計原則

- **音訊處理只有後端 ffmpeg 一套。** 參數全部在 `chant/AudioCommands.java`，用 `ProcessBuilder` 呼叫（`AudioTool`）。前端不做任何音訊運算：波形是後端算好的資料、試聽是後端轉好的小 MP3，網頁只負責標記時間、播放與下載。
- **非破壞式剪輯。** 原始檔永遠不改。每段存一份剪輯清單（`chant_segments.edit`，JSON）：剪頭、剪尾、刪除的區間。試聽與匯出時由 ffmpeg 照清單從原始檔算出結果；清單清空就回到原始錄音。
- **音檔不進資料庫。** 資料庫只放中繼資料（Flyway `V11__chant_audio.sql`），pg_dump 還是很小。
- 權限：櫃台（STAFF）與管理員都能上傳、排序、剪輯、匯出；只有管理員能刪除原始錄音。所有異動寫 `audit_logs`。排序、剪輯、設定、刪除帶樂觀鎖（`chant_programs.version`），別人剛改過會回 409。

## 處理流程

1. 上傳：瀏覽器用 `PUT` 直接送檔案本身（不是 multipart），後端邊收邊寫進 `tmp/`、邊算 sha256，不整個放進記憶體；單檔上限 4 GB。收完用 ffprobe 讀長度、格式、錄音時間。同一個內容（sha256）只存一份，同一燈重複上傳會提示並略過。
2. 自動排序：錄音時間（M4A 的 `creation_time`、WAV BWF 的 origination date/time）→ 檔名（自然排序，2 在 10 前面）→ 檔案修改時間。按過 ↑↓ 之後是手動順序，新上傳的接在最後；「改回自動排序」可以回去。
3. 上傳後背景產生試聽檔（96k 單聲道 MP3）與波形資料（每秒 50 點），都可以重建。
4. 匯出（背景工作，同一時間只跑一個 ffmpeg）：每段（含片頭片尾）先套剪輯清單，再兩階段 loudnorm（目標 −16 LUFS、TP −1.5、LRA 11，第二階段 `linear=true` 整段等比例調整），接法是「間隔＋淡入淡出」（預設 2 秒、0.5 秒）或「交叉淡化」（預設 1.5 秒），輸出 MP3 128k CBR 44.1 kHz 立體聲、ID3v2.3（標題、專輯、曲目、演出者＝宮名）。第一階段的量測結果存在 `audio_loudness`，清單沒改就不重量。
5. 檔名：`01_光明燈_民國116年.mp3`，編號照燈種排序（跟列印頁一樣，八卦轉運斗排最後）；純數字選項是 `001.mp3`。全部燈種一起匯出另外包成 `祈安錄頌經_民國116年.zip`（不壓縮）。每年只留最近 3 次匯出的檔案。
6. 試聽接縫：每個接縫前後各 5 秒，照同樣的接法與音量接成一個檔。剪輯畫面的「聽刪除點前後」也是後端照清單算出那 10 秒。

## 資料表（V11）

| 表 | 內容 |
| --- | --- |
| `audio_assets` | 上傳的檔案：相對路徑、原檔名、大小、sha256、長度、格式、錄音時間 |
| `chant_programs` | 一年一燈一筆：片頭、片尾、接法、目標響度、是否手動排序、version |
| `chant_segments` | 一段錄音的順序與剪輯清單（`edit` JSON） |
| `chant_templates` | 每種燈的樣板（片頭、片尾、接法）；開新年度時帶入，任何一年改了就更新 |
| `chant_jobs` | 匯出與試聽接縫的背景工作與產出的檔案 |
| `audio_loudness` | loudnorm 量測快取（可重建） |
| `chant_markers` | 第二步預留（名單分段標記），這一版不寫入 |

### 第二步預留的擴充點（不用改資料表）

- **一鍵降噪**：`EditList` 的 `denoise` 欄位（JSON 裡，現在只接受 null），在 `AudioCommands.keepChain` 後面加 `afftdn` / `arnndn`。
- **背景音樂**：`chant_programs.bgm_asset_id`、`bgm_gain_db` 已建好，在 `AudioCommands.render` 的最後一段加 `sidechaincompress` + `amix`。
- **名單分段**：`chant_markers` 表（段、毫秒、標籤、戶）；剪輯清單的 JSON 也可以加 `namePart`。

## 音檔資料夾

設定：`TEMPLE_AUDIO_DIR`。

| 執行方式 | 主機上的資料夾 | 容器裡 |
| --- | --- | --- |
| `docker compose`（平常使用） | `.env` 的 `TEMPLE_AUDIO_DIR`，沒設是 `~/temple-admin-audio` | `/data/audio`（bind mount） |
| 本機直接跑（`./mvnw spring-boot:run`、`java -jar`） | `TEMPLE_AUDIO_DIR`，沒設是 `~/temple-admin-audio` | — |

```
originals/{西元年}/{uuid}.{副檔名}   原始錄音，只寫一次、不修改（寫完設成唯讀）
templates/{uuid}.{副檔名}             片頭片尾
previews/{assetId}.mp3                試聽檔，可重建
peaks/{assetId}.json                  波形資料，可重建
exports/{西元年}/{jobId}/…            匯出的 MP3、ZIP、試聽接縫，可重算
tmp/                                  上傳中、處理中的暫存檔（一天以上的開機時清掉）
```

檔名一律是 UUID，原檔名記在資料庫，所以資料夾裡看不出哪個檔是哪一段；要找檔案請從畫面下載（每段右邊的下載鈕是原始檔）。

### 權限（容器 uid 10001）

容器裡以 uid 10001（使用者 `temple`）執行，音檔資料夾要讓它能寫：

- **macOS（Docker Desktop、OrbStack、Kiri）**：bind mount 的檔案權限會對應到你自己的帳號，不用另外設定。資料夾不存在時 Docker 會自動建立。
- **Linux**：資料夾不存在時 Docker 會用 root 建立，容器寫不進去。第一次啟動前先建好並交給 uid 10001：

  ```bash
  mkdir -p ~/temple-admin-audio
  sudo chown 10001:10001 ~/temple-admin-audio
  ```

寫不進去時，頌經錄音頁最上面會顯示紅字「音檔資料夾 … 無法寫入」，其他功能照常。

## 備份與還原

加了頌經錄音以後，備份分兩部分，**要一起備份才完整**：

1. **資料庫**（中繼資料、順序、剪輯清單、設定），照舊用 pg_dump：

   ```bash
   docker exec temple-postgres pg_dump -U temple -Fc temple > temple-$(date +%Y%m%d-%H%M%S).dump
   ```

2. **音檔資料夾**（`~/temple-admin-audio` 或 `TEMPLE_AUDIO_DIR`）：用 Time Machine，或定期複製到外接硬碟：

   ```bash
   rsync -a --exclude tmp/ --exclude previews/ --exclude peaks/ ~/temple-admin-audio/ /Volumes/外接硬碟/temple-admin-audio/
   ```

   原始檔只寫一次、不修改，增量備份很快。`previews/`、`peaks/` 可以重建、`exports/` 可以重算，不備份也可以（排除它們備份會小很多）。

還原：

```bash
# 1. 資料庫（先停後端）
docker compose stop backend
docker exec -i temple-postgres pg_restore -U temple -d temple --clean --if-exists < temple-20270101-120000.dump
# 2. 音檔資料夾
rsync -a /Volumes/外接硬碟/temple-admin-audio/ ~/temple-admin-audio/
docker compose start backend
```

- 兩部分要用**同一時間點**的備份。資料庫有紀錄、資料夾裡卻沒有檔案時，畫面上那一段會標「檔案遺失」（匯出會失敗並說是哪個檔），不會整頁壞掉；只還原了原始檔時，試聽檔與波形會自動重做。
- 匯出到隨身碟的 MP3 本身也是一份成品備份。

## 不用 Docker 開發

```bash
brew install ffmpeg            # 有 ffmpeg、ffprobe 就好；不在 PATH 上時用 TEMPLE_FFMPEG / TEMPLE_FFPROBE 指定
cd backend && ./mvnw spring-boot:run   # 音檔放 ~/temple-admin-audio（TEMPLE_AUDIO_DIR）
```

## 測試

- `./mvnw test` 需要 ffmpeg（`ChantAudioTest` 用 ffmpeg 產生合成音，量 loudnorm 後的響度、間隔與交叉淡化的長度、檔名與 ID3、權限）。沒有 ffmpeg 時測試會**失敗**，不會跳過。在容器裡跑時先裝 ffmpeg，例如：

  ```bash
  docker build -t temple-test:jdk25-ffmpeg - <<'EOF'
  FROM eclipse-temurin:25-jdk
  RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
  EOF
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
    --add-host host.docker.internal:host-gateway -v "$PWD/backend:/src" -v "$HOME/.m2:/root/.m2" -w /src temple-test:jdk25-ffmpeg ./mvnw test
  ```

- Playwright：`e2e/chant.spec.ts`（上傳三段音量不同的合成音、排序、匯出、下載並量響度）。合成音由測試自己用 ffmpeg 產生，跑的機器要有 ffmpeg。
