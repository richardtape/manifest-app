# M280 — the load rehearsal's press on Going live (m280), its refusals while one runs (m281), and its line

*Written 2026-10-16 by `manifest-app-spare2` as **M280**, a small front-end follow-up job of the third coordinated run
([`2026-10-14-coordination-3.md`](./2026-10-14-coordination-3.md)), at `manifest-coord5`'s GO under Rich's words: **m280's words
approved** (2026-10-16 ~09:52, manifest `c3c25955`), his choice of (a), a small follow-up job (`d36249d0`). Built in the worktree
`manifest-app-m280`, branch `m280`, from our `7b15971`, against manifest `63bc12cd` (contract **1.10.0**, 79 operations, 149 codes;
the mock's load stage `7235b69`, the item `30aa352`, its day `3e4926a`). Mock mode only. **This is the job's Step 0**, written before
any code. The words are those of the 1100 adoption record's *Proposed for Rich*
([`../research/2026-10-15-contract-1100-adoption.md`](../research/2026-10-15-contract-1100-adoption.md)), built exactly as written and
`cmp`-checked against it; no other new words of ours.*

**The window, as it went.** Step 0 was written under B7's HOLD. At ~10:00 (Rich: Hatchery's work first today, manifest
`63bc12cd`) `manifest-coord5` allowed LIGHT work — an offline install, single Vitest files, typecheck and lint on our files, at
utility priority with at most four workers — so each task was proved file by file, red first, as it was written. A FREE window
10:19–10:30 (Hatchery's *"fine"*) ran the whole suite twice, the gates, the acceptance and the walk. B7's HOLD from 10:30:52: the
review's fixes were written as checkpoint commits (tests, then code), to be proved at the next FREE and squashed with the proven tree
unchanged (ORIENTATION §7).

## What it builds

- **m280** — Going live's *A test with everyone at once* row gets its press on the dry run's pattern: **[Run the test]**, stepped
  up, polled, passed or failed with **[Fix it]**.
- **m281** — `LOAD_REHEARSAL_RUNNING` on trying-out's press and on the dry run's press is said in Rich's words, never as a failure
  with a reference; `load_rehearsal.completed` is a line in *what happened*.
- **m282 — not built** (below, *Not built*): not small.

## The words, each where it goes

The record's words, word for word, **with curly apostrophes** (`manifest-coord5`'s ruling 1 on Step 0: the house convention for
words people read, m180; Rich approved words, not typography): each built string is `cmp`-equal to the record's once its `'` is
mapped to `’`.

| The approved string | Key | Drawn |
|---|---|---|
| *A test with everyone at once* | `goingLive.rows.loadRehearsal.name` (kept) | the row’s name |
| *you, about ten minutes* | `goingLive.owners.youAboutTen` (replaces the row’s *us, in minutes*) | the row’s owner, every state |
| *We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it until it ends.* | `goingLive.rows.loadRehearsal.yours` (replaces *said*) | unmet, a version on trying-out: needs you, with the press |
| **[Run the test]** | `goingLive.loadRehearsal.button` | the press |
| *Pretending to be your whole class arriving together. It takes about ten minutes.* | `goingLive.loadRehearsal.running` | working |
| *You can leave: it carries on.* | `goingLive.dryRun.leave` (the same string, approved for the dry run: one key) | under the working line |
| *Done. It kept up with your whole class arriving together.* | `goingLive.rows.loadRehearsal.met` | passed, and the item met |
| *It didn’t keep up with your whole class arriving together.* | `goingLive.loadRehearsal.failed` | failed, needs you |
| **[Fix it]** | `goingLive.dryRun.fixIt` (the same string) | under *failed* |
| *Another app’s test is running, and Manifest runs one at a time. Try again in about ten minutes. Nothing has changed.* | `goingLive.loadRehearsal.busy` | `LOAD_REHEARSAL_BUSY`: the offer again, with it |
| *It didn’t finish. Run it again.* | `goingLive.loadRehearsal.unfinished` | `abandoned`, `teardown_failed`: the offer again, with it |
| *A test with everyone at once is running on your trying-out address, so nothing new can go on it until it ends, in up to about ten minutes. Nothing has changed.* | `tryingOut.loadRunning` | trying-out’s press refused `LOAD_REHEARSAL_RUNNING` |
| *A test with everyone at once is running on your trying-out address. The dry run can start once it ends, in up to about ten minutes.* | `goingLive.dryRun.loadRunning` | the dry run’s press refused `LOAD_REHEARSAL_RUNNING` |
| *The test with everyone at once kept up* | `keeping.lines.loadRehearsalKeptUp` | *what happened*: `state: passed` |
| *The test with everyone at once didn’t keep up* | `keeping.lines.loadRehearsalDidntKeepUp`; and our server’s `LOAD_FIX_WORDS` | *what happened*: `state: failed`; the fix’s conversation (R6) |

## Rulings (ours, routine; each says what changing it costs)

1. **The row is read from the checklist item alone** (`loadRehearsalRow`, pure, beside the press in `going-live/load-rehearsal.tsx`,
   as `dryRunRow` is): `met` → *Done* with the passed sentence; `unmet` with a version on trying-out → *Needs you*, the press;
   `unmet` with none → *Not yet*, *"Once a version is on your trying-out address."* (S1: M3's, kept); `not_built` → as today
   (`rowsOf`'s blocking hold). Keyed on `state` and a candidate, never `why` (FE-9).
2. **A run under way is read from `listLoadRehearsals`** (a documented read; the console's own way), once when the press is
   offered: the newest `running` → *Working*, polled. Not from the item's `why` (FE-9) nor its `since` (the platform sets it for a
   run under way, but the contract does not say so). *Cost:* while a run is under way the Overview's and *Your apps*' band still
   reads Going live as needing them (the row is *Needs you* from the item alone) — **m283**, new.
3. **Polled at the run's own `pollAfterSeconds`** (`getLoadRehearsal`) until its `state` is not `running`; **no deadline of ours**
   (the platform ends every run — `abandoned` when it stops — and a give-up would need words); a read missed is the next one's; a
   `404` gives the offer back; signed out is the shell's.
4. **How it ended is held per app in the page's memory**, as the dry run's (`forgetLoadRehearsals`), for the version it ran on (m23):
   a reading naming another version gives way to the offer. **A run that ended while no page held it is not read back** (after a
   reload a failed run reads as the offer, so the press stays): reading it back would hold a version that failed with no way to run
   it again — a decision, **m284**, new, recorded unbuilt and put in *Proposed for Rich* (below; `manifest-coord5`'s ruling 4).
5. **The press's refusals:** `STEP_UP_REQUIRED` → the step-up card, back at `?then=load-rehearsal` with *"You're signed in again."*
   (approved); `LOAD_REHEARSAL_BUSY` → the offer and *busy*; `LOAD_REHEARSAL_RUNNING` → the run under way, followed (R2);
   `REHEARSAL_NO_CANDIDATE`, `LOAD_REHEARSAL_NOT_NEEDED` → the page reads again; **`REHEARSAL_RUNNING`** (the dry run's seconds) →
   the press's notice as any other refusal (`manifest-coord5`'s ruling 3), and a sentence for it in *Proposed for Rich*, unbuilt;
   anything else → `pressFailed`.
6. **[Fix it] is a fix of its own on our server**, as the dry run's: `{ fix: { loadRehearsal: { loadRehearsalId, reason } } }`,
   **the platform's `reason` given to the agent** (Rich's words), held to one line of at most 500 characters and never shown to the
   person; found again at `GET /api/apps/:projectId/load-rehearsals/:loadRehearsalId/conversation`; on the trying-out address
   (`environment: 'staging'`), with no incident. **Its conversation's title and words, and its token's name, are the approved line
   *"The test with everyone at once didn't keep up"***, as the dry run's are its line (`DRY_RUN_FIX_WORDS` is *"The dry run didn't
   sign anyone in"*): an approved string in a second place, **ruled OK by `manifest-coord5`** (ruling 2: no new words). The lead's view says what
   ran and the reason (prompt text, never shown).
7. **The line:** `load_rehearsal.completed` with `state: 'passed'` → *kept up*, `'failed'` → *didn't keep up*; `teardown_failed` and
   `abandoned` are no line (not judged, never counted; no approved words). **No email** (one would be new words): `emails.ts`'s
   `default`, held by a test.
8. **m281's refusals:** trying-out's press (`put.tsx`) refused `LOAD_REHEARSAL_RUNNING` → the offer, with its sentence as a status,
   no reference, no problem reported; the dry run's press → the offer with its sentence. *Start it again*'s deploy
   (`start-again.tsx`) is not in the approved words: unchanged.

## The tasks (test-first; each its own commit)

1. **The row and the press** (R1–R5): `platform/api.ts` (`runLoadRehearsal`, `getLoadRehearsal`, `listLoadRehearsals`),
   `going-live/load-rehearsal.tsx` (new), `checklist.ts`, `going-live.tsx`, `router.ts` (`then: 'load-rehearsal'`), `words.ts`.
2. **[Fix it]** (R6): server `api/progress.ts`, `api/piece-state.ts`, `api/apps.ts`, `store/conversations.ts`, `store/db.ts`,
   `build/round.ts`, `agents/lead.ts`; web `ours/api.ts` (`fixForLoadRehearsal`) and the fakes that build an `Ours`.
3. **m281's refusals** (R8): `trying-out/put.tsx`, `going-live/dry-run.tsx`, `words.ts`.
4. **The line** (R7): `keeping/happenings.ts`, `api/progress.ts` (`Happening`), `screens/keeping/lines.ts`, `words.ts`.
5. **The records**: this plan's *What was built*; `minors.md` (m280, m281 closed; m282 kept, with why; m283, m284); the lines for
   `manifest-coord5` to apply (ORIENTATION, roadmap).
6. **A fresh read-only review** (a subagent; no tests), its findings fixed test-first; then, in the coordinator's window: each
   checkpoint red-first, targeted Vitest, `pnpm typecheck`, `pnpm test` twice, `pnpm lint`, prettier on our files; squash. **The
   acceptance in mock mode only under a grant** ("7105 is yours"): the seven and `check-clocks.sh`, and a walk of the press at 1440
   and 375 with the mock at `MANIFEST_MOCK_LOAD=passed`, then `=failed`, and `MANIFEST_MOCK_STEP_UP=1`.

## Proposed for Rich (ours; unbuilt)

- **`REHEARSAL_RUNNING` on [Run the test]** (the dry run running when the test is pressed; built as the generic notice, *"We
  couldn't do that just now. Nothing is lost."* with a reference): *"A dry run is running for this app. The test can start once it
  ends, in a moment. Nothing has changed."* — the counterpart of the approved *"… The dry run can start once it ends, in up to about
  ten minutes."* (the dry run takes seconds: S1: M4).
- **m284 — a run that ended while no page held it, after a reload.** (a) **As built**: the end is held in the page's memory only;
  after a reload a failed run reads as the offer (*Needs you*, [Run the test]), what it saw gone until it is run again. (b) **Read the
  newest run of the version on trying-out back** (`listLoadRehearsals`, already read for a run under way): `failed` → *"It didn’t
  keep up with your whole class arriving together."* with [Fix it] **and** [Run the test] beside it; `abandoned`/`teardown_failed` →
  *"It didn’t finish. Run it again."* with the press; `passed` is the item met. (c) As (b), with [Fix it] alone (the dry run's
  failed state): a version that failed can only be fixed, never run again as it is. **We recommend (b)**: unlike the dry run (FE-43),
  the platform keeps every run, so what it saw survives a reload; and a run can fail for a reason outside the app (the platform's
  own sitting 6 found a false fail, never a false pass), so running it again must stay possible. No new words; one state with two
  presses. **Within the page too** (the review's M3): a run that didn't keep up offers [Fix it] alone until a reload or a new
  version, so when a fix changes nothing — a false fail: the platform's `failed` also covers a load it could not measure, and
  production's shape that could not start — [Fix it] only reopens the same conversation. (b) mends both. Telling a run that
  measured nothing apart from one that didn't keep up would need words of its own: his call.
- **m285 — a launched app whose audience was raised past its passed run** (the review's I1; `manifest-coord5`'s ruling: (1)). The
  item stays blocking after launch, so every new version waits on a run; the Overview's *Waiting to reach your students* draws the
  row *Needs you* · *"We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it
  until it ends."* · *you, about ten minutes* with nothing to press (before M280: *Not yet* · *us, in minutes*, also with nothing
  to press), and Going live draws no rows once an app is live. (1) **As built** (the coordinator's choice: rare — only an audience
  raised after launch; a large course could never launch before 1.10.0). (2) **The press on that panel too**, as F5b draws the
  sign-off's there: no new words; `LoadRehearsal` takes a `returnTo` and the Overview reads `?then=load-rehearsal` (the router's
  Overview list, the panel's `back`); panel tests; a second walk. About an hour.

## Not built, and why

- **m282** (the Preview's trying-out tab reads the run's own deploys as *"The last attempt: Under way"*): not small. The Preview
  would need a fourth read (`listLoadRehearsals`, answered in every Preview test's fakes), the run's deploys told apart by its
  window (its `granted.instanceIds` names only the set serving at the load's start, not the deploy that gives staging its shape
  back), and a sentence saying a test is running there — new words. Stays open, with this note.
- An email when a run ends (new words); a line for `teardown_failed`/`abandoned` (none approved).
- **m283** (the band reads Going live as needing them while a run is under way: R2's cost) and **m285** (above): minors, unbuilt.
- *Start it again*'s deploy refused `LOAD_REHEARSAL_RUNNING` (R8): no approved words; unchanged.

## What was built

Built in the order 2, 1, 3, 4: the page's press imports the fix's types from `@manifest-app/server/progress`.

- **`8da4036` — [Fix it] on our server** (R6): `{ fix: { loadRehearsal: { loadRehearsalId, reason } } }` (`loadRehearsalOf`:
  exactly two keys, a UUID, the reason trimmed, one line, at most 500), `LOAD_FIX_WORDS` (the approved line, the coordinator's
  ruling 2), `store.fixForLoadRehearsal` and `GET /api/apps/:projectId/load-rehearsals/:id/conversation`; the piece on the trying-out
  address with no incident; the round hands the lead the reason alone, and the lead is told what ran and where to look. The page's
  client `fixForLoadRehearsal`; every `Ours` fake answers it.
- **`c7a50dd` — the row and the press** (R1–R5): `going-live/load-rehearsal.tsx` (`loadRehearsalRow`, `LoadRehearsal`,
  `forgetLoadRehearsals`, `LOAD_POLL_S`), `checklist.ts`, `going-live.tsx`, `router.ts` (`then: 'load-rehearsal'`),
  `platform/api.ts` (`runLoadRehearsal`, `getLoadRehearsal`, `listLoadRehearsals`), `words.ts` (`owners.us` and
  `rows.loadRehearsal.said` gone, unused); every `Platform` fake answers the three.
- **`8abcef9` — m281's refusals** (R8): trying-out's press and the dry run's, each said as a status, no reference, nothing
  reported.
- **`830b1c0` — the line** (R7): `load_rehearsal.completed`, judged, in *what happened*; no line for one that could not finish, and
  no email (both held by tests).
- **`9452cd5` — the review's fixes** (M1, M2, M4, M6, M7), written under B7's HOLD as `2442c40` (tests) and `4c2def9` (code):
  [Fix it]'s reason as one plain line whatever it holds (`/[\s\p{Cc}]+/gu`), *"no reason was recorded"* for the agent when none,
  our server refusing U+2028/U+2029 too; read at most once a second whatever `pollAfterSeconds` asks; a failed list read after
  `LOAD_REHEARSAL_RUNNING` given the generic notice, and a forgotten page hearing nothing; `launch-actions.test.ts` and
  `check-going-live.sh` naming `runLoadRehearsal`; [Fix it] refused, tested. **Proved in a FREE gap (10:41–10:43):** its three test files 175/175, prettier unchanged,
  web and server typecheck and eslint on its five files clean, `pnpm test` twice **3939 tests in 128 files**, both clean (23.1 s,
  21.5 s); squashed with the tree unchanged (`git diff 4c2def9 9452cd5` empty). **Red first, at the next FREE (14:52–14:56):** a
  first try in the gap hung — against the old code the `pollAfterSeconds` 0 test is an endless fake-timer loop (`setInterval` 0,
  which Vitest's own timeout cannot interrupt: ORIENTATION §7's *"a negative control can hang"*) — and was stopped, the files
  restored. Then each new test against `830b1c0`'s code, one at a time, in its own process group killed whole after 90 s (never a
  `pkill`: another session's Vitest ran beside it): **six red** — the `pollAfterSeconds` 0 test by its hang, the reason's two,
  the run that can't be read, the forgotten page, our server's line separator — and **two green by design** (the honest 7-s test
  and [Fix it] refused), **each red under its control** (the run's value ignored; a refused fix said nothing); the code restored,
  no diff to `HEAD`. **The press's walk again** (M2 and M4 touch its path), on a fresh `.data`: passed **14/14** at 1440 and 375,
  failed **17/17** at 1440 and 375; our server's log clean; kept as `app-m280-walk2.sqlite`; 7105 and 7102 given back from the
  main checkout, no switches, read back (14:57).

**Words:** the record's sixteen, built with curly apostrophes, and the fix's title and `LOAD_FIX_WORDS` (the approved line): all
eighteen `cmp`-equal to the record once its `'` is mapped to `’` (a `tsx` script reading `words.ts` and `apps.ts`). No other new
words of ours.

**Proved, task by task under LIGHT** (single Vitest files, red first): the fix 18 red, then 522/522 across its seven files; the press
9 red and its two new files unresolvable, then green (Going live's five files 131/131); m281 2 red; the line 4 red. Typecheck of
the server, the web and the root clean at each task; eslint on the branch's 48 files clean. **Negative controls, sixteen**, each red
on its own test, each file restored `cmp`-equal: the press ten (the reason sent raw; a fixed 5-s poll; no look for a run under way;
BUSY as any refusal; RUNNING as any refusal; an unfinished run read as passed; a 404 read on; a missed read giving up; the step-up
back to the dry run; m23's gate removed), m281's three, the line's three.

**Gates (FREE, 10:19–10:21):** `pnpm test` twice, **3932 tests in 128 files**, both clean (29.9 s and 21.4 s at utility, four
workers); `pnpm lint`, `pnpm format:check`, `pnpm typecheck` clean.

**The acceptance in mock mode** (`manifest-coord5`'s *"7105 is yours, and 7102 with it"*; main's trees stopped by pid; the
worktree's `pnpm mock` and `pnpm dev:mock` on a fresh `.data`, 10:21–10:30): **seeing 8/8, going-live 8/8, slice 8/8, describing
18/18, building 12/12, together 10 + 14, keeping 8 + 12**; the mock at `drafted` with its request log, **`check-clocks.sh` 9/9**; our
server's log held no `FOREIGN KEY` or `INTERNAL`. **The walk of the press** (`walk-m280.mjs` in the session's scratchpad, a fresh
mock per run since it keeps one run, `MANIFEST_MOCK_STEP_UP=1`): `MANIFEST_MOCK_LOAD=passed` **14/14** at 1440 and **14/14** at 375,
`=failed` **17/17** and **17/17** — offered; the step-up card in place, back with *"You’re signed in again."* and the `?then` gone;
working, said as a status; passed after two reads 10 s apart, or didn't keep up with [Fix it], which opened the fix our server keeps
for that run (found again by the run's id), titled with Rich's line; the platform's reason never on the page; every state fits, and
no machinery. Its control (the press removed from the row) red. **Not walkable in mock mode:** m281's refusals (this stage offers no
dry run, and the mock's trying-out is always *"already there"*) and the history line (the mock streams no
`load_rehearsal.completed`): their tests alone. Kept as main's `packages/server/.data/app-m280-acceptance.sqlite`. 7105 and 7102
given back from the main checkout, no switches, read back (10:30).

## The review

A fresh read-only review (a subagent of this session; no tests) of `ecee8b6..830b1c0`: **no Critical**. It checked the words byte for
byte, the dry run's pattern line by line, the polling and page memory (`held`, `looked`, `mine()`: a press during the mount-time read,
an in-flight read after a forget, StrictMode, unmount and remount), the refusals against the operation's declared codes, the server's
validation and SQL, and that the reason never reaches the person. **Important — I1:** a launched app whose audience was raised past its
passed run reads *Needs you* with nothing to press on the Overview's panel — **m285**, ruled (1) by `manifest-coord5` (above).
**Minor:** M1 (a reason holding control characters, or none, refused by our server on every press), M2 (the poll test passed with the
run's value ignored, and a `pollAfterSeconds` of 0 would poll in a loop), M4 (a failed list read after `LOAD_REHEARSAL_RUNNING` said
nothing; no stale guard there), M6 (the guards did not name the operation), M7 ([Fix it] refused untested) — **fixed** (above); M3 —
**m284 widened** (above); M5 (a failed mount-time read is never retried: harmless, a press then follows the run) — left; M8 — these
records.
