CREATE TABLE IF NOT EXISTS players (
  shard TEXT, player TEXT, summoner TEXT, nickname TEXT, status TEXT,
  skipped INTEGER, updated_at TEXT, PRIMARY KEY (shard, player)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS matches (
  shard TEXT, id TEXT, started_at BIGINT, duration INTEGER, queue INTEGER,
  PRIMARY KEY (shard, id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS results (
  shard TEXT, player TEXT, match_id TEXT, champion INTEGER, win INTEGER,
  kills INTEGER, deaths INTEGER, assists INTEGER, PRIMARY KEY (shard, player, match_id),
  FOREIGN KEY (shard, player) REFERENCES players (shard, player),
  FOREIGN KEY (shard, match_id) REFERENCES matches (shard, id)
);
CREATE TABLE IF NOT EXISTS match_winners (
  shard TEXT NOT NULL,
  match_id TEXT NOT NULL,
  team_id INTEGER NOT NULL CHECK (team_id IN (100, 200)),
  PRIMARY KEY (shard, match_id),
  FOREIGN KEY (shard, match_id) REFERENCES matches (shard, id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS results_match_win ON results (shard, match_id, win);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS matches_recent ON matches (started_at DESC, id DESC, shard);
CREATE TABLE IF NOT EXISTS access_visitors (
  riot_key TEXT NOT NULL PRIMARY KEY,
  riot_id TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_replays (
  shard TEXT NOT NULL,
  match_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (shard, match_id),
  FOREIGN KEY (shard, match_id) REFERENCES matches (shard, id)
);

CREATE TABLE IF NOT EXISTS replay_notes (
  shard TEXT NOT NULL,
  match_id TEXT NOT NULL,
  clip_id TEXT NOT NULL,
  author TEXT NOT NULL,
  note TEXT NOT NULL,
  PRIMARY KEY (shard, match_id, clip_id),
  FOREIGN KEY (shard, match_id) REFERENCES match_replays (shard, match_id)
);
