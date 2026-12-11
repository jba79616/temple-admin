-- 帖子標籤列印的位置微調（公釐，可到小數一位，範圍 ±10）：整頁內容一起平移，伺服器轉 PDF 也套用。
-- 上下：正數往下；左右：正數往右。預設 0＝跟原本版面完全一樣。
INSERT INTO system_configs (config_key, config_value, description) VALUES
  ('label_offset_y', '0', '帖子標籤上下位移（mm，正數往下）'),
  ('label_offset_x', '0', '帖子標籤左右位移（mm，正數往右）')
ON CONFLICT (config_key) DO NOTHING;
