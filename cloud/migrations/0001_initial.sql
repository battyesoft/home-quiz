-- Home Quiz D1 schema
-- Intentionally close to the existing SQLite schema for easy migration.

CREATE TABLE IF NOT EXISTS quizzes (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id               TEXT PRIMARY KEY,
  quiz_id          TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  text             TEXT NOT NULL,
  image_url        TEXT NOT NULL DEFAULT '',
  video_url        TEXT NOT NULL DEFAULT '',
  music_url        TEXT NOT NULL DEFAULT '',
  music_start_time INTEGER NOT NULL DEFAULT 0,
  progressive_reveal INTEGER NOT NULL DEFAULT 0,
  time_limit       INTEGER NOT NULL DEFAULT 20,
  order_index      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS options (
  id          TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  is_correct  INTEGER NOT NULL DEFAULT 0
);

-- Completed games (written by the DO at game end for history / analytics)
CREATE TABLE IF NOT EXISTS game_results (
  id          TEXT PRIMARY KEY,
  quiz_id     TEXT NOT NULL,
  pin         TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  ended_at    TEXT NOT NULL DEFAULT (datetime('now')),
  player_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS player_results (
  id              TEXT PRIMARY KEY,
  game_result_id  TEXT NOT NULL REFERENCES game_results(id) ON DELETE CASCADE,
  player_name     TEXT NOT NULL,
  avatar          TEXT NOT NULL DEFAULT '',
  total_points    INTEGER NOT NULL DEFAULT 0,
  rank            INTEGER NOT NULL DEFAULT 0
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_questions_quiz    ON questions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_options_question  ON options(question_id);
CREATE INDEX IF NOT EXISTS idx_results_quiz      ON game_results(quiz_id);
CREATE INDEX IF NOT EXISTS idx_player_results    ON player_results(game_result_id);
