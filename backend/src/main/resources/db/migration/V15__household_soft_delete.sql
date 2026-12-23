-- 刪除整戶（2026-12-23）：戶跟成員一樣軟刪除，可以整戶復原。燈、單據、收款、日結都不動。
ALTER TABLE households ADD COLUMN deleted_at    TIMESTAMPTZ;
ALTER TABLE households ADD COLUMN delete_reason VARCHAR(100);

-- 跟著整戶一起刪的成員。復原整戶只復原這些人，之前就個別刪除的不動；
-- 戶長的 is_head 保留（ux_members_one_head_per_household 只管沒刪除的），復原後戶長、順序跟刪除前一樣。
ALTER TABLE members ADD COLUMN deleted_with_household BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE members ADD CONSTRAINT members_deleted_with_household_check
  CHECK (NOT deleted_with_household OR deleted_at IS NOT NULL);
