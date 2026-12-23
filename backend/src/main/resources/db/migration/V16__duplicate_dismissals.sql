-- 疑似重複頁標「不是重複」的紀錄（2026-12-23）。一組記成兩兩一筆：之後有新的人加入只重問跟新的人的關係，
-- 其中一位刪除後剩下的人也不會再被問一次。
-- fingerprint 是標記當時那位成員資料（姓名、性別、生辰、戶、住址、電話）的雜湊；任一位改了資料就對不上，這筆自動失效、重新判斷。
CREATE TABLE duplicate_dismissals (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_a_id   BIGINT      NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_b_id   BIGINT      NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  fingerprint_a VARCHAR(64) NOT NULL,
  fingerprint_b VARCHAR(64) NOT NULL,
  dismissed_by  BIGINT      REFERENCES users(id),
  dismissed_at  TIMESTAMPTZ NOT NULL,
  UNIQUE (member_a_id, member_b_id),
  CHECK (member_a_id < member_b_id)
);
CREATE INDEX ix_duplicate_dismissals_member_b ON duplicate_dismissals (member_b_id);
