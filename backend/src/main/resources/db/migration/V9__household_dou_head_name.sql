-- 參加安斗申報單的斗首。空白時印本戶在籍戶長（is_head）；有填就印這個名字，可以是戶外的人（例如代為登記的親友）。
ALTER TABLE households ADD COLUMN dou_head_name VARCHAR(50);
