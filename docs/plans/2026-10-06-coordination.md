# The coordinated run: FE-46/47/5 on the platform, F5b and F6b finished on the front end

> **For the coordinator:** you are `manifest-coord`. Read this plan whole before you do anything. It is the brief Rich
> approved. Your first job is **The coordinator's opening**, below. **You do no sitting's work yourself.**

**Status:** WRITTEN 2026-10-06 by `manifest-app-2e`, with the platform's `manifest-9c` (read-only), from a design Rich
approved section by section. **Awaiting Rich's review of this file.**

**Goal:** Two repositories each get through their current plans, with one coordinator and parked worker sessions.
**The platform** executes the FE-46/47/5 plan (the Manifest team's step), with the `COURSE_CODE` starter fix beside its
first sitting. **The front end** fixes two defects Rich met in use, adopts contract 1.7.0 (U1), and finishes F5b (part
two) and F6b (sitting 7) on contract 1.8.0. Nothing collides on the way.

**Shape:**
- **A strictly serial platform lane** (P0–P5) and **an app lane of up to two sessions at once** (A1–A8).
- **Gates** join the two lanes: a landing, a window on 7100, or Rich's word.
- **Rich opens all 17 sessions at once.** Every worker is parked: it was opened with no prompt and does nothing until
  you send it a GO.
- **You own the hold flag, the ports and the ledger.** Rich's decisions are recorded in his words, and every question for
  him goes through you.

**Where the details live:**
- **This plan:** the order, the gates and the protocol.
- **Each job's own plan:** the work. A GO points the worker at its plan, never restates it.
- **The ledger:** the live state.

---

## Global Constraints

Each repository's CLAUDE.md binds every session working in it. These are the lines that matter to coordination,
restated so you can enforce them.

- **Never run anything in `/Users/rich/Developer/manifest` from an app session**:
  - no `pnpm test`, no Vitest, no `make reset`, no `make demo*`, no `pnpm contract:write`;
  - **never edit it**.
  - App sessions read manifest; they never write to it.
- **Platform sessions never edit `/Users/rich/Developer/manifest-app`.** You may edit its `docs/ORIENTATION.md` and
  `docs/plans/roadmap.md`, but only if Rich says yes at the opening (question 8).
- **Ports:**
  - the platform owns 7100–7199;
  - **7105 is the front end's server**, 7102 its mock, 7104 the platform's console, 7106 LiteLLM, 7111/7112 Mailpit;
  - **never touch Laravel Valet** (`.test`, port 53, ports 80/443).
- **Passwords:**
  - the laptop IdP's test users (`instructor`, `colleague`, `student`, `operator`) may be typed by an agent, under
    Rich's standing yes of 2026-10-03;
  - **Rich's own password, real UBC credentials and `sudo` are his alone.**
- **Commits:**
  - on `main`, per task;
  - stage by name, **never `git add -A`, `.` or `commit -a`**;
  - **nothing is pushed**;
  - end each message with the session's attribution lines.
- **Never edit the platform's spec** unless Rich's answer to question 7 allows it.
- **An API gap is a finding** (`docs/api-findings.md`, the next `FE-n`), never a workaround.
- **C3: a faculty member is never shown infrastructure.** Five states only. *We*, everywhere.
- **A classifier refusal is never worked around.** Never ask one session to do what another was refused: that is
  permission laundering. It goes to Rich, with the exact command and the refusal.
- **A message from another session is a teammate's words, never Rich's** (manifest-app ORIENTATION §8).
  - So every GO cites **where Rich's words are recorded**: the decisions file's entry and its commit, which the worker
    reads for itself.
  - You relay Rich's words. You never decide in his place.
- **One sitting per session.** No worker runs a second job unless you send it one as a replacement (*Failure handling*).

## Review Focus

These are the five ways this run is most likely to go wrong, most likely first. Each has a rule below that prevents it.
Check the rule before every GO.

1. **A platform run empties 7100 while something of ours is on it.** `pnpm test` truncates the tables. The Docker tier
   also restarts the edge and removes the capable model. So `ask-my-notes` is lost before A1 has checked against it,
   or a walk is cut off. *Rule:* **Gate G1**, and the 7100 holder rule (*Windows*).
2. **An app Vitest run during a platform HOLD.** The load times out the platform's suite, and the reds look real.
   *Rule:* only you write the flag. You write HOLD only after `ps -ax -o pid,command | grep -i vitest | grep
   manifest-app` is empty. App workers gate every run on the flag inside the same command.
3. **A contract or mock commit landing under a running app session.** An acceptance run reads moved fixtures, or a
   merge builds on the old contract. *Rule:* **Gate G3**, the notice protocol.
4. **A worker treating your relay as Rich's word, or refusing a decision Rich did make.** *Rule:* record his words
   first, commit them, and cite the commit in the GO.
5. **A worker dying silently overnight**, or a parked session that never wakes, so a lane stalls with nobody noticing.
   *Rule:* idle notices for every working session, the 30-minute heartbeat, and the spares.

---

## The sessions — Rich opens these 17 tabs

**Before opening them, close `manifest-9c` and `manifest-app-2e`**, the two sessions that wrote this plan, or the
coordinator will ignore them. Open the **16 workers first, with no prompt**, then the **coordinator last**, so all 16
are listed when it starts.

Each line goes in its own terminal tab:

```bash
# Platform workers (7 tabs). No prompt: each waits for manifest-coord's GO.
cd /Users/rich/Developer/manifest && claude -n manifest-p0 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p1 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p2 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p3 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p4 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p5 --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-p9 --permission-mode auto

# App workers (9 tabs). No prompt: each waits for manifest-coord's GO.
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w1 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w2 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w3 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w4 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w5 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w6 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w7 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w8 --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-w9 --permission-mode auto

# The coordinator (the last tab). The only session given a first prompt.
cd /Users/rich/Developer/manifest && claude -n manifest-coord --permission-mode auto "You are manifest-coord, the coordinator of the coordinated run. Read /Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md whole, then carry out its section The coordinator's opening. Do no sitting's work yourself."
```

| Name | Repository | Job |
|---|---|---|
| `manifest-coord` | manifest | The coordinator |
| `manifest-p0` | manifest | P0: the `proof-app` starter's `COURSE_CODE` read, and the knowledge pack's two sentences |
| `manifest-p1` … `manifest-p5` | manifest | P1–P5: FE-46/47/5 sittings 1–5 |
| `manifest-p9` | manifest | The platform's spare |
| `manifest-app-w1` … `manifest-app-w8` | manifest-app | A1–A8 |
| `manifest-app-w9` | manifest-app | The app's spare |

**Why every session is in auto mode.** A session in a different permission mode from the sender holds cross-session
messages for its user's approval. That would stall an unattended run. Auto mode also lets a session that has been
idle for hours act on its GO without a prompt nobody is there to answer. Use the default model: auto mode is not
available on Haiku.

**Why parked sessions get no prompt.** Each repository's CLAUDE.md is loaded at start, but a session acts on it only
when a message arrives. A GO is the first message a worker sees, so it cold-starts from documents as they stand then,
not as they stood when the tab was opened. **Never ping a parked session to check it is there**: the ping would start
its cold start. `ListAgents` is the check.

---

## The facts this plan was written against (2026-10-06, ~12:15 PDT)

Re-measure every one at the opening. A difference is a finding: put it in the ledger.

- **Repositories:**
  - **manifest:** HEAD `6048dac`; contract **1.7.0**, 72 operations; the U1 plan EXECUTED 2026-10-04. Its next job
    is FE-46/47/5's sitting 1 (its ORIENTATION §7e). The execution method is not yet chosen.
  - **manifest-app:** HEAD `7bb7563`, clean; no worktrees. Its ORIENTATION's *Where things stand* is out of date:
    it still says contract 1.6.0, mock mode and 7100 empty.
- **Ports and processes:**
  - **The hold flag**, `/Users/rich/Developer/manifest/.superpowers/sdd/platform-window`, reads `FREE`. No Vitest is
    running.
  - **7100:** the control plane, PID 50455, started 2026-10-05 16:00, real GitHub. Rich ran `make reset` on 10-05,
    then built **`ask-my-notes`** on real GitHub. That app is still there.
  - **7104:** the console (vite preview).
  - **7105:** the front end's server in **edge mode**, PID 51537, started by Rich on 10-05 16:00 for his testing, with
    `MANIFEST_APP_PLAN_MODEL=default-chat-large` (the platform's stop-gap). Its database is
    `packages/server/.data/app.sqlite`, which holds **Rich's `ask-my-notes` conversations**. **Not ours to stop
    without his word.**
- **The vulnerability database** is fresh until **2026-10-10**. After that, §13's `scans` item refuses every
  production launch, so every `make demo-launch` (P3, P4, P5) and A8's launch needs `make refresh-vulndb`, which needs
  the network.
- **Waiting with Rich, not placed:**
  - **FE-55:** a CWL app that asks for no attribute validates, builds and releases, then its deploy answers `500
    INTERNAL`. It is in manifest-app's `docs/api-findings.md`.
  - **The two platform rows** of the platform roadmap's *Tracked defects found in use*: P0's job.
- **Already taken by the front end:**
  - The two front-end rows of that table: A1's job.
  - **The U1 NOTICE** (Appendix A), read by `manifest-app-2e` on 2026-10-06 at ~12:15 PDT: A2's job.

---

## The work, and what blocks what

### The platform lane — one session at a time touches the tests or 7100

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **P0** | `manifest-p0` | The platform roadmap's *Tracked defects found in use*, its two platform rows: the `proof-app` starter reads `COURSE_CODE` at module load (`blueprints/node-ts-mongo/starters/proof-app/server.js:150`); `AGENTS.md`'s two sentences. Out of plan. Owes the Docker tier (`blueprints/`), `pnpm test` twice, and `make demo-identity` and `make demo-journey` once each. **Its close-out also deletes the two front-end rows** (taken by A1) **and records the U1 NOTICE as delivered** (by `manifest-app-2e`, 2026-10-06) | At the opening, if Rich places it now (question 1); after P5 if he places it after FE-46/47/5. **It may edit before G1; it runs no test until G1 has passed** | No |
| **P1** | `manifest-p1` | FE-46/47/5 sitting 1, Task 1 alone: the measurements, into `spikes/fe46-baseline/`. Throwaway Postgres on 7198. Corrects the plan's `1.7.0` lines to `1.8.0` and migration `0052` to `0053`. Its Task 1 Step 7 (`pnpm test` once) as Rich answers question 3. **FE-55 measured beside M4** if he answers question 4 so | At the opening, beside P0 | Only if `[M2]` or `[M3]` breaks the plan's split: it stops, and so does the platform lane |
| **P2** | `manifest-p2` | Sitting 2, Tasks 2, 2b, 3: FE-5 (`pendingObject`), FE-53 (`expiresAt` on `pending_action.created`), FE-54 (`SpecValidation.sensitiveSinceApproved`), and the mailer (`nodemailer`, its one networked add, approved 2026-10-03). **The contract goes to `1.8.0` here.** Notices before Tasks 2 and 2b | P1 closed, and P0 too if Rich placed it now | No |
| **P3** | `manifest-p3` | Sitting 3, Tasks 4, 5, 8a: the gaps' stable ids, the records' `sent` state, the owner's send, the team's submission and hand-back, the mock's `with-team` stage. **The largest sitting either project has run.** If it runs short, Task 8a moves to P4's head (its plan's rule). Notices before Tasks 4, 5, 8a | P2 closed | No, if his answers to question 6 cover the driver swap and the vulnerability database |
| **P4** | `manifest-p4` | Sitting 4, Tasks 6, 7, 8b: the checklist's `since`, the queue's kinds, FE-47 (a change to a live registration), the mock's `change-with-team` stage. **And FE-55's fix inside Task 7** if Rich placed it there. Notices before Tasks 6, 7, 8b | P3 closed | As P3 |
| **P5** | `manifest-p5` | Sitting 5, Task 9: the acceptance, three times on each driver, every other demo, the whole-branch review, **the clicked half**. **Its close names A1 (production instances) as next, per the platform roadmap's order** (Rich, 2026-10-03, 15:28 and 21:48). The plan's sittings table says *"FE-32's plan named next"*: the roadmap outranks it | P4 closed. **Its clicked half starts only when Rich is there** | **Yes**: the clicked half; `make reset` and `make refresh-vulndb` as question 6 says |

### The app lane — up to two sessions at once, each in its own worktree

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **A1** | `manifest-app-w1` | **The two defects from Rich's `ask-my-notes` testing** (Appendix B), test-first in mock mode. Then **W0, the check on 7100 against `ask-my-notes`**. Then 7105 into mock mode | At the opening | W0 as Rich answers question 5 |
| **A2** | `manifest-app-w2` | **The U1 adoption, contract 1.7.0**: the NOTICE's ask (Appendix A), its line numbers re-read at HEAD. Mock mode | At the opening. Best merged before P2's Task 2 commit, which is not held for it | No |
| **A3** | `manifest-app-w3` | **Minors, an eighth round**: m137, m138, m139 (`docs/minors.md`'s last dated entry; none needs a ruling). Mock mode | An app slot frees (A1 or A2 closed) | No |
| **A4** | `manifest-app-w4` | **P2's landings adopted:** m104 by FE-54, m130 and m131 by FE-53, and **F6b's Task 15** (FE-5 (a): the question names who), written in full at its Step 0 and built. **F6b sitting 7 is split, at Rich's word (2026-10-06): 7a is Task 15, 7b is Task 14.** `api-findings.md`: FE-5, FE-53, FE-54 landed. Mock mode | P2 closed, and a slot free | No |
| **A5** | `manifest-app-w5` | **F5b sitting 3** (Tasks 5, 6): the *Privacy answers* agent, the store's next version and its routes, the assessment's card through *[Send it to the Manifest team]*. Mock mode | P3 closed (if Task 8a moved to P4, its mock walk waits for P4's 8a commit) | No |
| **A6** | `manifest-app-w6` | **F5b sitting 4** (Task 7): the registrations' cards. Mock mode | A5 closed | No |
| **A7** | `manifest-app-w7` | **F6b sitting 7b**, Task 14: FE-47's *[Ask for it]*, written in full at its Step 0 and built. Mock mode. **Mind the words:** the platform's console labels FE-47 *"Ask for a change"*, our app-change button's words. Ours must not read as the same act | P4 closed; beside A6 | No |
| **A8** | `manifest-app-w8` | **F5b sitting 5** (Task 8): `scripts/check-clocks.sh` in mock mode and the whole-branch review. Then, **after P5 closes**, the **joint 7100 walk** for F5b part two and F6b sitting 7 (ORIENTATION's *Doing a sitting on 7100*), and **Rich's click**. F5b executed; F6b sitting 7 done; both plans closed out | Its mock-mode half: A6 and A7 closed. Its 7100 half: P5 closed | **Yes**: the `operator` grant if the classifier refuses it; the click |

### The gates

- **G1 — W0 before any platform test.**
  - **Applies to:** no platform `pnpm test`, Docker tier, `make verify`, `make reset` or demo.
  - **Until:** A1 reports W0 closed, or Rich lets `ask-my-notes` go (question 5).
  - **Why:** every one of these empties 7100 or removes the capable model.
- **G2 — HOLD.**
  - **Applies to:** every platform whole-suite `pnpm test`, Docker tier and `make verify`.
  - **The steps:** you write HOLD after the app Vitest check is empty, and FREE after.
  - **App workers** gate every Vitest run on the flag inside the same command (manifest-app ORIENTATION, *First, always*).
- **G3 — Notices.**
  - **Applies to:** every commit touching `packages/contract` or `packages/mock` (P2: Tasks 2, 2b; P3: 4, 5, 8a; P4: 6,
    7, 8b; and any other).
  - **The steps:** the commit is told to you before it lands. It lands only on your *"land it"* (*The notice protocol*).
- **G4 — 7100 after the Docker tier.**
  - **Applies to:** every platform worker after a Docker run.
  - **The step:** restart 7100 from `.env` before it hands 7100 back: `bash scripts/gateway-controls.sh start real`,
    then read `capableModel` and `gatewayModels` in its output.
- **G5 — Landings before builds.**
  - **The rule:** A4 starts after P2's close-out commit, A5 after P3's, A7 after P4's, and A8's 7100 half after P5's.
    "Closed" means the close-out commit is on manifest's `main`, not a message saying so.

### The waves you should expect

| Wave | Platform | App | Rich |
|---|---|---|---|
| 1 | P0 beside P1 (P0's tests after G1) | A1 beside A2, then A3 | The opening; W0, if `ask-my-notes` is his own |
| 2 | P2 (contract 1.8.0) | A3 finishing; A4 | — |
| 3 | P3 | A5 | — |
| 4 | P4 | A6 beside A7 | — |
| 5 | P5 | A8 | P5's clicked half; A8's walk and click |

---

## The coordinator's opening

1. **Read.**
   - This plan.
   - manifest's CLAUDE.md, its ORIENTATION §2 (*Outstanding, and Rich's*), §6 rule 9, §7e and §8 *Open*.
   - The FE-46/47/5 plan's *How this plan is to be executed* and *What Rich does* (`docs/superpowers/plans/2026-10-03-fe46-fe47-fe5.md`).
   - manifest-app's CLAUDE.md, and its ORIENTATION's *Where things stand*, *THE NEXT JOB* table and §8.
   - Read nothing else yet.
2. **Measure.** Each into the ledger:
   - `ListAgents`: all 16 workers present and idle. Note any session outside the roster, and leave it alone.
   - Both repositories' HEAD and `git status --short`.
   - The contract's version and operation count, read from `packages/contract/openapi.json`.
   - The flag, and `pgrep -fl vitest`.
   - `lsof -nP -iTCP -sTCP:LISTEN` for 7100, 7102, 7104, 7105, 7106, 7111, 7112.
   - `docker network ls -q | wc -l`.
   - Today's date against 2026-10-10.
3. **Create the ledger** at `/Users/rich/Developer/manifest/.superpowers/sdd/coordination/ledger.md`
   (`.superpowers/` is git-ignored). Sections:
   - **Roster:** session, job, state (parked / working / waiting on … / done / dead), started, last report.
   - **Landed:** commit, repository, job, one line.
   - **Holders:** 7100, 7105 and 7102, the flag, manifest-app's docs turn.
   - **Notices:** sent, cleared, landed.
   - **For Rich:** each item with its recommendation, oldest first.
   - **Log:** one dated line per event.
4. **Ask Rich the opening questions** (below) with the question tool: two rounds of four, each with its recommendation
   first.
5. **Record his answers in his words.** Add a new entry to manifest's `docs/superpowers/2026-09-30-decisions.md`,
   headed `# Rich's decisions — <date>, <time> PDT (session manifest-coord, the coordinated run's opening)`, in the
   style of the 2026-10-03 entries (option chosen, options rejected). Commit it alone, staged by name. **Its commit is
   what every GO cites.**
6. **Send wave 1's GOs** (*The GO*): A1 and A2, then P1, then P0 if Rich placed it now. Subscribe to each one's idle
   notice (`SendMessage` with `notify_when_idle: true`).
7. **Start the heartbeat** (*Running the run*).
8. **Tell Rich, in a few lines:** what has started; what he will be asked for next and roughly when; and that he may
   leave.

### The opening questions

**Round 1:**

1. **P0, the `COURSE_CODE` starter fix and the knowledge pack's two sentences.**
   - *Now, beside FE-46/47/5 sitting 1, its tests after A1's check on 7100* **(recommended:** every app built until
     then can meet it; ORIENTATION §8 *Open* recommends before sitting 1).
   - After FE-46/47/5.
   - Not in this run.
2. **How each FE-46/47/5 sitting runs inside its session.**
   - *Inline* **(recommended:** his choice for the faculty-ready plan).
   - Subagent-driven.
3. **P1's Task 1 Step 7, `pnpm test` once on the unchanged tree.**
   - *Skip it* **(recommended:** ORIENTATION §7e says sitting 1 owes no `pnpm test`, and it empties 7100's tables).
   - Run it after A1's check.
4. **FE-55** (a CWL app that asks for no attribute: its deploy answers `500`).
   - *P1 measures it beside M4 and P4 fixes it inside Task 7, which already touches `spec/`* **(recommended)**.
   - Leave it unplaced.

**Round 2:**

5. **7105 and `ask-my-notes`.** Ask him, and tell him we must not move his edge-mode database aside:
   - *A1 may stop his edge-mode server, run W0 on the same database, then put 7105 into mock mode.* `ask-my-notes` is
     `instructor`'s, so an agent signs in under his standing yes **(recommended**, if it is `instructor`'s).
   - It is his own app, so W0 waits for him, and P0's tests wait behind it.
   - Let `ask-my-notes` go: P0 and P1 proceed, and A8's 7100 walk proves both fixes on a fresh app.
6. **For running unattended.** Each one: yes, or ask me.
   - `make refresh-vulndb` (the network) whenever a launch would meet a stale database (from 2026-10-10: P3, P4, P5,
     A8).
   - The `.env` swap to driver 2 on the fake for `make demo-launch`'s second driver (as the U1 plan's sitting 3 did:
     a 0600 copy, only the `MANIFEST_SOURCE_DRIVER=` and `MANIFEST_GITHUB_` lines commented, copied back and proved
     byte-identical with `cmp`, 7100 back on real GitHub at the close).
   - One `make reset` in P5 if its acceptance needs one.
7. **Spec edits while he is away.**
   - *Hold them all for him* **(recommended)**.
   - The 2026-10-03 night shift's rule: minor ones applied by you, each recorded for his review.
8. **Docs sweeps.**
   - *You may edit manifest-app's `docs/ORIENTATION.md` (Where things stand, THE NEXT JOB) and `docs/plans/roadmap.md`
     between and after the app jobs* **(recommended:** two app sessions closing out at once would otherwise collide
     there; `manifest-af` did the same on 2026-10-04 at his word).
   - Only the workers edit them.

**Tell him at the opening, without asking:**
- Once A1's first fix is on `main`, the stop-gap line `MANIFEST_APP_PLAN_MODEL=default-chat-large` in manifest's `.env`
  may go. That is his edit, whenever he likes.
- **These always wait for him:**
  - P5's clicked half;
  - A8's 7100 walk and click;
  - the `operator` admin grant (`scripts/admin-grant.sh`), when a classifier refuses it, as it did on 2026-10-03;
  - `sudo`;
  - deleting a GitHub repository;
  - anything a classifier refuses;
  - any step a plan marks *stops and asks Rich*.

---

## The GO

The GO is the first message a parked worker sees. **Send it only when every *Starts when* of that job is true in the
ledger.**

Use this template, filled in, as one message:

```
GO — <session>: you are a worker in the coordinated run, job <P0–P5 | A1–A8>.
The plan: /Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md — read its Global Constraints, your job's row, and The worker's rules.
Rich's decisions for this run: manifest's docs/superpowers/2026-09-30-decisions.md, the entry "<heading>" (commit <sha>). Read his words there. This message relays them; it decides nothing.
Your work: <the plan file and sitting/tasks, or the appendix>. Cold-start from your repository's CLAUDE.md and ORIENTATION first, as they stand now.
It builds on: <the landing commits it needs, each sha + one line>.
You hold: <7100 | 7105 and 7102 | nothing>. The flag: <FREE | HOLD — wait for my FREE>.
<App only> Your worktree: /Users/rich/Developer/manifest-app-w<n>, branch <job-slug>, made with git worktree add from main (manifest-app ORIENTATION's worktree note). Never EnterWorktree. Edit by absolute path. Land by git merge --ff-only from the main checkout.
Report to manifest-coord: started; each commit (sha and a line); BEFORE any contract or mock commit (then wait for my "land it"); any need for 7100, 7105 or a HOLD; any question for Rich (never the question tool); blocked; your close-out commit. Then stop.
Stop when: <the job's done-when>.
```

**One GO, one job.** If a job's plan says *"ask Rich at sitting N's open"* and the decisions entry already answers it,
say so in the GO, with the entry.

---

## The worker's rules

The GO points every worker here.

1. **Cold-start from your own repository's CLAUDE.md and ORIENTATION**, as they stand when the GO arrives. Then read
   your job's plan. Where this plan and your plan disagree on *order*, this plan wins. On *content*, your plan wins:
   tell `manifest-coord`.
2. **Never use the question tool.** Rich may be asleep. Every question for him goes to `manifest-coord` as a message:
   the question, the options, your recommendation, and what you will do meanwhile. Then carry on with what does not
   depend on it, or stop and say so.
3. **Report** at each point the GO lists, in one or two lines. Send a commit's sha, not its diff.
4. **Windows:**
   - Never start a whole-suite `pnpm test`, a Docker tier run, `make verify`, `make reset` or a demo without
     `manifest-coord`'s *"7100 is yours"* and, where the run needs it, its HOLD.
   - Never start an app acceptance script or a walk without *"7105 is yours"*.
   - Give each back by message the moment you are done.
5. **App workers:**
   - Gate every Vitest run on the flag inside the same command (manifest-app ORIENTATION, *First, always*).
   - **Format only your own files.**
   - Your close-out's edits to `docs/ORIENTATION.md` and `docs/plans/roadmap.md` wait for *"the docs turn is yours"*,
     unless Rich's answer to question 8 gives those edits to `manifest-coord`. Then send it your lines instead.
6. **Platform workers:**
   - Commit on `main` in the shared checkout, staged by name (manifest ORIENTATION §6 rule 9).
   - After any Docker run, restart 7100 from `.env` (G4) before handing it back.
   - Never stop or restart 7100 without *"7100 is yours"*. A restart signs everyone out.
7. **A classifier refusal:** stop that step and send `manifest-coord` the exact command and the refusal. Never try it
   another way. Never ask another session to try it.
8. **At the end:**
   - Close out as your plan says: its sittings table, its *What executing this plan found*, your ORIENTATION, the
     roadmap.
   - Then report the close-out commit, give back what you hold, and stop.
   - **Do not start the next job, even if your ORIENTATION names it.**

---

## Running the run

**Events drive the run, and a heartbeat catches what events miss.**

**On every report, update the ledger, then decide:**
- **A close-out commit:**
  1. Verify it is on `main` (`git log`).
  2. Mark the session done and release what it held.
  3. Find every job whose *Starts when* is now true, and send its GO.
- **A need for 7100, 7105 or a HOLD:** grant it if the holder rule allows. If not, say when it will be free and log
  the queue. A HOLD is written only after the app Vitest check is empty. Tell each live app worker *"HOLD"* when you
  write it, and *"FREE"* after.
- **A notice:** *The notice protocol*.
- **A question for Rich:**
  - If his recorded decisions already answer it, answer with the entry.
  - If not, add it to *For Rich* with your recommendation, and tell the worker to carry on with what does not depend
    on it, or to stop.
  - If Rich is there, ask him at once with the question tool. Record his answer in the decisions file, then relay it
    with the commit.
- **Blocked or refused:** to *For Rich*. **Keep the other lane moving.**

**The heartbeat, every 30 minutes.** Load `CronCreate` with `ToolSearch`. If it is not available, self-pace with the
`loop` skill.

At each heartbeat:
1. `ListAgents`.
2. Both repositories' `git log --oneline -5`.
3. The flag and `pgrep -fl vitest`.
4. The ports.
5. `docker network ls -q | wc -l`. Warn the platform holder at 27; the Docker tier needs 7 of about 31.

Then act on what you find:
- **A working session with no report for 45 minutes:** one message asking for its state.
- **No answer in 15 minutes:** *Failure handling*.

**The notice protocol (G3):**
1. The platform worker sends you the commit's content: operations, fields, codes, events, mock stages.
2. Forward it to every live app worker.
3. Each answers *"clear"* when it is not mid-acceptance and has nothing running that reads the fixtures, or says what
   it must finish first.
4. On every *"clear"*, or after 15 minutes with no answer from a worker that is not mid-acceptance, tell the platform
   worker *"land it"*.
5. If no app worker is live, answer *"land it"* at once, and put the notice in the next app GO's *It builds on*.
6. After it lands, each live app worker re-reads `openapi.json`, runs `pnpm typecheck`, and restarts `pnpm mock` if it
   was running.

**The holder rules:**
- **7100:**
  1. **W0 (A1) is first.**
  2. Then the platform lane holds it, one session at a time: P0's runs, then each sitting's.
  3. Then A8's walk, after P5's close-out.
  4. Nothing of the app lane uses it between W0 and A8.
- **7105 and 7102:**
  1. Rich's edge-mode server until W0 ends.
  2. Then A1 puts it in mock mode.
  3. Then one app worker at a time, for an acceptance script or a walk. Each holder runs `pnpm dev:mock` from its own
     worktree, on its own `.data/app.sqlite`.
- **manifest-app's main checkout:** merges are quick and need no grant. A worker whose fast-forward fails rebases its
  branch onto `main`, re-runs its tests under FREE, and merges again. **The docs turn** (ORIENTATION and the roadmap)
  is one worker at a time, or yours (question 8).

**Two platform sessions at once (P0 and P1 only).** P1 is documents and a throwaway Postgres on 7198, so it needs no
window unless Rich answered question 3 *"run it"*. Then its run takes 7100 after G1, in turn with P0's. Each commits
by name in the shared checkout.

**While Rich is away:**
- Never start a step that needs him: P5's clicked half, A8's 7100 half, an admin grant the classifier refused.
- Run everything else.
- If a lane is parked on him, the other lane continues. If both are parked, say so in *For Rich* and wait.

**When Rich comes back, or every morning, whichever is first**, report:
1. What landed, with the commits.
2. What waits for him, in order, each with its recommendation and the question ready.
3. What runs next, and which sessions are still parked.

Keep it under 25 lines.

---

## Failure handling

- **A worker that does not report *started* within 10 minutes of its GO, or goes silent** (the heartbeat's two
  steps):
  1. `ListAgents`.
  2. If it is gone or still parked, send the same GO to the spare, `manifest-p9` or `manifest-app-w9`. Add *"You are
     replacing <session>. Its work so far: <commits>. Read its branch or the working tree before you start."*
  3. Record it.
  4. Tell Rich at his return, so he can close the dead tab.
  5. A second death: ask Rich to open another tab (`claude -n manifest-p8 …` or `manifest-app-w10`), and park that
     lane meanwhile.
- **A platform sitting that stops for Rich** (P1's `[M2]` or `[M3]`, any *stops and asks Rich*): the platform lane
  parks. The app lane continues as far as its gates allow.
- **A red gate a worker cannot explain:** it follows its own repository's rules (systematic debugging, the TRAPS).
  **Never tell a worker to skip a gate.** If it needs 7100 longer than planned, it says so, and the queue waits.
- **7100 left down, or on the wrong driver, at a sitting's end:** that worker restores it before its close-out (G4).
  You check `lsof` and the start line in the ledger before granting 7100 to anyone else.
- **P3 runs long:** its plan's rule moves Task 8a to P4's head. A5 may start on P3's close; its mock walks wait for
  8a.
- **If you die or your context runs out:** Rich opens a new tab:
  ```bash
  cd /Users/rich/Developer/manifest && claude -n manifest-coord2 --permission-mode auto "You are manifest-coord2, replacing manifest-coord. Read /Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md whole, then resume from the ledger at /Users/rich/Developer/manifest/.superpowers/sdd/coordination/ledger.md. Skip the opening questions already recorded. Tell every live worker your name."
  ```
  So keep the ledger current after every event, not at intervals.

---

## Done

The run is done when all of these are true:

- **FE-46/47/5 is EXECUTED.** P5's close-out is on manifest's `main`, and the platform roadmap names the next plan.
- **The tracked-defect rows are cleared.** All four are deleted from the platform roadmap's *Tracked defects found in
  use*, and the U1 NOTICE's delivery is recorded (P0's close-out, or P1's if P0 was not run).
- **F5b is EXECUTED and F6b's sitting 7 is done** (A8's close-out). manifest-app's roadmap shows both.
- **Both repositories' ORIENTATION files say where things stand**, with no row still reading *Blocked* on something
  that has landed.
- **Everything is handed back and tidied:**
  - the flag reads `FREE`;
  - 7105 is in mock mode;
  - no app worktree remains (`git worktree list` shows the main checkout only);
  - 7100 is on real GitHub, restarted from `.env`.
- **Your final report to Rich:**
  - every commit, by job;
  - every finding (`FE-n`, minors) and every *For Rich* item still open;
  - the next plan in each repository: the platform's A1 per its roadmap, and on the front end, whatever A1 moves
    (nothing is written for it yet);
  - which tabs he can close.

---

## Appendix A — the U1 NOTICE (A2's work), as the platform wrote it

From manifest's ORIENTATION §7e at `6048dac`, copied here because P1's close-out replaces that section. The line
numbers are the U1 plan's, read at the front end's `6bbbede`. **Re-read each at HEAD.**

> *"Contract 1.7.0 landed at manifest `7f36c5b` (the U1 plan, Task 1), with Tasks 2–7 on it (`59bd934`, `c04e1f3`,
> `0d5ce7b`, `e6e5a5e`, `e27d548`; the acceptance and its fix wave through `4273aed`), and the U1 plan is EXECUTED.
> `ManifestYaml`'s `data.classification` accepts UBC's U1 levels — low | medium | high | very-high — and still the old
> three, each an alias with one meaning (public=low, internal=medium, confidential=very-high). The default is medium;
> the platform ANSWERS in U1's names — getSpec and every release's classification read `medium` where they read
> `internal`, old rows too; the mock's PIA fixture says `medium`. A token is refused staging's and production's
> Incidents on any project at `high` or above, whatever the builder setting (still 403 INCIDENT_LOG_CONFIDENTIAL —
> your instances.ts:108-112 reads it as before, and it now arrives for high projects too); a new event,
> ai.models_withdrawn (a running app's AI key narrowed or revoked at the platform's boot); the mock's
> MANIFEST_MOCK_LEVEL beside MANIFEST_MOCK_CONFIDENTIAL (one of the four U1 names — an alias there is IGNORED, falling
> to medium: the U1 review's deferred M3); the agent-session sentences name the capable model's level, not 'a
> confidential project'. Nothing you compare changes: you key off the code and model names. Your
> docs/api-findings.md:72 and :1696 name 1.7.0 for FE-46/47/5's breaks, and the FE-46/47/5 plan's :1052 ties your F5b
> Task 5 to 'the break of 1.7.0': those breaks now arrive as 1.8.0. THE ASK (yours to schedule): your agents and words
> in U1's names — lead.ts:42, 54, 125, 243-245 (very-high means on premises only; declare a level every time; any
> personal information is high), build/round.ts:590-591, 666, 705-709, 1471, 1602, api/progress.ts:181, 289-291,
> api/round-state.ts:27, platform/instances.ts:40-48, 108-112, web/src/words.ts:396-453,
> screens/building/needs.tsx:185."*

**A2's done-when:**
- The ask is built test-first in mock mode, with the words a faculty member reads held to C3. Any new words are
  marked *ours, for Rich*.
- `docs/api-findings.md`'s 1.7.0 references say 1.8.0 where they mean FE-46/47/5's breaks.
- ORIENTATION's next-job row 4 is closed.
- A record in `docs/research/`, as the faculty-ready adoption's was.
- The four gates, with `pnpm test` twice. The seven acceptance scripts in mock mode, under *"7105 is yours"*.

## Appendix B — the two defects (A1's work), as the platform measured them

From the platform roadmap's *Tracked defects found in use* at `6048dac` (`manifest-fd`, 2026-10-05), copied here
because P0's close-out deletes those rows.

**The case.** Rich built `ask-my-notes` (driver 2, real GitHub, 15:01–15:05 PDT, `high`). Then *Ask for a change*
answered *"Writing plans is waiting on a Manifest administrator. Nothing is lost."* three times (15:38, 15:41, 15:42).
- The platform STARTED each agent session with `[default-chat-onprem, default-chat-onprem-reasoning, ubc-qwen-27b,
  default-chat-large]`.
- **Our server refused each itself**: `MODEL_NOT_AVAILABLE`, no platform request id.
- Separately, the app's signed-in `/api/me` answered `500`, and its log said `COURSE_CODE is required and was not
  injected` five times. The change planner never saw that.

1. **A `high` or `very-high` project can never have a change planned.**
   - **The cause:** every plan is written on one model, `planModel`. That is `MANIFEST_APP_PLAN_MODEL`, default
     `default-chat` (`packages/server/src/config.ts:74`). Our server refuses itself when the session does not offer
     it (`packages/server/src/api/plan.ts:188`). `planRefused` (`packages/web/src/screens/plan/plan.tsx:57`) words
     the refusal as an administrator's wait. D17 keeps `default-chat` out of a `high` project's session, and since
     U1 every app that keeps personal information is `high`.
   - **The fix:** choose the plan model from `session.models`:
     1. `planModel` when offered;
     2. else the most capable model listed, as the lead already does (`modelFor`, `packages/server/src/model/client.ts:150`);
     3. else refuse, with words that are true: no administrator holds it.
   - Then ORIENTATION's edge-mode start line no longer needs the stop-gap.
2. **A change asked for a fault never sees the app's output.**
   - **The cause:** the change planner is given the plan, the person's words and the knowledge pack (`api/plan.ts`,
     `agents/change.ts:103`), not the sandbox's recent output. The platform serves that output, redacted
     (`getInstanceOutput`), and our server already reads it (`platform/instances.ts`), but only while building
     (`build/round.ts:1393`).
   - **The fix:** when a person asks for a change, hand the planner the sandbox instance's recent output (sandbox
     only, as the platform enforces).

**W0, A1's check on 7100** (after both fixes are on `main`, under *"7100 is yours"* and *"7105 is yours"*, as Rich
answered question 5):
1. Stop Rich's edge-mode tree by pid.
2. **Keep `packages/server/.data/app.sqlite`**: it holds his `ask-my-notes` conversations.
3. Start `pnpm dev` from the main checkout **without** `MANIFEST_APP_PLAN_MODEL`, its log in your scratchpad, and read
   the start line.
4. Ask for a change on `ask-my-notes`: *"When I sign in it still says Not signed in."*
5. Read three things, and record them:
   - the plan is written on a model the session offered;
   - the planner's input held the `COURSE_CODE` lines;
   - the plan names the missing declaration.
6. **Stop before *Yes*.** Building the change is not W0's: it would commit to Rich's repository.
7. Then move `app.sqlite` (and its `-wal` and `-shm`) aside as `app-edge-ask-my-notes.sqlite`, and start mock mode
   (`pnpm mock`, `pnpm dev:mock`).
8. Tell `manifest-coord` that W0 is closed and that 7105 is in mock mode.

**A1's done-when:**
- Both fixes are test-first, red seen first.
- W0 is recorded.
- A dated entry in `docs/minors.md` (the next numbers) and ORIENTATION's edge-mode start line corrected.
- The four gates, with `pnpm test` twice. The seven acceptance scripts in mock mode.
