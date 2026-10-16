# Adopting contract 1.10.0 (B's Task 5, the load rehearsal; FE-62 and FE-63) — what moves on our side

*Written 2026-10-15 by `manifest-app-1100`, job 1100 of the third coordinated run
([`plans/2026-10-14-coordination-3.md`](../plans/2026-10-14-coordination-3.md)), coordinated by `manifest-coord5` under Rich's
decisions in manifest's `docs/superpowers/2026-09-30-decisions.md`: the entry *"Rich's decisions — 2026-10-14, ~18:34 PDT"* and the words
appended to it (`6c9949a`: *"Contract 1.10.0 adopted"*, his delegation continuing; `3ba424a`, `d5b0eb2`, `bdfc6f2`, `3011e11`). Built in
the worktree `manifest-app-1100`, branch `c1100`, from our `b85ffc9`, against manifest `21b9b1a9` (B's sitting 4 closed; contract
**1.10.0, 79 operations, 149 codes**). Mock mode only: nothing here touches 7100. **This is the job's Step 0**, written before any code,
as W4's adoption of 1.9.0 was ([`2026-10-14-contract-190-adoption.md`](./2026-10-14-contract-190-adoption.md)).*

## What the platform did

B, *the load rehearsal* (manifest `docs/superpowers/plans/2026-10-03-load-rehearsal.md`), sitting 4, Task 5: **`2258937e`** (contract
**1.10.0**), its counts `201a67b0`, its close-out `e4266878` (stamped `21b9b1a9`). As the commit and `openapi.json` say:

1. **FE-62.** `incident.opened` carries **`cause`** (`deploy` | `exit` | `exit_stopped`, as the record's) and **`replacing`** (uuid | null).
   A production deploy's **`instance.provisioning`, `.starting`, `.healthy` and `.failed`** carry **`replacing`**: *"the production
   instance this one was started to replace — the platform replacing a member that stopped while it was serving; null for an instance a
   deploy made."* One name, `replacing`, everywhere.
2. **FE-63.** **`InstanceSummary.replacing`** and **`Incident.replacing`**, required, uuid | null (the stored `instances.replacing`;
   `listIncidents` joins it). *"A replacement that never became healthy reads `cause: deploy` with this set."* **`Instance`** (the
   `deploy`'s answer, `Environment.instance`, `Environment.instances`) does **not** carry it: only `listInstances` and `listIncidents` do.
3. **The load rehearsal, B's own:** `runLoadRehearsal` (`POST /v1/projects/{projectId}/load-rehearsal`; session only, `launch:rehearse`,
   stepped up; `202` with a `running` `LoadRehearsal`, polled at `pollAfterSeconds`), `getLoadRehearsal`, `listLoadRehearsals` (newest
   first, at most 20; a token's too); schemas `LoadRehearsal`, `LoadRehearsalList`; codes **`LOAD_REHEARSAL_BUSY`**,
   **`LOAD_REHEARSAL_RUNNING`**, **`LOAD_REHEARSAL_NOT_NEEDED`** (all `409`). **`LOAD_REHEARSAL_RUNNING` is also declared on `deploy`** (a
   deploy to the app's staging while a run holds it) **and on `runRehearsal`** (the dry run). The event **`load_rehearsal.completed`**
   (`{ loadRehearsalId, releaseId, state: passed|failed|teardown_failed|abandoned, p95Ms, answeredRatio, reason }`), its actor the
   person's, an administrator's with §26's reason, or none (the boot's). A run gives staging production's count for the audience for up
   to about ten minutes, then gives staging back its own shape.
4. **The checklist is unchanged in this commit**: the `load-rehearsal` item still answers `not_built` (blocking) for a large course or a
   public app. **B's Task 6 (sitting 5, next)** makes it `met` by a `passed` record of the candidate at the audience, else `unmet`; **its
   Task 7** gives the console a *Run the load rehearsal* and the mock a scripted stage (`MANIFEST_MOCK_LOAD=failed` for a failure), and
   tells the front end: *"its 'waiting on the Manifest team' line for `load-rehearsal` can become the owner's action"*.

**The mock** (read at `21b9b1a9`): every fixture and scripted frame carries `replacing: null`; the scripted `incident.opened` carries
`cause: 'deploy'`; the three new operations answer the document's examples (a finished `passed` record; the `202` example `running`).
**P11's demo fleet** (`fleet.ts`, behind `MANIFEST_MOCK_FLEET=demo`, off by default) marks its replacement sets; our typecheck reads it
through `@manifest/mock`'s index. And (P11's L1/L2, `355f612`, `6c66944`) a mutation retried with the same `Idempotency-Key` **and** the
same `Manifest-Admin-Reason` now replays instead of `409` — we never send that header.

## Our readers, line by line (at `b85ffc9`)

| Where | What it reads | What 1.10.0 does to it | What changes |
|---|---|---|---|
| `server/src/keeping/happenings.ts` `productionSet().isChange` (read by `linesOf`, the keeper's `tell` via `changeFailedIn`, and so the band's `change-failed` and the email *"A change to <App> didn't go live"*) | a production Incident is a change only when its instance was heard `instance.failed` **and** its event names someone (W4's Decision 2, `67fa118`: the order, since the watch token cannot read `cause` at `high`) | the event now says `cause` and `replacing` | **read them** (Decision 1); the order only for an event heard before 1.10.0 |
| `productionSet().see`: `instance.provisioning`/`.starting`, `instance.failed` | a production deploy **naming nobody** is the platform's replacement (W4's review, Issue 3) | the events say `replacing` | **read it** (Decision 2); the actor only for an event without the key. Mends FE-62's named cost: a person's deploy the platform finishes after its own restart names nobody, and read as a replacement |
| `productionSet().see`: `incident.opened` on a member heard exiting | the stop (`exit_stopped`) inferred from the member (`stoppedOf`, `shortSinceOf`, the `down` need's `stopped`, W7's one-short) | `cause: 'exit_stopped'` says it | **read it** (Decision 3), even with the exit unheard |
| `happenings.ts` `exitIncidentIn` (m198: the outage fix's lead reads the exit's Incident) | an `instance.exited` in the window, paired with its member's Incident | `cause: 'exit'`/`'exit_stopped'` on the Incident | **read it** (Decision 4), even with the exit unheard |
| `web/src/screens/preview/facts.ts` `attemptFact`, `needsIncidents` (the Preview's two facts; the Overview's *For your students* through `handOver`) | the newest instance under way is the last attempt; else the newest failure after the one serving | a replacement under way reads *"Under way"* (**m262**, seen ~30 s on 7100 by W5B); a failed replacement *"Didn't start"* (**m199**); and a person's failed attempt made before a replacement now serving is hidden by it (below) | **a replacement is never an attempt**, and the serving set is dated by the deploy that made it (Decision 5) |
| `web/src/screens/trying-out/stations.ts` `newestAttempt` (trying-out's put, Going live's put and dry run, *Start it again*) | the instance not listed at the press is the press's own | a replacement started while a person's production deploy runs is also new | **passes over a replacement** (Decision 6) |
| test fixtures (`dry-run-press.test.tsx:66`, `live.test.tsx:101`, `start-again.test.tsx:380`, `students.test.tsx:108`, `facts.test.ts:39`, `:85`, `preview.test.tsx:59`, `put.test.tsx:64`, `stations.test.ts:14`) | `InstanceSummary` without `replacing`, `Incident` without `replacing` | `pnpm typecheck`: **9 errors, web only, these alone** (21:34, against `21b9b1a9`); the server typechecks | `replacing: null` (Decision 7) |
| `scripts/check-keeping.ts` (`failedDeploy`, check 2's emails) | a failed production deploy in 1.9.0's order and shape | the platform now sends `cause`/`replacing` | **1.10.0's shape** (Decision 7) |
| `web/src/screens/going-live/checklist.ts` (`load-rehearsal`; `notBuiltBlocks`) | `not_built` and blocking: *"Manifest can't do this one yet, and your app can't go live until it can…"* | unchanged until B's Task 6; then `unmet`/`met`, and the row reads *"us, in minutes"* · *"We pretend to be your whole class arriving together."* with nothing to press | **nothing built** (Decision 8): a design for Rich |
| `trying-out/put.tsx` `refusedDeploy`, `going-live/dry-run.tsx` `refused` | an unnamed code is *"We couldn't do that just now. Nothing is lost."* with a reference, and a problem reported | `LOAD_REHEARSAL_RUNNING` while a run holds staging | **nothing built** (Decision 9): words for Rich |
| `server/src/keeping/happenings.ts` `happeningOf` | `rehearsal.completed` is the dry run's line | `load_rehearsal.completed` is no happening (`default: null`) | **nothing built** (Decision 9) |
| `server/src/keeping/their-work.ts` (F7), `build/round.ts` (the sandbox), `keeping/probe.ts` | their agents' acts; the draft's deploy; the routed member | a replacement names nobody (no agent's act); the round deploys only to the sandbox, never refused `LOAD_REHEARSAL_RUNNING` | unchanged; noted |

## Decisions (ours)

1. **The keeper reads an Incident's `cause` and `replacing` from its event (FE-62); the order is read only for an event heard before
   1.10.0.** A production `incident.opened` that carries `cause` is a change that didn't go live **exactly when `cause` is `deploy` and
   `replacing` is null** — whoever its event names, so a person's deploy the platform finished after its own restart (naming nobody) is
   told, as FE-62's entry said it would be. One without `cause` (kept before 1.10.0, or replayed as recorded) reads as today: its
   instance heard `instance.failed`, and named. `replacing` is read by its key (`'replacing' in detail`), never by its value's
   truthiness: `null` is a value, a person's deploy; `cause` by its value, one of the three (one we do not know reads as before
   1.10.0 — corrected to the code by the review's M1). *Rejected:* (a) dropping the order outright (a history kept before today holds Incidents without `cause`: an exit's would
   email *"a change didn't go live"* again at the next replay); (b) reading `cause` and keeping the actor rule too (keeps FE-62's cost).
2. **Replacing is read from the deploy events' `replacing` where they carry it** (FE-62's second half): a production
   `instance.provisioning` or `.starting` with `replacing` set is the platform replacing (opens *replacing*, ends a stop, as a nobody-named
   start does today); one with `replacing: null` is a person's deploy and opens nothing, whoever it names; an `instance.failed` with
   `replacing` set is a failed replacement (the platform tries again after its backoff), and holds *replacing* from its moment. An event
   without the key reads by its actor, as today. The ten-minute bound stays (a missed event never withholds the offer for ever).
3. **The stop is `cause: 'exit_stopped'`** where the Incident's event says it: that Incident names the stop, dated by its member's exit
   when heard (W7's Decision 11), else by the Incident's own time (the exit missed in a gap: today such a stop is never said). An Incident
   whose `cause` is `exit` or `deploy` never says a stop, whatever member it is on. `instance.exited`'s own `replacement: 'stopped'` is the
   platform's own field and stays read. An Incident without `cause`: the member it is on, heard exiting, as today.
4. **The outage fix's exit Incident (m198) is an `exit` or `exit_stopped` Incident in the outage's window** where its event says so,
   whether or not its `instance.exited` was heard; else the pairing as today.
5. **On the page, a replacement is never an attempt (FE-63; m199, m262).** `attemptFact` and `needsIncidents` pass over every listed
   instance with `replacing` set: one under way is not *"Under way"* (W4's Decision 1: an exit replaced is told by nothing), one failed is
   not *"Didn't start"*. **And the serving instance, when it is a replacement, is dated by the instance the platform's replacements began
   from** — `replacing` followed back through the listed instances to one a deploy made (its own date where the chain leaves the list) —
   so a person's failed attempt made before a replacement still reads as the last attempt after it. *Rejected:* skipping replacements
   only (a member's exit would quietly erase *"Didn't start"* for a change of theirs that never went live); reading `Incident.replacing`
   instead (an Incident is read only when a failure is the last attempt; the instance carries the same id).
6. **A press's own new instance is never a replacement** (`newestAttempt`): a replacement started while a person's production deploy
   runs is not taken for theirs. Staging and the draft never have one; nothing else changes.
7. **Fixtures in 1.10.0's shape**: `replacing: null` on every `InstanceSummary` and `Incident` fixture; `check-keeping.ts` sends a failed
   deploy as the platform now does (`instance.failed` with `replacing: null`, `incident.opened` with `cause: 'deploy'`, `replacing:
   null`). The order-only shape keeps its tests (Decision 1's fallback).
8. **Going live's load rehearsal: nothing built — a design question for Rich** (the GO's word: *"if it needs new words, list them for
   Rich, don't build them"*). Once B's Task 6 lands, a large course's row will read `unmet`: *"us, in minutes"* · *"We pretend to be your
   whole class arriving together."*, with nothing to press, while only the person (or an administrator, in the console) can run it — a
   launch held with no way through on our page. It needs a press like the dry run's (F5 Task 7: stepped up, ~10 minutes, polled, a
   result in words, a failure given to the agent) — new words and a small plan of its own. **Proposed for Rich below**; meanwhile the row
   stays as drawn.
9. **`LOAD_REHEARSAL_RUNNING` on trying-out's press and the dry run's, and `load_rehearsal.completed` in *what happened*: nothing built
   — words for Rich.** Today the refusal reads *"We couldn't do that just now. Nothing is lost."* with a reference (true; a problem
   reported where none is ours); the event is no line. Both arise only for a large course or a public app once someone runs the
   rehearsal, which our page cannot start yet.

## Proposed for Rich (ours; nothing built)

- **The row's press, once B's Task 6 lands** (the dry run's pattern): name *"A test with everyone at once"* (kept); owner *"you, about
  ten minutes"*; before it: *"We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it
  until it ends."* and **[Run the test]** (stepped up); running: *"Pretending to be your whole class arriving together. It takes about
  ten minutes."* · *"You can leave: it carries on."* (approved for the dry run); passed: *"Done. It kept up with your whole class
  arriving together."*; failed: *"It didn't keep up with your whole class arriving together."* and [Fix it] (the reason given to the
  agent, as the dry run's); `LOAD_REHEARSAL_BUSY`: *"Another app's test is running, and Manifest runs one at a time. Try again in about
  ten minutes. Nothing has changed."*; a run that could not finish (`abandoned`, `teardown_failed`): *"It didn't finish. Run it again."*
- **The refusal while one runs:** trying-out — *"A test with everyone at once is running on your trying-out address, so nothing new can
  go on it until it ends, in up to about ten minutes. Nothing has changed."*; the dry run — *"A test with everyone at once is running on
  your trying-out address. The dry run can start once it ends, in up to about ten minutes."*
- **The line in *what happened*:** *"The test with everyone at once kept up"* / *"The test with everyone at once didn't keep up"*
  (beside *"The dry run signed someone in"*).

## The tasks (test-first, each its own commit)

1. **1.10.0's shapes** (Decision 7): the nine fixtures; `check-keeping.ts`.
2. **The keeper reads FE-62** (Decisions 1–4): `happenings.ts`'s `productionSet` and `exitIncidentIn`; tests beside W4's and W7's, the
   order-only cases kept as the fallback's.
3. **The page reads FE-63** (Decisions 5, 6): `facts.ts`, `stations.ts`; m199 and m262 closed.
4. **The records**: `api-findings.md` (the 1.10.0 landing; FE-62 and FE-63 landed and adopted), `minors.md` (m199, m262 closed; new
   ones from m280), this record's *What was built*.
5. A fresh review; the gates (`pnpm test` twice under FREE, typecheck, lint, format on our files); the acceptance scripts in mock mode
   under a 7105 grant.

## What was built

- **`a120353` — Task 1, 1.10.0's shapes** (Decision 7): `replacing: null` on the nine fixtures `pnpm typecheck` named (21:34: 9 errors,
  web only; 0 at this commit); `check-keeping.ts` sends a failed deploy as the platform now does.
- **`33a5295` — Task 2, the keeper reads FE-62** (Decisions 1–4, and the review's M2): `causeOf` and `isReplacement` in
  `keeping/happenings.ts`; `productionSet`'s `isChange` (`cause: deploy` and `replacing: null`, whoever it names), its replacing (a
  deploy's start or failure that says `replacing`; **an exit's Incident, `cause: exit`, starts it too** — the review's M2: its
  `instance.exited` missed, a fall in the backoff was offered *[Start it again]*), its stop (`exit_stopped`, said with the exit unheard;
  an exit's Incident marks its member heard stopping and dates the stop; stopped at the exit, re-dated by the exit itself, W7's Decision
  11); `exitIncidentIn` (m198) and `exitedOf` (m202) read an exit's Incident as its exit. The order and the actor stay for an event
  without the keys, exactly as before (the review checked each path reduces to the parent's).
- **`d688f1f` — Task 3, the page reads FE-63** (Decisions 5, 6, and the review's I1 and M3): `isReplacement` and `madeAt` in
  `screens/preview/facts.ts`; `attemptFact` and `needsIncidents` pass over replacements (**m199**, **m262**); `after` dates the set
  serving — and, with nothing serving, every instance — by the deploy its replacements began from; **the one serving, failed, is read
  whatever made it** (the review's I1: the first cut read a replacement that served, then stopped, as *"The same version. It's the one
  answering."*, beside *"Your students can't reach it"*); `newestAttempt` passes over a replacement. An instance with no `replacing` at
  all (an older mock's) is a deploy's.
- **`8dc008c`** — Decision 1 corrected to the code (the review's M1).

The code was written under the HOLD (21:34–22:20) as checkpoint commits, tests before code, proved at FREE and squashed into the commits
above with the proven tree unchanged (`git diff` empty).

## The review

A fresh read-only review (a subagent of this session, under the HOLD: no tests run) of `b85ffc9..51fe87d`: **no Critical. One Important —
I1**, above, a regression of the first cut (fixed). **Minor**: M1 the doc and the code read `cause` differently (the doc corrected); M2
an exit's Incident with its exit missed did not start replacing (fixed); M3 the `serving === null` branch untested and dated replacements
otherwise than `madeAt` (fixed, tested); M4 a double blank line and a long comment (fixed); M5 one test passed against the parent (made
to test the stop's own path). It checked the fallback path by path, mixed histories, that no `isChange` can tell an owner wrongly (the dry
run is production only before a launch; the load rehearsal deploys staging), `madeAt`'s termination, and C3 (no new words).

## Negative controls

**Every new test against the code it guards** (the sources swapped in, the tests at the head, then restored and the worktree clean):
against `b85ffc9`'s `happenings.ts`, `facts.ts` and `stations.ts`, **21 of 27 red** — the six green are guards by design (an event
before 1.10.0 read by the order; the stop re-dated by its exit; a deploy's Incident and one outside the window not an exit's; the pairing
before 1.10.0; I1's case, which the parent read right; an older mock's instance); against the first cut (`51fe87d`), **the review's I1,
M2 and M3 red**. And two controls by hand, each restored `cmp`-equal: the stop's re-date removed — *"stopped at the exit … dated by the
exit itself"* red; `replacing` read as `!== null` — the older mock's test red.

## Gates

**`pnpm test` twice under FREE at the tree of `8dc008c`: 3856 tests in 126 files, both clean** (22:22:01 and 22:22:50 PDT; manifest at
`cdbfd462`, then `8e040b65`: P11's documents); `pnpm typecheck` (0 errors, against B's `1.10.0`) and `pnpm lint` clean; `prettier
--check` clean on every file of ours. The targeted runs: Task 1's nine files 242/242 at `a120353`, its typecheck clean; the four files
of Tasks 2 and 3, 387/387 at the head.

**The acceptance in mock mode**, at `manifest-coord5`'s *"7105 and 7102 are yours"* (22:29, after B's sitting 5 landed its Task 7,
manifest `7235b69`: typecheck clean and our 27 test files that import `@manifest/mock`, 1197 tests, green on it first): main's resting
trees stopped by pid; `pnpm mock` and `pnpm dev:mock` from the worktree at `c1100` on a fresh `.data`: **seeing 8/8, going-live 8/8,
slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12** (22:29:43–22:33:57; `check-keeping.sh`'s check 2 now
sends 1.10.0's shape), then the mock at `drafted` with its request log and **`check-clocks.sh` 9/9** (22:34). Our server's log held no
`FOREIGN KEY` or `INTERNAL`. The mock streams no `instance.exited` and lists no replacement, so FE-62 and FE-63 are seen in their tests
alone (the platform's demo fleet, `MANIFEST_MOCK_FLEET=demo`, marks replacement sets, and a later walk could read them there). Its
database is kept as `app-1100-acceptance.sqlite`. Main's mock mode restored from the main checkout (22:34:44), the mock started afresh
on `7235b69`'s fixtures, and both ports handed back.

## Words, ours, for Rich

None built. **Proposed, unbuilt** (above, *Proposed for Rich*; minors m280, m281): the load rehearsal's row and press on Going live, its
refusal while one runs, and its line in *what happened*.

## For Rich

- **The load rehearsal on Going live** (m280; put to `manifest-coord5` at 21:41 with (a) recommended: a small follow-up job on the dry
  run's pattern, after he reads the proposed words; B's Task 6 has made the row `unmet` since `30aa352`, so a large course's or a public
  app's launch now waits on a row with nothing to press).
- Nothing else: FE-62's and FE-63's adoptions change no words.

## Not built, and why

- B's three operations, three codes and one event (Decisions 8, 9): no press of ours starts a load rehearsal yet — m280–m282.
- m201 stays open: the platform's `exit_stopped` does not say whether replacing stopped after three tries or one refused, so *"It kept
  stopping"* can still be untrue after a refused replacement; FE-62's `cause` does not tell them apart.
- A walk on 7100: FE-62 and FE-63 change what a person sees only during a replacement (m262's ~30 s) or after a failed one (m199);
  W5B's next walk of a killed member would see the first.
