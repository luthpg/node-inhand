-- Projects 表の作成
CREATE TABLE IF NOT EXISTS projects (
  project_id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  files TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
