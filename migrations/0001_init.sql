PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  password_hash  TEXT,
  nickname       TEXT NOT NULL,
  avatar_key     TEXT,
  role           TEXT NOT NULL DEFAULT 'user',
  status         TEXT NOT NULL DEFAULT 'active',
  created_at     INTEGER NOT NULL
);
CREATE INDEX idx_users_email ON users(email);

CREATE TABLE email_codes (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  consumed_at INTEGER,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_codes_lookup ON email_codes(email, purpose, expires_at);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ua         TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE items (
  id          TEXT PRIMARY KEY,
  seller_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  category    TEXT NOT NULL,
  cond        TEXT NOT NULL,
  price_hint  INTEGER,
  images      TEXT NOT NULL DEFAULT '[]',
  trade_city  TEXT,
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_items_feed ON items(status, created_at DESC);
CREATE INDEX idx_items_cat  ON items(category, status, created_at DESC);
CREATE INDEX idx_items_owner ON items(seller_id, created_at DESC);

CREATE TABLE item_deals (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  buyer_id   TEXT NOT NULL REFERENCES users(id),
  seller_id  TEXT NOT NULL REFERENCES users(id),
  meet_at    INTEGER,
  meet_place TEXT,
  message    TEXT,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX uq_deal_active ON item_deals(item_id, buyer_id)
  WHERE status IN ('pending','accepted');
CREATE INDEX idx_deals_seller ON item_deals(seller_id, status, created_at DESC);
CREATE INDEX idx_deals_buyer  ON item_deals(buyer_id, status, created_at DESC);

CREATE TABLE stories (
  id         TEXT PRIMARY KEY,
  author_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL,
  cover_key  TEXT,
  status     TEXT NOT NULL DEFAULT 'published',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_stories_feed ON stories(status, created_at DESC);

CREATE TABLE story_ratings (
  story_id   TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score      INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (story_id, user_id)
);

CREATE TABLE story_comments (
  id         TEXT PRIMARY KEY,
  story_id   TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id  TEXT REFERENCES story_comments(id) ON DELETE CASCADE,
  root_id    TEXT,
  depth      INTEGER NOT NULL DEFAULT 0,
  path       TEXT NOT NULL,
  content    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'visible',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_comments_feed ON story_comments(story_id, path);

CREATE TABLE figures (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  intro      TEXT NOT NULL,
  photo_key  TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  status     TEXT NOT NULL DEFAULT 'published',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_figures_feed ON figures(status, created_at DESC);

CREATE TABLE figure_reviews (
  id         TEXT PRIMARY KEY,
  figure_id  TEXT NOT NULL REFERENCES figures(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score      INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
  content    TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (figure_id, user_id)
);
CREATE INDEX idx_reviews_figure ON figure_reviews(figure_id, score DESC);

CREATE TABLE reports (
  id          TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'open',
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_reports_open ON reports(status, created_at DESC);
