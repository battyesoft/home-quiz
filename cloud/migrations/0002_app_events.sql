-- App event log table
-- Written by the Flutter app and web client via POST /api/events.
-- Queryable by Kiro via GET /api/events for remote debugging.
CREATE TABLE IF NOT EXISTS app_events (
  id          TEXT PRIMARY KEY,
  ts          TEXT NOT NULL DEFAULT (datetime('now')),
  source      TEXT NOT NULL,  -- 'flutter' | 'web'
  level       TEXT NOT NULL,  -- 'info' | 'warn' | 'error'
  event       TEXT NOT NULL,  -- e.g. 'phase_change', 'ws_error', 'flutter_error'
  game_pin    TEXT,
  player_name TEXT,
  data        TEXT            -- JSON blob for extra context
);
CREATE INDEX IF NOT EXISTS app_events_ts  ON app_events(ts DESC);
CREATE INDEX IF NOT EXISTS app_events_lvl ON app_events(level, ts DESC);
