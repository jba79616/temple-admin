-- 申報單整批掃描匯入（設計見 docs/scan-import.md）。
-- 掃描檔（PDF、每頁影像）放在 TEMPLE_SCAN_DIR，不進 DB；這裡只放版面快照、辨識結果與草稿狀態。
-- 版本號跳過 V11：john/audio-mvp 用了 V11（還沒合併），兩條分開合併都不用改號。

-- 印可掃描版申報單時，每戶存一份版面快照：每頁每列是哪位成員、每個勾選框與手寫區在紙上的位置（mm）。
-- 掃描時用 QR 的 Y（年度）、H（戶號）、V（版本）找回同一份，印單之後成員順序改了也不怕。
-- 同一戶同一年度內容沒變就共用同一版；變了才加一版，舊版留著，舊單子照樣讀得回來。
CREATE TABLE form_prints (
  id               BIGSERIAL PRIMARY KEY,
  year             INT NOT NULL,                       -- 這張單要登記的年度（西元）
  household_id     BIGINT NOT NULL REFERENCES households(id),
  household_number INT NOT NULL,
  version          INT NOT NULL,                       -- QR 的 V：這戶這年度第幾版
  layout_version   INT NOT NULL,                       -- 紙上座標的版本（四角方塊、QR 的位置）
  form_kind        VARCHAR(10) NOT NULL,               -- GENERAL 參加安斗申報單（勾選框）／BAGUA 八卦轉運斗單（手寫斗型編號）
  page_count       INT NOT NULL,
  content_hash     VARCHAR(64) NOT NULL,
  pages            JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by       BIGINT REFERENCES users(id),
  UNIQUE (year, household_number, version)
);
CREATE INDEX form_prints_household ON form_prints (year, household_id, content_hash);

-- 一次上傳（一個或幾個檔案，例如掃描器整疊掃成的 PDF）
CREATE TABLE scan_batches (
  id               BIGSERIAL PRIMARY KEY,
  file_names       VARCHAR(500) NOT NULL,
  form_date        DATE NOT NULL,                      -- 單子日期，確認時當登記日的預設
  page_count       INT NOT NULL DEFAULT 0,
  processed_pages  INT NOT NULL DEFAULT 0,
  status           VARCHAR(20) NOT NULL,               -- PROCESSING / READY / FAILED
  error            VARCHAR(500),
  files_deleted_at TIMESTAMPTZ,                         -- 掃描檔已刪除（保留天數到了或手動刪）
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by       BIGINT REFERENCES users(id)
);

-- 一戶一份草稿：同一批裡同一戶的幾頁合在一起，確認存檔後才開單
CREATE TABLE scan_drafts (
  id               BIGSERIAL PRIMARY KEY,
  batch_id         BIGINT NOT NULL REFERENCES scan_batches(id) ON DELETE CASCADE,
  year             INT NOT NULL,
  household_id     BIGINT NOT NULL REFERENCES households(id),
  form_print_id    BIGINT REFERENCES form_prints(id),
  status           VARCHAR(20) NOT NULL,               -- PENDING / CONFIRMED / SKIPPED
  order_id         BIGINT REFERENCES light_orders(id),
  confirmed_at     TIMESTAMPTZ,
  confirmed_by     BIGINT REFERENCES users(id),
  UNIQUE (batch_id, year, household_id)
);

-- 每一頁的辨識結果
CREATE TABLE scan_pages (
  id               BIGSERIAL PRIMARY KEY,
  batch_id         BIGINT NOT NULL REFERENCES scan_batches(id) ON DELETE CASCADE,
  page_index       INT NOT NULL,                       -- 上傳的檔案裡第幾頁（1 起，多個檔案接著算）
  status           VARCHAR(20) NOT NULL,               -- OK / NO_QR / NO_MARKERS / UNKNOWN_FORM / DUPLICATE / IGNORED / FAILED
  problem          VARCHAR(200),
  qr_text          VARCHAR(100),
  aligned          BOOLEAN NOT NULL DEFAULT FALSE,     -- 找到四角、影像已拉正
  manual           BOOLEAN NOT NULL DEFAULT FALSE,     -- 讀不到 QR，人手動指定是哪一戶
  form_print_id    BIGINT REFERENCES form_prints(id),
  page_no          INT,
  page_total       INT,
  draft_id         BIGINT REFERENCES scan_drafts(id) ON DELETE SET NULL,
  image_path       VARCHAR(200),                       -- 相對 TEMPLE_SCAN_DIR；刪檔後清空
  readings         JSONB,
  UNIQUE (batch_id, page_index)
);
CREATE INDEX scan_pages_draft ON scan_pages (draft_id);

INSERT INTO system_configs (config_key, config_value, description) VALUES
  ('scan_retention_days', '90', '掃描檔保留天數（上傳後幾天自動刪除掃描圖，辨識結果與單據不受影響）')
ON CONFLICT (config_key) DO NOTHING;
