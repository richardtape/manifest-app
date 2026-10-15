# The second coordinated run: A1 on the platform; F5b's follow-ups, a ninth minors round and contract 1.9.0 on the front end

> **For the coordinator:** you are `manifest-coord3`. Read this brief whole, then the sections of the first run's plan it names
> (*What carries over*). Your first job is **The opening**, below. **You do no sitting's work yourself.**

**Status:** WRITTEN 2026-10-13, ~15:05 PDT, by `manifest-coord2` (the first run's successor coordinator), at Rich's request: *"set up
the next co-ordinator agent whose job it will be to get the next set of agents working on the next parts of the platform and the app"*.
**APPROVED BY RICH AS WRITTEN, 2026-10-13, ~15:57 PDT** (*"Approve as written (Recommended)"*, through `manifest-coord3`'s question
tool), with his eleven opening answers in manifest's `docs/superpowers/2026-09-30-decisions.md`, entry *"Rich's decisions — 2026-10-13,
16:01 PDT (session manifest-coord3, the second coordinated run's opening)"* (`c0f969e`). **Two of them change this brief's job tables**:
question 3 was answered *"Fold them into A1"* — **no P0**: F16(b)'s build goes into S2, the projects-list `500` into Task 7 (S6), the
replay's clock order into Task 6 (S5), FE-56 stays tracked for later, and **W2 starts on S2's close-out**; question 9 was answered with the
2026-10-03 night-shift rule (minor spec edits applied by the coordinator, each recorded for his review).

**DONE 2026-10-14 ~19:15 PDT** (`manifest-coord4`, `manifest-coord3`'s successor from 08:55): A1 EXECUTED (manifest `c196004`, Rich's click); RB done, B approved; W1–W4, W6, W7, W8 and F7 sittings 1–2 merged; W5 re-scoped as Rich's 12:00 demo's preparation (its walk carried); the gentler test tiers' plan written, approved and its sitting 1 executed (`121b3cf`). **Handed to the third run:** [`2026-10-14-coordination-3.md`](./2026-10-14-coordination-3.md). The ledger: manifest's `.superpowers/sdd/coordination/ledger-run2.md` once `manifest-coord5` moves it.

**Goal:** The platform executes **A1, production instances by audience** (`docs/superpowers/plans/2026-10-03-production-instances.md`,
approved 2026-10-03; eight sittings; contract `1.8.0 → 1.9.0`), with the three open tracked defects and F16(b)'s build placed where Rich
says, and **B's second fresh review** written beside its last sittings so B can follow at once. The front end builds **F5b's two
follow-ups** (m167, I1 (a)), **a ninth minors round** in mock mode, and **adopts contract 1.9.0** once A1's last contract change lands.

**Shape:** as the first run: **a strictly serial platform lane** (P0, S1–S8, with RB's documents beside), **an app lane of up to two
sessions at once** (W1–W5), gates between them, every worker parked until your GO, and **Rich opens all the tabs at once**.

---

## What carries over from the first run's plan

**`/Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md`** (approved by Rich 2026-10-08 09:07) binds this run in
these sections, **with this brief's names in place of that one's**:

- **Global Constraints** (its lines 29–62). Its *"question 7"* is this brief's question 9 (spec edits); its *"question 8"* is question 10
  (docs sweeps).
- **Review Focus** (64–80): the same five risks. Its G1 is this brief's G1 (`reading-updates`, not `ask-my-notes`).
- **The GO** (322–344): *"job <P0, S1–S8, RB | W1–W5>"*; its *"The plan:"* line names **this brief and the first run's plan's sections
  above**.
- **The worker's rules** (346–379), whole.
- **Running the run** (381–456): the heartbeat, the notice protocol, the holder rules for 7105/7102 and manifest-app's main checkout,
  *While Rich is away*, *When Rich comes back*. Its 7100 holder rule is this brief's (*Gates*).
- **Failure handling** (460–483), with this brief's spares (`manifest-spare`, `manifest-app-spare`); a second death asks Rich for
  `manifest-spare2` or `manifest-app-spare2`. **If your context runs out**, Rich opens `manifest-coord4` with the same prompt as yours,
  naming this brief and the ledger; write a **HANDOVER STATE** at the top of the ledger before it does.

**Not carried:** its roster, facts, job tables, waves, G1 and G5, opening questions, Done and appendices. This brief has its own.

**What the first run learned** (its ledger, `manifest/.superpowers/sdd/coordination/ledger-run1.md` once you have moved it, *Rules learned*
and *Log*). Do these:
- **Stamp every time from `date`.** Verify a peer's claim in git, the database or `lsof` before acting on it.
- **Only you write the flag.** A worker wrote `FREE` itself once (P9, 13:48, undone). Write HOLD only after
  `ps -ax -o pid,command | grep -i vitest | grep manifest-app` is empty.
- **Give no 7105 grant while a platform worker has uncommitted `packages/contract` or `packages/mock` edits**: the app lane reads
  manifest's working tree live.
- **Rich watches loosely.** Open any blocker with **⚠ BLOCKED ON YOU**, give the exact action, and send a `PushNotification`. Keep
  everything else short.
- **A classifier refusal is never retried another way.** A classifier *"no verdict"* may be retried once.
- **`scripts/admin-grant.sh grant` run directly was REFUSED twice** ([Permission Grant], 2026-10-03 and 2026-10-13); it was allowed only
  inside a `make demo-*`. Try it once, then hand Rich the `!` command at once (`! bash /Users/rich/Developer/manifest/scripts/admin-grant.sh
  grant opr000001 "<reason>"`), and have `operator` sign in again after.
- **Crons are session-only, and a recurring one expires after 7 days**: re-create the heartbeat (30 min while work moves, 2-hourly when
  parked on Rich).
- **A vulnerability-database refresh can block every build** (FE-57, 2026-10-13: a new advisory against the skeleton's own lockfile). After
  any refresh, the next build anywhere is watched; a `BUILD_SCAN_BLOCKED` is a *For Rich* item at once.
- **`observability/bus.test.ts` can go red once in a whole-suite run** (the database clock stepping back; tracked). A worker runs it alone
  before calling it real, and never skips a gate for it.

---

## The sessions — Rich opens these tabs

**First, close every tab from the first run:** `manifest-p0` … `manifest-p5`, `manifest-p9`, `manifest-app-w1` … `manifest-app-w9`,
`manifest-app-2e`, and `manifest-coord2` once this brief is approved. Leave `tlef-ansible-b2` (another project). **The names below are new**,
so no old tab can answer to one.

Open the **17 workers first, with no prompt**, then the **coordinator last**, each line in its own terminal tab:

```bash
# Platform workers (11). No prompt: each waits for manifest-coord3's GO.
cd /Users/rich/Developer/manifest && claude -n manifest-fix --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s1 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s2 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s3 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s4 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s5 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s6 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s7 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-a1-s8 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-review-b --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-spare --permission-mode auto

# App workers (6). No prompt: each waits for manifest-coord3's GO.
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-m167 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-i1 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-minors9 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-190 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-walk --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-spare --permission-mode auto

# The coordinator (the last tab). The only session given a first prompt.
cd /Users/rich/Developer/manifest && claude -n manifest-coord3 --permission-mode auto "You are manifest-coord3, the coordinator of the second coordinated run. Read /Users/rich/Developer/manifest-app/docs/plans/2026-10-13-coordination-2.md whole, then the sections of the first run's plan it names, then carry out its section The opening. Do no sitting's work yourself."
```

| Name | Repository | Job |
|---|---|---|
| `manifest-coord3` | manifest | The coordinator |
| `manifest-fix` | manifest | **P0**: F16(b)'s build and the three tracked defects, out of plan, if Rich places them so (question 3) |
| `manifest-a1-s1` … `manifest-a1-s8` | manifest | **S1–S8**: A1's sittings 1–8 |
| `manifest-review-b` | manifest | **RB**: B's second fresh review (documents only) |
| `manifest-spare` | manifest | The platform's spare |
| `manifest-app-m167` | manifest-app | **W1**: m167, and the minors bookkeeping |
| `manifest-app-i1` | manifest-app | **W2**: F5b's I1 (a) |
| `manifest-app-minors9` | manifest-app | **W3**: a ninth minors round, mock mode |
| `manifest-app-190` | manifest-app | **W4**: contract 1.9.0 adopted |
| `manifest-app-walk` | manifest-app | **W5**: a 7100 walk after A1, if Rich places it (question 7) |
| `manifest-app-spare` | manifest-app | The app's spare |

A tab whose job Rich leaves out stays parked, untouched; it is closed at the end. **Never ping a parked session**: `ListAgents` is the
check.

---

## The facts this brief was written against (2026-10-13, 15:03 PDT)

Re-measure every one at the opening. A difference is a finding: put it in the ledger.

- **manifest:** HEAD `565cb04`, clean. Contract **1.8.0, 76 operations**. `EXPECT_TESTS` 3534, `EXPECT_FILES` 212; the Docker tier 290
  in 44 files. FE-46/47/5 EXECUTED (`9df4db3`); FE-57 fixed out of plan (`5869070`, `b4fb9b5`); §7e names A1's sitting 1 and carries
  *What 2026-10-13 left it* (`565cb04`), as does A1's newest READ FIRST banner.
- **manifest-app:** HEAD `fc8849f` (then this brief's commit), clean, the main checkout only. **3318 tests in 118 files.** F5b
  EXECUTED, F6b sitting 7 done (`b6ea94f`). ORIENTATION's next-job table: row 5 (F5b's follow-ups) *Ready*; row 1 (a ninth minors round)
  *ready, at Rich's word*.
- **The flag** reads `FREE`. No Vitest.
- **7100:** real GitHub, PID 2683 (from `5869070`, started 13:46:52). **Its only project is Rich's launched `reading-updates`**
  (`Manifest-local-dev/reading-updates`, his click). Users: `instructor`, `colleague`, `student` (members), `operator` (admin, his grant).
- **7105:** our server in mock mode from the main checkout (`pnpm dev:mock`, node 64934); **7102** our mock (69985); 7104 the console;
  7106 LiteLLM; 7111/7112 Mailpit.
- **The vulnerability database** is fresh until **2026-10-15 23:32 PDT**. From then, every launch demo (S4–S8) and any app launch needs
  `make refresh-vulndb`, with the network on.
- **Docker networks:** 18. `a8-clocks-1`'s leftovers (9 containers, 3 networks, 6 volumes, 2 images, its LiteLLM users) are unowned since
  2026-10-13 and are Rich's to remove.
- **Waiting with Rich, placed by this brief's questions:** F16(b)'s build (decided (b), `6a4ae2a`; not yet built); FE-56; the projects-list
  `500` (FE-58 on the front end); the event replay's clock order; Spec actions A and B (drafted in A1, lines 845–889).

---

## The work, and what blocks what

### The platform lane — one session at a time touches the tests or 7100

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **P0** | `manifest-fix` | **Out of plan, if Rich answers question 3 so**: **F16(b)'s build** (`launch/readiness.ts`'s `iamItem` → `registrationInForce(row)`, and the mock's `iamItem`; S1 drafts and applies its Spec action), then the three tracked defects (the roadmap's *Tracked defects found in use*), each test-first: **the projects-list `500`** (`projects/repository.ts:215` vs `api/routes/projects.ts:284` and `:324`); **the event replay's order** (`observability/bus.ts:258`: an insertion sequence as the order; if that needs a migration it takes `0054`, and A1's first moves to `0055` — S2 re-reads); **FE-56** (`launch/records.ts`'s send checks the draft against what a draft would be drawn from now). Notices for any contract or mock change (F16(b)'s mock change is one). Owes `pnpm test` twice, the Docker tier (`launch/`, `projects/`, `observability/`), `make demo-launch` and `make demo-journey` | At the opening: **it may edit at once; its first truncating run waits for S1's commit** and G1 | No, unless a fix needs a spec change (then it stops and asks) |
| **S1** | `manifest-a1-s1` | A1's sitting 1, Task 1 alone: the measurements (`[M1]`–`[M5]`, a throwaway Caddy), the plan's `1.8.0` lines corrected to `1.9.0`; **F16(b)'s Spec action drafted from option (b)'s words and applied** (spec edit approved 2026-10-09; the shared HTML pages swept; any wording beyond (b)'s goes to Rich). Changes nothing under `packages/` | At the opening, after G1 | **Stops and asks** if `[M3]` finds a CWL sign-in cannot cross instances (the fork is his) |
| **S2** | `manifest-a1-s2` | Sitting 2, Tasks 2 and 3: the edge's route for N upstreams; `routes` one row per (hostname, instance) | S1 closed, and P0 closed if placed | No |
| **S3** | `manifest-a1-s3` | Sitting 3, Task 4: the driver's set, both drivers | S2 closed, **and Rich has decided Spec action A** (G6) | No, if question 4 answered |
| **S4** | `manifest-a1-s4` | Sitting 4, Task 5: the deploy, retire and boot recovery across N; `shapeFor`; per-instance AI keys; every reader of `X-Manifest-Instance`; **contract `1.9.0`** (notice) | S3 closed, **and Spec action B decided** (G6), and the vulnerability database fresh (G7) | No, if questions 5 and 6 answered |
| **S5** | `manifest-a1-s5` | Sitting 5, Task 6: a member that exits is replaced; `instance.exited` (notice) | S4 closed | No |
| **S6** | `manifest-a1-s6` | Sitting 6, Tasks 7 and 8: the readers (D21's rehearsal, the API's and console's set, the fleet); the knowledge pack's no-state-in-memory rule (notice: the console and the mock) | S5 closed | No |
| **S7** | `manifest-a1-s7` | Sitting 7, Task 9 alone: `make demo-capacity` three times on each driver, every negative control seen red; runs *from `make reset`*; driver 2 is the GitHub fake through the `.env` swap | S6 closed | No, if question 6 answered |
| **S8** | `manifest-a1-s8` | Sitting 8, Task 10 alone and last: every launch demo on two instances three times on each driver; `make ci-acceptance`; the whole-branch review beside the Docker tier and its one fix wave; **the clicked half**. Its close names the next plan (B if approved, per the roadmap) | S7 closed. **Its clicked half starts only when Rich is there** | **Yes**: the clicked half (A1's *What Rich does* 3); the offline acceptance stays owed |
| **RB** | `manifest-review-b` | **B's second fresh review** (Rich: *"a second fresh review when they are next in line"*): review `docs/superpowers/plans/2026-10-03-load-rehearsal.md` against the code as A1 left it, as `2026-10-03-review-of-four-plans.md` did; revise B to it; re-chain B's predecessor and successor lines and its contract number (`1.10.0`) to Rich's order (*"A1 → B → FE-32 → Phase 3 → A2"*); put B's approval to Rich through you. **Documents only**: no test, no demo, no 7100; commits by name in the shared checkout | S5 closed (B rests on `shapeFor`, `ensureInstances` and the set watcher). It runs beside S6–S8 | **Yes**: B's approval, at its close |

### The app lane — up to two sessions at once, each in its own worktree, mock mode unless said

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **W1** | `manifest-app-m167` | **m167** (Rich: *"yes"*, 2026-10-09, `6a4ae2a`; `docs/minors.md:257`): [Take it out]'s change hands the planner the attribute's name (`words.ts`'s `registration.attributes`, `server/src/agents/change.ts`), no new faculty words. **And the minors bookkeeping**: m141 closed as measured within its deadlines on 7100 (F5b's record); m104, m130, m131 confirmed closed (A4) | At the opening | No |
| **W2** | `manifest-app-i1` | **F5b's I1 (a)** (Rich, 2026-10-09, `6a4ae2a`): production's step, done on its record but unmet on the checklist, becomes *needs you*, with a press that drafts the change and offers [Send it to the Manifest team]. **Written in full at its Step 0** as a task in F5b's plan (as F6b's Tasks 14 and 15 were), then built test-first. New words, **ours, for Rich** (today's are `words.ts:975`, pinned by `steps.test.ts:262`) | **F16(b)'s build on manifest's `main`** (P0's close-out, or wherever question 3 puts it): I1 reads §13's `iamItem`, which F16(b) changes | No (his words read later) |
| **W3** | `manifest-app-minors9` | **A ninth minors round, mock mode**: the batch Rich picks (question 7). Recommended: **m64** (due before 18 November), the A5–A8 cards' cluster (m151–m186) where no new words are needed, the tests-only m150, m156, m160, m164. Not: the new-words minors unless Rich answers question 11 (m140, m145 and the rest in `minors.md`), the 7100-only m142 and m187–m189, the store changes (m97, m183, m68) and the L ones | At the opening, beside W1 | No |
| **W4** | `manifest-app-190` | **Contract 1.9.0 adopted** (written at its Step 0 from A1's three notices and `openapi.json`, as the U1 adoption was): `Environment.instances` (`instance` kept as the set's first), the deploy's answer, `InstanceSummary.serving` re-described, `instance.exited`; our readers (`Environment.instance`, `asServed`, `probe.ts` routed by `x-manifest-instance`). **And FE-4's overlap**: A1 replaces a production member that exits, while our once-a-minute watch of every launched app's address emails its owners and offers *Start it again* (our roadmap's F6 row; the platform roadmap's FE-4 entry, *"STAYS IN PHASE 4"*) — measure it and make sure a person is never told twice or offered a redeploy the platform is already doing. **C3 holds**: a faculty member never reads *instance*; any new words are ours, for Rich. `docs/api-findings.md` records the landing | **S6's close-out** on manifest's `main` (the last of A1's contract and mock commits) | No |
| **W5** | `manifest-app-walk` | **If Rich places it** (question 7): a walk on 7100 in edge mode after A1 — W4's adoption seen on a `class` app's two instances (a member killed and replaced, as the person sees it), and m142, m187–m189 proved or fixed on the real model. One real private repository in `Manifest-local-dev` that nothing deletes | **S8's close-out**, and Rich's word for the window | **Yes**: the window, the repository |

### The gates

- **G1 — `reading-updates` before any platform test.** No `pnpm test`, Docker tier, `make verify`, `make reset` or demo until Rich has
  answered question 1. Every one of them empties 7100, and S1's `[M5]` is the first.
- **G2 — HOLD**, as the first run's G2.
- **G3 — Notices**, as the first run's G3, for every commit touching `packages/contract` or `packages/mock`: P0 (F16(b)'s mock change;
  FE-56 if it adds a refusal), S4 (Task 5), S5 (Task 6), S6 (Task 7), and any other.
- **G4 — 7100 after the Docker tier or `make reset`**: restart 7100 from `.env` (`bash scripts/gateway-controls.sh start real`), read
  `capableModel` and `gatewayModels`, before handing it back. After the `.env` swap, prove it restored with `cmp`.
- **G5 — Landings before builds.** W2 after F16(b)'s build; W4 after S6's close-out; W5 after S8's; RB after S5's. *Landed* means the
  close-out commit is on `main`, not a message saying so.
- **G6 — Spec actions before their sittings.** S3 waits for Rich's decision on Spec action A; S4 for B. You put both to him at the opening,
  so neither stalls.
- **G7 — The vulnerability database.** From 2026-10-16 every launch demo needs `make refresh-vulndb` first (question 6). You ask the 7100
  holder to run it when due, between runs; an app worker never runs it. **After a refresh, watch the next build** (FE-57's lesson).

**7100's holders:** the platform lane, one session at a time (S1's `[M5]`, then P0's runs, then each sitting's), then W5's walk after S8's
close-out. Nothing else in the app lane uses it.

### The waves you should expect

| Wave | Platform | App | Rich |
|---|---|---|---|
| 1 | S1; P0 edits beside it (its runs after S1's commit) | W1 beside W3 | The opening |
| 2 | P0's runs, then S2 | W3 finishing; W2 once F16(b) lands | — |
| 3 | S3 | W2 | Spec action A already decided |
| 4 | S4 (contract 1.9.0) | — | `make refresh-vulndb` (standing yes) |
| 5 | S5 | — | — |
| 6 | S6; RB beside | — | — |
| 7 | S7; RB | W4 | — |
| 8 | S8 | W4 | S8's clicked half; B's approval |
| 9 | — | W5, if placed | Its window |

The app lane has nothing between waves 4 and 6 by design: W4 needs all three of A1's contract changes. If Rich adds a second minors batch
at the opening, it runs there.

---

## The opening

1. **Read.**
   - This brief, and the first run's plan's sections named in *What carries over*.
   - manifest's CLAUDE.md, its ORIENTATION §2 (*Outstanding, and Rich's*), §6 rule 9, §7e (with *What 2026-10-13 left it*) and §8 *Open*.
   - The A1 plan's READ FIRST banners, *How this plan is to be executed*, *Decided by Rich*, *What Rich does, and when*, and *Spec actions*
     (lines 845–889).
   - manifest-app's CLAUDE.md, and its ORIENTATION's *Where things stand*, *THE NEXT JOB* table and §8.
   - The first run's ledger (`manifest/.superpowers/sdd/coordination/ledger.md`): its top section and *Rules learned*. Then **move it to
     `ledger-run1.md`** (`mv -n`) and start a fresh `ledger.md`.
2. **Measure**, each into the ledger: `ListAgents` (all 17 workers present and idle; note any session outside the roster and leave it
   alone); both repositories' HEAD and `git status --short`; the contract's version and operation count; the flag and `pgrep -fl vitest`;
   `lsof -nP -iTCP -sTCP:LISTEN` for 7100, 7102, 7104, 7105, 7106, 7111, 7112; `docker network ls -q | wc -l`; 7100's projects
   (`docker exec manifest-postgres psql -U manifest -d manifest_control -At -c "select slug, state from projects"`); today's date against
   2026-10-15 23:32.
3. **Create the ledger**: a **HANDOVER STATE** section at the top, kept current; then *Roster*, *Landed*, *Holders*, *Notices*, *For Rich*,
   *Log*, as the first run's.
4. **Ask Rich the opening questions** below with the question tool: three rounds (4, 4, 3), each with its recommendation first.
5. **Record his answers in his words** in a new entry of manifest's `docs/superpowers/2026-09-30-decisions.md`, headed `# Rich's decisions —
   <date>, <time> PDT (session manifest-coord3, the second coordinated run's opening)`, in the style of the 2026-10-13 entries (option
   chosen, options rejected). Commit it alone, staged by name. **Its commit is what every GO cites.** Then commit this brief's status line as
   approved (manifest-app, staged by name), if he approved it.
6. **Send wave 1's GOs**: S1 first, then W1 and W3, then P0 if placed. Subscribe to each one's idle notice.
7. **Start the heartbeat** (`CronCreate`, every 30 minutes, off the hour, e.g. `13,43 * * * *`).
8. **Tell Rich, in a few lines:** what has started; what he will be asked next and roughly when (S1's `[M3]` only if it fails; B's approval
   and S8's clicked half near the end); and that he may leave.

### The opening questions

**Round 1:**

1. **This brief.** *Approve it as written* **(recommended)** / Change it (say how).
2. **`reading-updates` on 7100** (his launched app; every platform test empties 7100, S1's `[M5]` first).
   - *Let it go* **(recommended:** the click is recorded, `e44849f`; its repository joins CLAUDE.md's unowned list, his to delete).
   - Keep it until a day he names: S1 skips `[M5]`, and every other platform run waits.
3. **F16(b)'s build and the three tracked defects** (FE-56; the projects-list `500`; the replay's clock order).
   - *P0, out of plan, beside S1, landing before S2* **(recommended:** each is small; two sit in files A1 then rewrites — Task 7's
     `repository.ts`, Task 6's `observability/` — so landing them first lets A1 re-read them; and W2's I1 needs F16(b) built).
   - Fold them into A1: F16(b) into S2, the `500` into Task 7, the clock order into Task 6, FE-56 its own item later.
   - Leave the three tracked; F16(b) built in S2.
4. **Spec action A** (A1 lines 845–877: §11's `Driver` runs a set per hostname; §11 *Redeploys* across a set; a production member that
   exits is replaced; §12's header names the instance that answered). Before S3. *Approve as drafted* **(recommended)** / Change (say how) /
   Decide later (S3 waits for it).

**Round 2:**

5. **Spec action B** (A1 lines 878–889: §24's counts as built, 1, 2, 3 and 3, *headroom* the third). Before S4. *Approve as drafted*
   **(recommended)** / Change / Decide later (S4 waits).
6. **For running unattended** (multi-select; each one he leaves out, you ask him at the time):
   - `make refresh-vulndb` with the network on, whenever a launch demo would meet a stale database (from 2026-10-16: S4–S8, W5);
   - the `.env` swap to driver 2 on the GitHub fake for each sitting's second driver (a 0600 copy, the seven `MANIFEST_SOURCE_DRIVER=` and
     `MANIFEST_GITHUB_` lines commented, restored and proved byte-identical with `cmp`, 7100 back on real GitHub at the close);
   - `make reset` in S7 and S8 (their runs are *from `make reset`* on each driver);
   - A1's execution method, *inline* (his choice for FE-46/47/5).
7. **The front end's jobs** (multi-select): W1 (m167 and the bookkeeping); W2 (I1 (a), new words his to read later); W3 (the ninth minors
   round's batch as listed); W4 (contract 1.9.0, after S6); W5 (a 7100 walk after A1, one real repository nothing deletes).
   **Recommended:** W1–W4; W5 only if he wants the instances seen on our page before B.
8. **RB, B's second fresh review beside S6–S8.** *Yes* **(recommended:** B is next in line; its approval at the run's end lets B start at
   once) / Not in this run.

**Round 3:**

9. **Spec edits while he is away** (beyond F16(b)'s, approved, and A and B as he answers). *Hold them all for him* **(recommended)** / The
   2026-10-03 night shift's rule: minor ones applied by you, each recorded for his review.
10. **Docs sweeps.** *You may edit manifest-app's `docs/ORIENTATION.md` (Where things stand, THE NEXT JOB) and `docs/plans/roadmap.md`
    between and after the app jobs* **(recommended:** as the first run did, at his answer 8) / Only the workers edit them.
11. **Words of ours still unread** (manifest-app ORIENTATION's *For Rich* row): A1's `PLAN_MODEL_NONE` sentence; A2's two (*withdrawn*,
    *carried*); A4's card sentences and the email's *"Your agent asked to …"*; A5's twelve gap questions and hand-back lines; A6's I1
    refusals and hand-back emails. *Accept all as built* **(recommended:** he approved the click's, which he saw, `e44849f`) / List them for
    me to read / Leave them open.

**Tell him at the opening, without asking:**
- These always wait for him: S8's clicked half; S1's `[M3]` fork if it fails; B's approval; the admin grant when refused; `sudo`; deleting
  a GitHub repository; anything a classifier refuses; any spec wording beyond what he approved; any step a plan marks *stops and asks
  Rich*.
- His, none blocking: the `.env` line `MANIFEST_APP_PLAN_MODEL=default-chat-large` (no longer needed); `a8-clocks-1`'s leftovers and the
  six unowned repositories (CLAUDE.md); P1's F3 and F16 (Postgres pinned by tag only; two operator lines logging a PUID), unplaced; the
  offline acceptance, owed; the gateway key's rotation before 2027-01-01.

---

## Done

The run is done when all of these are true:

- **A1 is EXECUTED**: S8's close-out is on manifest's `main`, and the platform roadmap names the next plan.
- **RB closed**: B revised to its second review, and approved by Rich or waiting with him (recorded).
- **P0's fixes landed**, or the three defects recorded where Rich placed them; the roadmap's *Tracked defects found in use* says which.
- **The front end's placed jobs are merged**: m167; I1 (a); the ninth round's batch; **contract 1.9.0 adopted**; W5's walk if placed.
  manifest-app's roadmap and ORIENTATION show each.
- **Both repositories' ORIENTATION files say where things stand**, with no row still reading *Blocked* on something that has landed.
- **Everything handed back and tidied:** the flag `FREE`; 7105 in mock mode; `git worktree list` shows manifest-app's main checkout only;
  7100 on real GitHub, restarted from `.env`; the heartbeat deleted.
- **Your final report to Rich:** every commit, by job; every finding (`FE-n`, minors) and every *For Rich* item still open; the next plan
  in each repository; which tabs he can close.
