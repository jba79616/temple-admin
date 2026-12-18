-- 補印（2026-12-19）：每種單子印過誰的通用紀錄，取代 annual_light_records.card_printed_at。
-- 一批 = 一次列印：PENDING 是補印頁產生、還沒按「印好了」的；PRINTED 才算印過；UNDONE 是卡紙等原因取消已印標記。
-- V12 留給 scan-import（form_prints），這裡不能用。
CREATE TABLE print_batches (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  year        INT         NOT NULL CHECK (year BETWEEN 1990 AND 2100),
  kind        VARCHAR(12) NOT NULL CHECK (kind IN ('CARD', 'BAGUA_CARD', 'WENSHU', 'NAME_LIST', 'CHANT')),
  -- INITIAL 上線時轉入／視為已印、LEGACY 舊資料匯入、PAGE 整年列印頁按「已印好，標記這批」、REPRINT 補印頁、ALL 補印頁「全部標成已印」
  source      VARCHAR(10) NOT NULL CHECK (source IN ('INITIAL', 'LEGACY', 'PAGE', 'REPRINT', 'ALL')),
  status      VARCHAR(10) NOT NULL CHECK (status IN ('PENDING', 'PRINTED', 'UNDONE')),
  description VARCHAR(200),
  created_by  BIGINT      REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  printed_by  BIGINT      REFERENCES users(id),
  printed_at  TIMESTAMPTZ,
  undone_by   BIGINT      REFERENCES users(id),
  undone_at   TIMESTAMPTZ,
  CHECK ((status = 'PENDING') = (printed_at IS NULL)),
  CHECK ((status = 'UNDONE') = (undone_at IS NOT NULL))
);
CREATE INDEX ix_print_batches_year_kind ON print_batches (year, kind);

-- 一批裡的一盞燈。marks：這批讓它變成「印過」；false 是重印已經印過的（例如印壞），不另外記。
-- 疏文、頌經名冊一人一列：同一人在同一份名單有幾盞（八卦斗）就幾筆，序號相同。
-- superseded_at：燈取消後又重點，安燈卡、八卦小卡、文疏算新的一張要再印（照 card_printed_at 原本的規則）。
-- withdrawn_at：燈取消或成員刪除後，人已經把印好的單子抽掉了。
CREATE TABLE print_batch_items (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id      BIGINT      NOT NULL REFERENCES print_batches(id) ON DELETE CASCADE,
  record_id     BIGINT      NOT NULL REFERENCES annual_light_records(id),
  order_item_id BIGINT      REFERENCES light_order_items(id),
  chant_number  INT         CHECK (chant_number > 0),
  marks         BOOLEAN     NOT NULL,
  superseded_at TIMESTAMPTZ,
  withdrawn_at  TIMESTAMPTZ,
  withdrawn_by  BIGINT      REFERENCES users(id),
  UNIQUE (batch_id, record_id)
);
CREATE INDEX ix_print_batch_items_record ON print_batch_items (record_id);

-- 頌經名冊每年每份（燈種 id 或 BAGUA）用到的最後一個序號，補印從下一號接著編。
CREATE TABLE chant_counters (
  year        INT         NOT NULL,
  sheet_key   VARCHAR(20) NOT NULL,
  last_number INT         NOT NULL CHECK (last_number >= 0),
  PRIMARY KEY (year, sheet_key)
);

-- 燈取消後又重點：安燈卡、八卦小卡、文疏的舊標記不算了（原本 AnnualLightRecord.activate 清 card_printed_at）。
-- 不管是櫃台開單、更正、作廢恢復、重建狀態表還是之後的掃描匯入，只要 is_active 由 false 變 true 都會清。
CREATE FUNCTION supersede_print_marks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE print_batch_items i SET superseded_at = now()
    FROM print_batches b
   WHERE i.batch_id = b.id AND i.record_id = NEW.id AND i.superseded_at IS NULL
     AND b.kind IN ('CARD', 'BAGUA_CARD', 'WENSHU');
  RETURN NEW;
END $$;
CREATE TRIGGER trg_alr_relit_supersedes_prints
  AFTER UPDATE OF is_active ON annual_light_records
  FOR EACH ROW WHEN (NOT OLD.is_active AND NEW.is_active)
  EXECUTE FUNCTION supersede_print_marks();

-- 初始化一：安燈卡照 card_printed_at，同一次標記（同一個時間）算一批，行為跟原本一模一樣。
INSERT INTO print_batches (year, kind, source, status, description, created_at, printed_at)
SELECT DISTINCT year, 'CARD', 'INITIAL', 'PRINTED', '上線前已印的安燈卡（從 card_printed_at 轉入）', card_printed_at, card_printed_at
  FROM annual_light_records WHERE card_printed_at IS NOT NULL;
INSERT INTO print_batch_items (batch_id, record_id, order_item_id, marks)
SELECT b.id, r.id, r.last_order_item_id, TRUE
  FROM annual_light_records r
  JOIN print_batches b ON b.kind = 'CARD' AND b.source = 'INITIAL' AND b.year = r.year AND b.printed_at = r.card_printed_at;

-- 初始化二：115 年（2026）以前其他四種單子都印完了，跟安燈卡一樣算已印：
-- 只算安燈卡已印、燈有效、成員沒刪的；安燈卡還沒印的（115 年櫃台補登的 7 盞）其他單子也算沒印，補印頁看得到。
-- 116 年以後的照實際：沒有紀錄就是還沒印，在補印頁印或按「全部標成已印」。
INSERT INTO print_batches (year, kind, source, status, description, created_at, printed_at)
SELECT y.year, k.kind, 'INITIAL', 'PRINTED', '115 年以前上線時視為已印（跟安燈卡一樣）', now(), now()
  FROM (SELECT DISTINCT year FROM annual_light_records WHERE year <= 2026) y
 CROSS JOIN (VALUES ('BAGUA_CARD'), ('WENSHU'), ('NAME_LIST'), ('CHANT')) k(kind);
INSERT INTO print_batch_items (batch_id, record_id, order_item_id, marks)
SELECT b.id, r.id, r.last_order_item_id, TRUE
  FROM annual_light_records r
  JOIN members m ON m.id = r.member_id
  JOIN light_types t ON t.id = r.light_type_id
  JOIN print_batches b ON b.source = 'INITIAL' AND b.year = r.year AND b.kind <> 'CARD'
 WHERE r.card_printed_at IS NOT NULL AND r.is_active AND m.deleted_at IS NULL
   AND (b.kind IN ('NAME_LIST', 'CHANT') OR t.category = 'BAGUA');

-- 舊名冊的序號沒有存（印的時候是即時算的），只記每份用到第幾號：份內的人數（八卦一人算一次）。
INSERT INTO chant_counters (year, sheet_key, last_number)
SELECT r.year, CASE WHEN t.category = 'BAGUA' THEN 'BAGUA' ELSE t.id::text END, count(DISTINCT r.member_id)
  FROM print_batch_items i
  JOIN print_batches b ON b.id = i.batch_id AND b.kind = 'CHANT'
  JOIN annual_light_records r ON r.id = i.record_id
  JOIN light_types t ON t.id = r.light_type_id
 GROUP BY 1, 2;

ALTER TABLE annual_light_records DROP COLUMN card_printed_at;
