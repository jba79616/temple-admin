-- 頌經錄音。音檔本身放在 TEMPLE_AUDIO_DIR（不進 DB），這裡只放中繼資料、剪輯清單與匯出紀錄。
-- 「燈種格」（slot）：一般燈一種燈一格（light_type_id），八卦轉運斗 23 型合成一格（category = 'BAGUA'、light_type_id 為 NULL），比照列印。

-- 上傳的原始檔與片頭片尾。檔案只寫一次、不修改；同一個內容（sha256）只存一份，重複上傳就沿用。
CREATE TABLE audio_assets (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind              VARCHAR(10)  NOT NULL CHECK (kind IN ('RECORDING', 'TEMPLATE')),
  path              VARCHAR(200) NOT NULL UNIQUE,   -- 相對 TEMPLE_AUDIO_DIR，例如 originals/2027/<uuid>.wav
  original_filename VARCHAR(255) NOT NULL,
  size_bytes        BIGINT       NOT NULL,
  sha256            VARCHAR(64)  NOT NULL UNIQUE,
  format_name       VARCHAR(50),
  codec             VARCHAR(50),
  sample_rate       INT,
  channels          INT,
  duration_ms       BIGINT       NOT NULL,
  recorded_at       TIMESTAMPTZ,                    -- 檔案 metadata 裡的錄音時間（沒有就 NULL）
  file_modified_at  TIMESTAMPTZ,                    -- 瀏覽器 File.lastModified
  uploaded_by       BIGINT       REFERENCES users(id),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- 每格的樣板：片頭片尾與段間接法。開新年度時複製進該年的 chant_programs；在任何一年換了，就更新樣板。
CREATE TABLE chant_templates (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  light_type_id  BIGINT      REFERENCES light_types(id),
  category       VARCHAR(10) NOT NULL CHECK (category IN ('GENERAL', 'BAGUA')),
  intro_asset_id BIGINT      REFERENCES audio_assets(id),
  outro_asset_id BIGINT      REFERENCES audio_assets(id),
  join_mode      VARCHAR(10) NOT NULL DEFAULT 'GAP' CHECK (join_mode IN ('GAP', 'CROSSFADE')),
  gap_ms         INT         NOT NULL DEFAULT 2000,
  fade_ms        INT         NOT NULL DEFAULT 500,
  crossfade_ms   INT         NOT NULL DEFAULT 1500,
  version        INT         NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((category = 'BAGUA') = (light_type_id IS NULL)),
  UNIQUE NULLS NOT DISTINCT (light_type_id, category)
);

-- 一年一格一筆。
CREATE TABLE chant_programs (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  year           INT         NOT NULL,
  light_type_id  BIGINT      REFERENCES light_types(id),
  category       VARCHAR(10) NOT NULL CHECK (category IN ('GENERAL', 'BAGUA')),
  intro_asset_id BIGINT      REFERENCES audio_assets(id),
  outro_asset_id BIGINT      REFERENCES audio_assets(id),
  join_mode      VARCHAR(10) NOT NULL DEFAULT 'GAP' CHECK (join_mode IN ('GAP', 'CROSSFADE')),
  gap_ms         INT         NOT NULL DEFAULT 2000,
  fade_ms        INT         NOT NULL DEFAULT 500,
  crossfade_ms   INT         NOT NULL DEFAULT 1500,
  target_lufs    NUMERIC(4,1) NOT NULL DEFAULT -16.0,
  -- 使用者按過 ↑↓ 就不再自動排序，新上傳的接在最後；按「自動排序」改回 FALSE。
  manual_order   BOOLEAN     NOT NULL DEFAULT FALSE,
  -- 第二步預留：背景音樂（有人聲時自動壓低，sidechaincompress）。這一版不用。
  bgm_asset_id   BIGINT      REFERENCES audio_assets(id),
  bgm_gain_db    NUMERIC(4,1),
  version        INT         NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((category = 'BAGUA') = (light_type_id IS NULL)),
  UNIQUE NULLS NOT DISTINCT (year, light_type_id, category)
);

-- 一段錄音。edit 是非破壞式剪輯清單（JSON）：{"trimStartMs":…, "trimEndMs":…, "cuts":[{"startMs":…,"endMs":…}], "denoise":null}
-- 時間都是原始檔上的毫秒。試聽與匯出時由 ffmpeg 依清單從原始檔算出結果；清空就回到原始錄音。
-- 第二步的一鍵降噪（denoise）、名單分段（namePart）也加在這份 JSON 裡，不必改表。
CREATE TABLE chant_segments (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  program_id BIGINT      NOT NULL REFERENCES chant_programs(id),
  asset_id   BIGINT      NOT NULL REFERENCES audio_assets(id),
  position   INT         NOT NULL,
  edit       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_by BIGINT      REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (program_id, asset_id)
);
CREATE INDEX ix_chant_segments_program ON chant_segments (program_id, position);

-- 第二步預留：名單分段標記（某一戶念在這段的第幾秒）。這一版不寫入。
CREATE TABLE chant_markers (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  segment_id   BIGINT       NOT NULL REFERENCES chant_segments(id) ON DELETE CASCADE,
  at_ms        BIGINT       NOT NULL,
  label        VARCHAR(100) NOT NULL,
  household_id BIGINT       REFERENCES households(id),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- loudnorm 第一階段的量測結果快取（可重建）。edit_key 是剪輯清單與目標響度的雜湊，清單一改就重量。
CREATE TABLE audio_loudness (
  asset_id   BIGINT      NOT NULL REFERENCES audio_assets(id) ON DELETE CASCADE,
  edit_key   VARCHAR(64) NOT NULL,
  measured   JSONB       NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (asset_id, edit_key)
);

-- 背景工作：匯出 MP3（EXPORT）與試聽接縫（SEAMS）。檔案放 exports/，可以重算。
CREATE TABLE chant_jobs (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind          VARCHAR(10)  NOT NULL CHECK (kind IN ('EXPORT', 'SEAMS')),
  year          INT          NOT NULL,
  program_ids   JSONB        NOT NULL,
  numeric_names BOOLEAN      NOT NULL DEFAULT FALSE,
  all_lamps     BOOLEAN      NOT NULL DEFAULT FALSE,   -- 「全部燈種一起匯出」：一定包成 ZIP
  status        VARCHAR(10)  NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'DONE', 'FAILED', 'EXPIRED')),
  message       VARCHAR(500),
  files         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  created_by    BIGINT       REFERENCES users(id),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ
);
CREATE INDEX ix_chant_jobs_year ON chant_jobs (year, kind, id DESC);
