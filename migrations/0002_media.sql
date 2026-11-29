-- 0002_media.sql
-- 图片存储兜底表：R2 未开通时，图片以 base64 存入 D1，保证上传功能可用。

CREATE TABLE IF NOT EXISTS media (
  key TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  data TEXT NOT NULL,
  uploader_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_uploader ON media(uploader_id, created_at);
