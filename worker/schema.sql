-- Tables for /share. Keep in step with SHARE_SCHEMA in worker.ts.
CREATE TABLE IF NOT EXISTS share_feeds (feed TEXT PRIMARY KEY, write_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS share_days (feed TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (feed, date));
