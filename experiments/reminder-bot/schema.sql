CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY, thread TEXT NOT NULL UNIQUE, card TEXT,   -- card: the bot's message with the buttons
  title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', name TEXT,  -- name: the post title as it is in Discord
  owner TEXT NOT NULL, owner_name TEXT NOT NULL, creator TEXT NOT NULL, checker TEXT, team TEXT,
  due INTEGER NOT NULL, fixed INTEGER NOT NULL DEFAULT 0, moves INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'todo',       -- todo, doing, waiting, check, done, cancelled
  waiting_on TEXT, note TEXT,
  clock INTEGER NOT NULL,                    -- silence is counted from here
  heard INTEGER,                             -- last time the person we need wrote in the post
  nag INTEGER NOT NULL DEFAULT 0,            -- 0 nobody, 1 asked them, 2 told someone else
  nag_day INTEGER, stage INTEGER NOT NULL DEFAULT 0,
  snooze INTEGER, daily INTEGER NOT NULL DEFAULT 0, nudge TEXT,  -- nudge: the last reminder, deleted once it's old
  dirty INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, closed INTEGER,
  people TEXT NOT NULL DEFAULT '[]',         -- everyone on it, owner first: [{id, name, done}]
  solo INTEGER NOT NULL DEFAULT 0,           -- 1: each person does their own, and it closes when all have
  repeat TEXT                                -- the repeating task this came from
);
CREATE INDEX IF NOT EXISTS posts_status ON posts(status);
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, away INTEGER, last_ping INTEGER, gone INTEGER NOT NULL DEFAULT 0, team TEXT);
CREATE TABLE IF NOT EXISTS leads (team TEXT PRIMARY KEY, lead TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS seen (thread TEXT PRIMARY KEY);   -- handmade posts the bot already asked about
CREATE TABLE IF NOT EXISTS repeats (id TEXT PRIMARY KEY, every TEXT NOT NULL, next INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
