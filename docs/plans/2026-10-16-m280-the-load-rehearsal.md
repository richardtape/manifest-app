# M280 — the load rehearsal's press on Going live (m280), its refusals while one runs (m281), and its line

*Written 2026-10-16 by `manifest-app-spare2` as **M280**, a small front-end follow-up job of the third coordinated run
([`2026-10-14-coordination-3.md`](./2026-10-14-coordination-3.md)), at `manifest-coord5`'s GO under Rich's words: **m280's words
approved** (2026-10-16 ~09:52, manifest `c3c25955`), his choice of (a), a small follow-up job (`d36249d0`). Built in the worktree
`manifest-app-m280`, branch `m280`, from our `7b15971`, against manifest `63bc12cd` (contract **1.10.0**, 79 operations, 149 codes;
the mock's load stage `7235b69`, the item `30aa352`, its day `3e4926a`). Mock mode only. **This is the job's Step 0**, written before
any code. The words are those of the 1100 adoption record's *Proposed for Rich*
([`../research/2026-10-15-contract-1100-adoption.md`](../research/2026-10-15-contract-1100-adoption.md)), built exactly as written and
`cmp`-checked against it; no other new words of ours.*

**The window.** Written under HOLD and then Hatchery's day (Rich, manifest `63bc12cd`): no Vitest, typecheck, lint, build or install
until `manifest-coord5` gives a window. Tests and code land as checkpoint commits (tests, then code, per task); in the window each
checkpoint is run red-first, then the gates, then squashed into the tasks' commits with the proven tree unchanged (ORIENTATION §7).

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
  presses.

## Not built, and why

- **m282** (the Preview's trying-out tab reads the run's own deploys as *"The last attempt: Under way"*): not small. The Preview
  would need a fourth read (`listLoadRehearsals`, answered in every Preview test's fakes), the run's deploys told apart by its
  window (its `granted.instanceIds` names only the set serving at the load's start, not the deploy that gives staging its shape
  back), and a sentence saying a test is running there — new words. Stays open, with this note.
- An email when a run ends (new words); a line for `teardown_failed`/`abandoned` (none approved).

## What was built

*(Filled at the end.)*
