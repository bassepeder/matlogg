-- Tables for /share and Claude's connector.
CREATE TABLE IF NOT EXISTS share_feeds (feed TEXT PRIMARY KEY, write_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS share_days (feed TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (feed, date));
CREATE TABLE IF NOT EXISTS connectors (token_hash TEXT PRIMARY KEY, created INTEGER NOT NULL, recipes TEXT, foods TEXT);
CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL);
