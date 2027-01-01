-- OUR SERVER'S STORAGE (Decision 2). Applied at every start, so every statement is idempotent. An existing
-- table keeps the definition it was made with: migrate.ts brings an older file up to this one (F3 Decision 12).
-- Decision 1: no credential is ever a column here. A conversation's token and a model key live
-- in memory only; db.test.ts and conversations.test.ts dump every table to hold it.
-- THE ONE EXCEPTION IS F6's D2 (Rich): `watch_tokens.sealed`, a Keeping watch token sealed with
-- AES-256-GCM, whose key is never in this file or beside it (keeping/seal.ts). Never in the clear.

create table if not exists persons (
  id text primary key,                 -- Me.id, from getMe (FE-2)
  display_name text not null,
  seen_at text not null,
  email text,                          -- F6: Me.email, for "your work is waiting"; an address is not a credential
  here_at text,                        -- F6 Decision 7: the last page load we heard of
  last_here text                       -- F6 Decision 7: when their previous visit ended
);

create table if not exists conversations (
  id text primary key,
  person_id text not null references persons (id),
  project_id text,                     -- null until moment 4 makes the project
  title text not null,
  state text not null check (state in (
    'describing', 'questions', 'stories', 'naming', 'making', 'planning', 'plan-ready', 'choosing', 'agreed',
    'building', 'built', 'paused', 'failed', 'waiting', 'set-aside'
  )),
  description text not null,           -- the person's own words, verbatim
  created_at text not null,
  updated_at text not null,
  waiting_since text                   -- F4 Decision 5: its place in the app's line; null unless waiting
);
create index if not exists conversations_by_person on conversations (person_id);
create index if not exists conversations_by_project on conversations (project_id, state);

create table if not exists messages (
  conversation_id text not null references conversations (id),
  seq integer not null,
  sender text not null check (sender in ('person', 'we')),
  body text not null,                  -- our structured JSON, never a model's free text
  at text not null,
  primary key (conversation_id, seq)
);

create table if not exists plans (
  conversation_id text not null references conversations (id),
  version integer not null,
  body text not null,
  at text not null,
  written_by text,                     -- 'smaller' when the smaller model wrote it, our usual one unreachable; else null
  primary key (conversation_id, version)
);

-- Decision 11: what a person was shown a support reference for. Never a platform message.
create table if not exists problems (
  reference text primary key,          -- 'XXXX-XXXX'
  code text not null,
  at text not null,
  place text not null check (place in ('server', 'browser')),
  operation text,
  status integer,
  person_id text,
  conversation_id text,
  platform_request_id text,            -- FE-30: null until the platform answers one
  reason text                          -- why a model's answer was refused, in our words; null otherwise
);

-- F3 Decision 10: a round's run, saved after every move, so it pauses and resumes. An agent session is
-- kept by its id, NEVER its key. `last` is the lead's last move and what it was told.
create table if not exists runs (
  id text primary key,
  conversation_id text not null references conversations (id),
  round integer not null,
  step text not null,
  moves integer not null,              -- in this step
  tries text not null,                 -- JSON: each kind of try's count (Decision 7)
  status text not null check (status in (
    'working', 'paused', 'needs-you', 'stopped', 'interrupted', 'done'
  )),
  session_ids text not null,           -- JSON: the agent sessions' ids
  model text,
  last text,                           -- JSON { kind, report }
  same_refusal text,                   -- JSON { reason, count }
  created_at text not null,
  updated_at text not null,
  detail text,                         -- JSON: the round's own facts (F3 Task 8); null before version 3
  builder text not null default 'ours', -- who writes the app in it, from its start to its end (version 16)
  place text                           -- the builder's own: where it works; null for ours
);
create index if not exists runs_by_conversation on runs (conversation_id, round);

-- F3 Decision 10: what happened in a run, never what was said: no prompt's text, no file's content, and
-- nothing shaped like a credential (the store refuses one).
create table if not exists trace (
  run_id text not null,                -- a run's id; or, for work with no run (the plan), its conversation's
  seq integer not null,
  at text not null,
  entry text not null,                 -- JSON: a model call, a move and its guard's verdict, a platform call
  primary key (run_id, seq)
);

-- F3 Decision 10: each question a round asked, its default, and its answer. A SECRET'S ANSWER IS NEVER STORED:
-- it goes to the sandbox (setAppSecret) and is dropped, so a secret's row says only that it was answered.
create table if not exists questions (
  id text primary key,
  run_id text not null,
  conversation_id text not null references conversations (id),
  ask text not null,
  fallback text,                       -- the default the work went on with; null when it waits
  secret text,                         -- the name the app reads it by; null for a question in words
  answer text,                         -- a default until they answer; never a secret's
  answered_at text,
  asked_at text not null
);
create index if not exists questions_by_run on questions (run_id, asked_at);

-- F6 Decision 3: the apps the keeper watches, and their members, kept: an archived app has no
-- token to ask with, and its history must still answer its members after a restart.
create table if not exists apps (
  project_id text primary key,
  name text not null,
  slug text not null,
  state text not null check (state in ('active', 'archived')),
  launched_at text,
  students_url text,                   -- production's Environment.url; null before a deploy
  read_at text not null
);
create table if not exists members (
  project_id text not null,
  user_id text not null,
  role text not null check (role in ('owner', 'collaborator')),
  display_name text not null,
  email text not null,                 -- an address is not a credential
  primary key (project_id, user_id)
);

-- MINORS m97 (version 10): EVERY PERSON EVER KEPT AS A MEMBER OF AN APP, BY THEIR NEWEST NAME, so the
-- history still names someone after they are taken off it ("Alice took Bob off it").
create table if not exists member_names (
  project_id text not null,
  user_id text not null,
  display_name text not null,
  primary key (project_id, user_id)
);

-- D2: THE ONE CREDENTIAL AT REST, SEALED (AES-256-GCM); its key is never in .data/.
create table if not exists watch_tokens (
  project_id text primary key,
  token_id text not null,
  sealed text not null,
  expires_at text not null,
  minted_by text not null,
  minted_at text not null
);

-- What the keeper saw, as the platform sent it, and its own outages and gaps (F6 Decision 1).
-- `actor` (version 8): who acted, as the platform sent it (JSON, `null` included); SQL null for ours
-- and for an event kept before.
create table if not exists history (
  id text primary key,
  project_id text not null,
  at text not null,
  type text not null,
  detail text not null,
  actor text
);
create index if not exists history_by_project on history (project_id, at);

-- D3: one email per happening and recipient.
create table if not exists emails (
  kind text not null check (kind in ('trouble', 'waiting', 'over', 'people')),
  happening text not null,             -- starts with its project id: '<projectId>:<what>'
  recipient text not null,             -- the address
  subject text not null,               -- kept, so a restart can finish what it claimed (Review Focus 1)
  body text not null,
  state text not null check (state in ('sending', 'sent', 'failed')),
  tries integer not null,
  at text not null,
  primary key (kind, happening, recipient)
);

-- F6b (sitting 5, the review's I2): EVERY WATCH TOKEN WE WERE HANDED, BY ITS ID ALONE, never the token:
-- *Agents* calls it ours until it expires, after a newer one replaces it in watch_tokens (one minted by
-- another member is left to expire, and a revoke can fail).
create table if not exists watched (
  token_id text primary key,
  project_id text not null,
  expires_at text not null,
  noted_at text not null
);

-- F6b D5: THE IDS OF THE TOKENS OUR PAGE MINTS, never a secret: *Agents* tells ours from theirs by them (who
-- made each is the platform's Token.mintedBy, FE-49; `person_id` is who handed it over, forgotten at a removal).
-- F6's watch keeps its own id in watch_tokens. `name` is the token's own name, as minted (the keeper's email
-- names an agent by it); an expiry only when the page said one (read by nothing since FE-53: a question waits
-- until its own event says, A4).
create table if not exists minted (
  token_id text primary key,
  project_id text not null,
  person_id text not null references persons (id),
  purpose text not null check (purpose in ('conversation', 'privacy', 'agent')),
  conversation_id text references conversations (id),
  name text,
  expires_at text,
  minted_at text not null
);
create index if not exists minted_by_project on minted (project_id);

-- F5b Task 5 (version 9): THE PRIVACY ASSESSMENT'S ANSWERS, OUR WORK IN PROGRESS (the design's §4): each gap of
-- a draft (the draft's `generated_at`, the gap's id as `key`, its place in the draft), our agent's suggestion
-- (`suggested_at` once it answered for the draft), and the person's answer as they type it, until the platform
-- keeps what they send (FE-46). Never a credential: the agent's token and its session's key are held for its
-- request alone.
create table if not exists assessment_answers (
  project_id text not null,
  generated_at text not null,
  key text not null,
  position integer not null,
  section text not null,
  ask text not null,
  suggested text,
  suggested_at text,
  answer text,
  edited_by text references persons (id),
  updated_at text not null,
  primary key (project_id, generated_at, key)
);

-- THE SLOWER MODEL (version 13): our usual model not answering, while it lasts, so a restart emails the
-- Manifest team no second time (keeping/model-watch.ts). One row at most: a model's name and times, never an
-- app's, a person's, or the team's address.
create table if not exists model_outage (
  id integer primary key check (id = 1),
  model text not null,
  since text not null,
  smaller_since text,                  -- since when the smaller model answers every call; null while nobody does
  emailed_at text,                     -- claimed before it is sent; null: not yet, or it never went
  sending integer not null check (sending in (0, 1))
);

-- WHOSE CONTAINERS ARE WHOSE (version 17): this store's own id, made once and kept with it. One row. Two of our
-- servers on one laptop each clear only what has their store's id.
create table if not exists own (
  only integer primary key check (only = 1),
  id text not null
);

-- THE MOCK-UPS (version 18): one drawing a conversation at most, with what it takes to go on after a restart. Its model
-- sessions are kept by their ids and what each spent, never a key. `work` is our own name for its room, never the
-- platform's id of one; `has_room`: there may be one still. JSON: `ideas`, `sessions` (each design's conversation), `money`,
-- and `rest` (store/drawings.ts says what).
create table if not exists drawings (
  conversation_id text primary key references conversations (id),
  work text not null,
  status text not null check (status in (
    'waiting-for-plan', 'drawing', 'line', 'away', 'interrupted', 'done', 'failed', 'stopped'
  )),
  ideas text,
  sessions text not null,
  money text not null,
  redraws integer not null,            -- of theirs, drawn or under way
  begun_again integer not null check (begun_again in (0, 1)),
  plan_version integer,                -- the plan its ideas came from; null when there was none yet
  chosen text,
  plan_changed integer not null check (plan_changed in (0, 1)),
  has_room integer not null check (has_room in (0, 1)),
  ready_made integer not null check (ready_made in (0, 1)), -- mock mode's own, never shown in any other
  rest text not null,
  asked_at text not null,
  first_at text,
  last_at text
);

-- Each design that is whole. `files`: what it was made from, gzipped JSON, for a redraw and for the build. A stranger's: never
-- shown. It stands last: it may be 8 MiB, and SQLite reads through a row's large value to get at what is after it.
create table if not exists mockups (
  conversation_id text not null references conversations (id),
  id text not null,
  design text not null,                -- JSON: its name, what it says of itself, how it is organised, its look
  pages text not null,                 -- JSON: its own pages, in their order
  drawn_from text,
  words text,                          -- theirs, for a redraw
  plan_version integer,
  at text not null,
  files blob not null,
  primary key (conversation_id, id)
);
-- As `cleanPage` left them, gzipped: most of each is one stylesheet.
create table if not exists mockup_pages (
  conversation_id text not null,
  mockup_id text not null,
  position integer not null,
  key text not null,
  size text not null check (size in ('laptop', 'phone')),
  html blob not null,
  primary key (conversation_id, mockup_id, key, size),
  foreign key (conversation_id, mockup_id) references mockups (conversation_id, id) on delete cascade
);
