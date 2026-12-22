'use strict';

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'quiz.db');

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initSchema(db);
  }
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS quizzes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT    NOT NULL,
      description TEXT    DEFAULT '',
      created_at  TEXT    DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id       INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      text          TEXT    NOT NULL DEFAULT '',
      image_url     TEXT    DEFAULT '',
      video_url     TEXT    DEFAULT '',
      music_url     TEXT    DEFAULT '',
      music_start_time INTEGER DEFAULT 0,
      time_limit    INTEGER DEFAULT 20,
      order_index   INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS options (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      text        TEXT    NOT NULL DEFAULT '',
      is_correct  INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS games (
      id                      TEXT    PRIMARY KEY,
      pin                     TEXT    UNIQUE NOT NULL,
      quiz_id                 INTEGER NOT NULL REFERENCES quizzes(id),
      state                   TEXT    DEFAULT 'waiting',
      current_question_index  INTEGER DEFAULT -1,
      host_socket_id          TEXT    DEFAULT '',
      created_at              TEXT    DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS players (
      id           TEXT    PRIMARY KEY,
      game_id      TEXT    NOT NULL REFERENCES games(id),
      name         TEXT    NOT NULL,
      socket_id    TEXT    DEFAULT '',
      total_points INTEGER DEFAULT 0,
      avatar       TEXT    DEFAULT '\uD83E\uDD81'
    );

    CREATE TABLE IF NOT EXISTS answers (
      id             TEXT    PRIMARY KEY,
      game_id        TEXT    NOT NULL,
      player_id      TEXT    NOT NULL,
      question_index INTEGER NOT NULL,
      option_index   INTEGER NOT NULL,
      points         INTEGER DEFAULT 0,
      answered_at    TEXT    DEFAULT (datetime('now'))
    );
  `);

  // Migration: add avatar column if the DB was created before the avatar feature.
  // ALTER TABLE ADD COLUMN fails when the column already exists, so we swallow that.
  try {
    db.exec("ALTER TABLE players ADD COLUMN avatar TEXT DEFAULT '\uD83E\uDD81'");
  } catch (_) { /* column already present */ }

  // Migration: add music_url column if DB was created before the music feature.
  try {
    db.exec("ALTER TABLE questions ADD COLUMN music_url TEXT DEFAULT ''");
  } catch (_) { /* column already present */ }

  try {
    db.exec("ALTER TABLE questions ADD COLUMN music_start_time INTEGER DEFAULT 0");
  } catch (_) { /* column already present */ }

  // Migration: add progressive_reveal column.
  try {
    db.exec("ALTER TABLE questions ADD COLUMN progressive_reveal INTEGER DEFAULT 0");
  } catch (_) { /* column already present */ }

  // Migration: add question_order column for shuffled game support.
  try {
    db.exec("ALTER TABLE games ADD COLUMN question_order TEXT DEFAULT NULL");
  } catch (_) { /* column already present */ }

  // Migration: add showing_leaderboard for mid-game reconnect phase tracking.
  try {
    db.exec("ALTER TABLE games ADD COLUMN showing_leaderboard INTEGER DEFAULT 0");
  } catch (_) { /* column already present */ }
}

module.exports = { getDb };

/** Close and discard the current DB handle. The next getDb() call opens a fresh one.
 *  Used in tests to get a clean in-memory database between suites. */
function resetDb() {
  if (db) {
    try { db.close(); } catch (_) { /* ignore */ }
    db = null;
  }
}

module.exports = { getDb, resetDb };
