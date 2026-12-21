-- 帖子標籤的邊緣安全距離（公釐，0～10、可到小數一位）：第 1 排內容往下、第 9 排內容往上移，
-- 讓內容離紙張上緣／下緣至少這麼遠，避開印表機印不到的邊；第 2～8 排不動。跟上下位移一起算，伺服器轉 PDF 也套用。
INSERT INTO system_configs (config_key, config_value, description) VALUES
  ('label_edge_margin', '7', '帖子標籤邊緣安全距離（mm，第一排與最後一排離紙邊至少這麼遠）')
ON CONFLICT (config_key) DO NOTHING;
