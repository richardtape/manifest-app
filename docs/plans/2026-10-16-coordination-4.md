# The fourth coordinated run: FE-32's first sitting and a fresh review on the platform; the administrator's console's next plan (P11b) beside; a twelfth minors round on the front end

> **For the coordinator:** you are `manifest-coord6`. Read this brief whole, then the sections of the earlier briefs it names (*What
> carries over*). Your first job is **The opening**, below. **You do no sitting's work yourself.** `manifest-coord5` (the third run's
> coordinator) has finished; its run is DONE. You do not wait for a GO from it, but tell it you have started (*The opening*, step 1).

**Status:** WRITTEN 2026-10-16, ~15:15 PDT, by `manifest-coord5`, at Rich's request. He asked what comes next for the platform, the
console and the app (~15:00), and was given four sets: FE-32's sitting 1, a P11b plan, a twelfth minors round, and a coordinator with
this brief. He then asked: *"Please help me write the commands I need to run to set up all of those 4 next sets. i.e. what tabs I need
to open, what commands to run in those tabs, etc."* That is his yes to the four, recorded in manifest's
`docs/superpowers/2026-09-30-decisions.md` (the entry dated 2026-10-16 ~15:10, **`4cb1f2c9`**). **His
delegation continues** (`6c9949a`: settle routine questions, record the reasoning; spec changes, host changes and anything irreversible
stay his). **There are no opening questions.**

**Goal:** the platform starts **FE-32, an agent can add a dependency** (`docs/superpowers/plans/2026-10-03-fe32-dependencies.md`,
approved 2026-10-03, `2d74a5d`/`933bdfa`): **its sitting 1, Task 1 alone, the measurements**. Then a **fresh review** of the plan against
those measurements, before Rich decides spec actions A and B for sitting 2. Beside it, a documents-only session **writes P11b**: the
administrator's console served through the edge on the real platform. The same reviewer then reviews that plan. The front end does **a
twelfth minors round** in mock mode.

**Shape:** smaller than the third run. **One platform code session** (FE-32's sitting 1) on 7100 and the test tiers. **A documents lane**
(P11b's plan, then the reviews). **One app session** in its own worktree. **Hatchery** is another project sharing the machine and the
flag (*Hatchery*, below). Every worker is parked until your GO.

---

## What carries over

**The first run's plan**, `/Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md` (approved by Rich 2026-10-08), binds
this run in these sections, **with this brief's names in place of that one's**: **Global Constraints** (29–62), **Review Focus** (64–80),
**The GO** (322–344; its *"The plan:"* line names THIS brief and those sections), **The worker's rules** (346–379, whole), **Running the
run** (381–456: the heartbeat, the notice protocol, the holder rules, *While Rich is away*, *When Rich comes back*), **Failure handling**
(460–483, with this brief's spares).

**The second run's brief**, `/Users/rich/Developer/manifest-app/docs/plans/2026-10-13-coordination-2.md`: its *What the first run learned*
(44–62).

**The third run's brief**, `/Users/rich/Developer/manifest-app/docs/plans/2026-10-14-coordination-3.md`: its **What the second run learned**
(47–84, whole) and its **gates** (165–184), as re-stated under *The gates* below.

**The third run's ledger** (`manifest/.superpowers/sdd/coordination/ledger.md`, which you move to `ledger-run3.md`; `ledger-run2.md` and
`ledger-run1.md` are the earlier runs'). Read its **HANDOVER STATE**, its *Roster*'s *not ours* row (the Hatchery sessions and their
rules), and the last ~60 lines of *Log*.

**Not carried:** the earlier rosters, facts, job tables, waves and Done lists. This brief has its own.

### What the third run learned (do these)

- **The lock is the flag file** `/Users/rich/Developer/manifest/.superpowers/sdd/platform-window` (`HOLD` or `FREE`). **Only you write it.**
  Write HOLD only when `pgrep -f 'node.*[v]itest' | wc -l` reads 0. The pattern must never match its own command line: plain `vites[t]`
  counts any shell whose command line contains the word. **Read it back after every write.** One write failed silently when a short Vitest
  slipped in between the check and the write. The write:
  `F=…/platform-window; [ "$(pgrep -f 'node.*[v]itest' | wc -l | tr -d ' ')" = 0 ] && printf 'HOLD\n' > $F; cat $F`.
- **Always know who holds the lock and who waits on FREE**, and say both in HANDOVER STATE. A holder gives the HOLD back to you in one
  line: what stopped, anything half-done, and the machine (Vitest count, `mf-` containers, networks). Verify that line, then write FREE and
  tell everyone waiting, Hatchery included.
- **Rich may put another project first for a day.** On 2026-10-16 he said *"I have a pressing need for hatchery work to take precedence
  today"* (`c5b77ac8`). Then:
  - pause Manifest at its first SAFE point (let a running demo end: a stopped redeploy can leave staging mid-move);
  - write FREE;
  - let light work go on (single unit files, typecheck) once the other side agrees;
  - give the other side short gaps BETWEEN Manifest's steps, never during a measurement or a timed demo (`make demo-capacity`'s
    replacement checks, `make demo-load`), because a red there costs a whole re-run.
- **A neighbour's pattern kill takes our servers.** Hatchery's `pkill -f vite` killed the console preview on 7104, which had been up since
  5 Oct. Every session stops servers by its own recorded pid or by port, never by pattern; nobody runs `pkill -f vitest`. **Check 7104,
  7105 and 7102 at every heartbeat.** 7104 is part of the machine as found: a sitting that restarts it leaves it running.
- **A red-first run can hang**: a test of a loop, run against the looping code, never returns, and Vitest's timeout cannot fire. Run such a
  red one test at a time, in its own process group, killed whole after a bound; that kill is its red.
- **Peers stamp times ahead of the clock** (by 2–8 minutes on 10-16). Log the time from your own `date`, noting theirs.
- **Rich's clicked halves:**
  - Open each with a message headed **⚠ BLOCKED ON YOU**, with the link and the login (`instructor` / `instructor`) in the reply text
    itself, plus a `PushNotification`. A worker's push may not reach his phone.
  - Once he has said he will click, no cut-off. Before that, a worker may park the click after ~10–15 min and go on with the rest.
  - His clicked half may come before the acceptance when he is at the machine (decision 13): record it against the commit; re-ask him
    only if the fix wave changes what he saw or pressed.
- **The review of a plan that took a load-bearing fix can be read-only and beside the tier**, but a red that might be the fix is A/B'd
  (the old code against the new) before it is called pre-existing (B7). A flaky case is never relaxed when relaxing it could hide an
  undercount; file it as a tracked-defect candidate (decision 17).
- **Close finished sessions** (Rich asked, 10-15): `kill -TERM` by PID, **each verified first** with
  `ps -ax -o pid=,command= | grep -E '^ *[0-9]+ claude -n <name> '`. Never a session outside the run.

---

## The sessions — Rich opens these tabs (each waits for your GO)

| Name | Repository | Job |
|---|---|---|
| `manifest-coord6` | manifest | The coordinator (you) |
| `manifest-fe32-s1` | manifest | **FE32-1**: FE-32's sitting 1, Task 1 alone (the measurements) |
| `manifest-review4` | manifest | **REV4**: fresh read-only reviews: FE-32 against sitting 1's measurements, then P11b's plan (documents only) |
| `manifest-p11b-plan` | manifest | **P11BP**: P11b's plan, the administrator's console through the edge on the real platform (documents only) |
| `manifest-app-minors12` | manifest-app | **MIN12**: a twelfth minors round (mock mode) |
| `manifest-spare3` | manifest | The platform's spare (optional; Rich may open it only when asked) |
| `manifest-app-spare3` | manifest-app | The app's spare (optional; as above) |

**FE-32's later sittings** (`manifest-fe32-s2` … `-s5`) are asked of Rich once the review is done and he has decided spec actions A and B
(G6). **P11b's build tabs** are asked of him when he approves its plan (G8).

**Not ours:**
- **Hatchery** (`/Users/rich/Developer/hatchery`, another project): `hatchery-coord` coordinates its Increment 1 agents (`hatchery-1a` …
  `-1f`, `hatchery-1spare`); also `hatchery-7f`. See *Hatchery*.
- `tlef-ansible-b2`: never touch.
- Rich's other sessions: `claudes-*`, `ltic-*`, Remote Control rows.

---

## The facts this brief was written against (2026-10-16, ~15:15 PDT) — re-measure every one at the opening

- **manifest:** HEAD at or after `4cb1f2c9` (this run's decisions entry). **B EXECUTED** (`62803b47`), **P11 EXECUTED**
  (`ed594b67`). Contract **1.10.0, 79 operations**. `EXPECT_TESTS=4240`, `EXPECT_FILES=253`, `EXPECT_DOCTOR=23`, `EXPECT_VERIFY=67`; read
  `scripts/ci-acceptance.sh`, never this line. Docker tier **316 in 46 files**: B7's run read 315/316, and its one red is a known chance
  red (`load.docker.test.ts`, *"counts a real timeout as a timeout"*, a tracked-defect candidate). Status: `?? .claude/` only; the main
  checkout only.
- **manifest-app:** HEAD at or after `43a50ec` (M280 merged at `701e247`), the main checkout only. **3939 tests in 128 files.** Contract
  1.10.0 adopted. The highest minor is **m285**.
- **The flag:** `FREE`, written 14:52:15 on 10-16 as **Hatchery's standing window** for the rest of that day. No Manifest Vitest.
- **7100:** real GitHub from `.env`, `capableModel` `gpt-6.1-sol`, proved by a call at 14:52 (0 fallbacks). **0 projects** (the acceptance
  and `make reset` emptied it). `operator`'s admin grant is gone with the users (`scripts/admin-grant.sh grant opr000001 …`, allowed by
  Rich's settings and inside any `make demo-*`).
- **7105:** our server in **mock mode** from the main checkout (node 65234). **7102:** our mock (node 62730), default stage. **7104:** the
  console preview, restarted detached by B7 (pid 54250). **7106:** LiteLLM. **7111/7112:** Mailpit.
- **Docker Desktop 4.95.0, 6 CPUs** (Rich's *"keep 6"*). **12 networks**, 0 `mf-` containers. `docker-simple-saml-saml-idp-1` is
  Exited (as found). `qdrant-local-dev`, `mongodb` and `mongo-express` are up.
- **The vulnerability database** was refreshed 2026-10-15 22:47 and is stale after **2026-10-22**. Then `make refresh-vulndb` with the
  network on (Rich's standing yes, `bdfc6f2`), and the next build is watched (FE-57).
- **Unowned GitHub repositories** (Rich's to delete): `office-hour-slots`, `topic-choice`, `vote-for-lectures`, `muddiest-point`; and 18
  orphaned driver-2 mirrors (B7 named them).

---

## The work, and what blocks what

### The platform lane — one session at a time touches the tests or 7100

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **FE32-1** | `manifest-fe32-s1` | **FE-32's sitting 1, Task 1 ALONE** (the plan's sittings table, row 1; ORIENTATION §7e). **Read its *AND SINCE B* banner first**: its *Predecessor* line (A2) is stale, and FE-32 follows B directly. Every fact is re-read into `spikes/fe32-baseline/` (six plans have landed since `eee5648`): `--output type=local` from the rootless remote builder; a full install against the mirror with the committed lock kept; what npm says when the mirror cannot fetch (a THROWAWAY Verdaccio whose uplink is unreachable, removed after); install scripts proved off. **It applies no spec action and starts no Task 2.** It stops and asks Rich (⚠ + push, in its own tab) if the builder cannot export a file or the mirror's failures cannot be told apart. Its close-out: the plan's sittings table, a *SITTING 1 MEASURED* note, §7e handed to the review and sitting 2, the roadmap's ledger | At the opening, **its Docker steps in windows agreed with Hatchery** (*Hatchery*) | Only if a measurement fails |

### The documents lane — beside everything (no test, no 7100, no package change)

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **P11BP** | `manifest-p11b-plan` | **P11b**: the administrator's console (`packages/admin-ui`, P11, EXECUTED) **served through the edge on the real platform**. That means a route on `console.manifest.internal` (the Caddyfile; §11's route ownership), the real queue and fleet from 7100 rather than the mock's demo fleet, the real session and administrator role, and step-up through the laptop IdP. It also carries `make doctor`'s 7101/7113 check onward. The design's §11 decision 25 and the P11 plan's *What this plan does not build* and *Sitting 9* are the starting points. **Rich's click-6 question** (*"why would we not keep a reason for handing it back to help the person out?"*, the design's A19) is a contract change: P11BP drafts it as an option with its cost, for him to decide. Plan in house style (`superpowers:writing-plans`; `plans/2026-08-30-p1-local-substrate.md`); sittings one per session; the acceptance includes **a clicked half by Rich**; spec actions drafted, never applied; contract changes named for G3. Commits by name in the shared checkout (documents only) | At the opening | No (his approval, after REV4's review) |
| **REV4** | `manifest-review4` | **Two fresh, read-only reviews**, each written up as `docs/superpowers/plans/2026-10-03-review-of-four-plans.md` was (findings ranked, line references checked against the code). **(1) FE-32** against the code as it stands AND sitting 1's measurements (**decision 18**, below). **(2) P11b's plan** once P11BP's draft is committed. After each, the plan's author revises: FE32-1's successor at sitting 2's open for FE-32, P11BP for P11b. You then put each to Rich: FE-32's spec actions A and B (G6); P11b's approval (G8). Each with **⚠ + push**, the verdict, and the sittings and tabs it needs | (1) FE32-1's close-out on `main`; (2) P11BP's draft committed | No |

**Decision 18** (`manifest-coord5`, under Rich's delegation; FE-32's plan leaves it to *"the coordinator's or Rich's call"*): FE-32 gets
its second fresh review **after sitting 1, against sitting 1's measurements**, not before. The plan was approved 13 days and six plans ago;
its Task 1 re-reads every fact anyway, so a review that reads those facts catches more drift than one before them. *Rejected:* a review
before sitting 1 (it would review against facts Task 1 is about to replace); no second review (A1 had one review, but FE-32 has six plans
of drift and three spec actions). *Cost of changing course:* none: the reviewer can start earlier.

### The app lane — one session, in its own worktree, mock mode

| Job | Session | What | Starts when | Rich needed? |
|---|---|---|---|---|
| **MIN12** | `manifest-app-minors12` | **A twelfth minors round**, mock mode, in a sibling worktree (`git worktree add -b minors12 /Users/rich/Developer/manifest-app-minors12 main`; manifest-app ORIENTATION l.437). It fixes the open minors in `docs/minors.md` that need **no new words**, M280's **m282** and **m283** among them if they fit. Any that need new words or a decision are listed for Rich, NOT built. That list includes m211, m89, m91, m200, m201 (words); m59, m61, m75, m68's bounding, m7, m8, m128, m224, m205's plan note (decisions); **m284** and **m285** and the REHEARSAL_RUNNING sentence (M280's *Proposed for Rich*). **Minors from m300.** Test-first; a fresh read-only review; `pnpm test` twice; the seven + `check-clocks.sh` in mock mode under a 7105 grant; "merge?" to you; its ORIENTATION/roadmap lines sent to you to apply (answer 10) | At the opening | No |

### Hatchery — another project on the same machine and flag

- **The rules it agreed (10-15 and 10-16; its coordinator puts them in every kickoff):**
  - every Docker or Testcontainers command waits for the flag to read FREE;
  - at most ONE Hatchery Vitest run at a time across all its agents, ≤4 workers;
  - compose projects `hatchery-idp`, `hatchery-prodlike`, `hatchery-dev`; ports 6122 and 6130–6143; at most 2–3 `hatchery-*` networks in
    total; nothing of `manifest-*`, `mf-*`, qdrant, mongo or `docker-simple-saml-*`; no prunes;
  - servers stopped by its own pid or port, never by pattern;
  - each agent messages the coordinator before its first Docker-backed run; `hatchery-coord` tells you at each hand-over (1b → 1c → 1e →
    1f).
- **On 2026-10-16 Rich made Hatchery the priority for the day** (`c5b77ac8`), and `hatchery-1b` (sub-plan H, finished ~15:15) and then `hatchery-1c` (sub-plan I) have a **standing FREE
  window** until that day ends: it runs without asking per run and stops at the next HOLD. **On 10-16:** Manifest's Docker and
  whole-suite work goes in gaps you agree with `hatchery-coord` / `hatchery-1b` (it finishes the run it is in, waits, and goes on at
  FREE). Light work (single files, typecheck, documents, mock-mode acceptance) may run beside it. **From 10-17:** no standing priority
  unless Rich renews it. Hatchery's Docker runs then take gaps between Manifest's steps, as yours took gaps on 10-16. Ask Rich only if the
  two collide on something he must weigh.

### The gates

- **G2 — HOLD**, as the first run's, with the check above (`node.*[v]itest`).
- **G3 — Notices** for every commit touching `packages/contract` or `packages/mock`. None is expected this run (FE-32's contract change is
  sitting 3's); if one comes and no app worker is live, answer *"land it"* and carry the notice into the next app GO.
- **G4 — 7100 after the Docker tier, `make reset`, a 7100 restart or the `.env` swap**: `bash scripts/gateway-controls.sh start real`, the
  boot line's `capableModel`/`gatewayModels`, **and one call through LiteLLM proving `gpt-6.1-sol` answers with no fallback**; after the
  swap, `cmp`. Your call (the master key read into a header, never printed):
  `K=$(grep '^LITELLM_MASTER_KEY=' .env|head -1|cut -d= -f2-|tr -d '"'"'"); curl -s -m 120 -o /dev/null -D - http://127.0.0.1:7106/v1/chat/completions -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{"model":"default-chat-large","messages":[{"role":"user","content":"Say ready."}],"max_tokens":20}' | grep -i 'HTTP/\|llm_provider-x-litellm-model-name\|^x-litellm-attempted-fallbacks'; unset K`
- **G5 — Landings before builds**: REV4's FE-32 review after FE32-1's close-out; REV4's P11b review after P11BP's draft. *Landed* means
  the commit is on `main`, not a message saying so.
- **G6 — Spec actions before their sittings**: FE-32's spec actions **A and B** (before sitting 2) and **C** (before Task 4) are DRAFTED
  and Rich's to decide. Put A and B to him after REV4's FE-32 review, with the review's word on them. Nothing is applied this run unless
  he approves.
- **G7 — The vulnerability database**: stale after 2026-10-22; refresh with the network on (standing yes, `bdfc6f2`), asked of the 7100
  holder between runs; after a refresh, watch the next build (FE-57).
- **G8 — P11b's build only after Rich approves its plan**; built as P11 was, in a manifest worktree, its runs taking your windows.
- **G9 — Rich's physical steps only when he is there**: FE-32's spec decisions and P11b's approval. Open each with **⚠ BLOCKED ON YOU** and
  a `PushNotification`; keep the other lanes moving.

**7100's holder:** FE32-1 (granted with *"7100 is yours"*). MIN12 and the documents lane do not use it.

### The waves you should expect

| Wave | Platform | Documents | App | Rich |
|---|---|---|---|---|
| 1 | FE32-1 reads in; its Docker measurements in agreed windows | P11BP (design refresh, plan) | MIN12 | — |
| 2 | FE32-1 closes | REV4 reviews FE-32 | MIN12's gates, 7105 acceptance, merge | — |
| 3 | — (sitting 2 waits for G6) | REV4 reviews P11b; P11BP revises | MIN12 done | **FE-32's spec actions A and B**; **P11b's approval** |

**The run is done** when the waves are through and Rich has answered or deferred G6 and G8 (see *Done*). The fifth run (FE-32's sittings
2–5, P11b's build, the front end's next row) is the next brief, which you write at Rich's request, as this one was.

---

## The opening

1. **Tell `manifest-coord5`** in one line that you have started (it stops after handing Hatchery to you). **Tell `hatchery-coord`** that
   coordination of the flag has moved from `manifest-coord5` to you, and ask whether its 10-16 standing window is still in use.
2. **Read**: this brief; the earlier briefs' sections named in *What carries over*; manifest's CLAUDE.md, ORIENTATION §2, §6 rule 9, §7e
   and §8 *Open*; the FE-32 plan's banner, *Read this first* and sittings table; manifest-app's CLAUDE.md and ORIENTATION's *Where things
   stand* and *THE NEXT JOB* table; the third run's ledger's HANDOVER STATE, its *Roster*'s *not ours* row, and the last ~60 lines of
   *Log*. Then **move it to `ledger-run3.md`** (`mv -n`) and start a fresh `ledger.md`: a **HANDOVER STATE** at the top, kept current;
   then *Roster*, *Landed*, *Holders*, *Notices*, *For Rich*, *Log*.
3. **Measure**, each into the ledger:
   - `ListAgents` (the roster above present and idle);
   - both repositories' HEAD, `git status --short` and `git worktree list`;
   - the contract's version and operation count; the `EXPECT_` lines;
   - the flag and `pgrep -f 'node.*[v]itest'`;
   - `lsof -nP -iTCP -sTCP:LISTEN` for 7100, 7102, 7104, 7105, 7106, 7111, 7112;
   - **the G4 model call**; `docker network ls -q | wc -l`; 7100's projects;
   - `pmset -g batt`; today's date against 2026-10-22.

   A difference from *The facts* is a finding.
4. **No questions**: Rich answered them. Cite his commits in every GO: `6c9949a`, `3ba424a`, `d5b0eb2`, `bdfc6f2`, `3011e11`, `c5b77ac8`,
   and this run's `4cb1f2c9`.
5. **Send wave 1's GOs**: FE32-1 first (*"7100 is yours"*; its Docker steps in windows agreed with Hatchery), then P11BP, then MIN12
   (minors from m300). REV4 gets its GO at G5. Subscribe to each one's idle notice.
6. **Start the heartbeat** (`CronCreate`, `13,43 * * * *`; 2-hourly while everything is parked on Rich).
7. **Tell Rich, in a few lines** (no `PushNotification` unless blocked): what started; that FE-32's measurements use Docker in short
   windows shared with Hatchery; what waits for him and roughly when (FE-32's spec actions A and B, then P11b's approval, both after
   REV4).

---

## Done

The run is done when all of these are true:

- **FE-32's sitting 1 closed** (its close-out on `main`; `spikes/fe32-baseline/` written; §7e handed on).
- **REV4's FE-32 review written** and FE-32's spec actions A and B put to Rich (answered, or waiting with him and recorded).
- **P11b's plan written and reviewed**, and put to Rich for approval (answered, or waiting with him and recorded).
- **MIN12 merged**; manifest-app's roadmap and ORIENTATION show it.
- **Both repositories' ORIENTATION files say where things stand**, each standing without a coordinator.
- **Everything handed back and tidied:**
  - the flag `FREE`;
  - 7105 in mock mode, and 7104's console preview up;
  - `git worktree list` the main checkout only in both repositories;
  - 7100 on real GitHub on `gpt-6.1-sol`, proved by a call;
  - finished sessions closed (verified by name);
  - the heartbeat deleted.
- **Your final report to Rich**:
  - every commit by job;
  - every finding and every *For Rich* item still open, including the third run's carried ones (below);
  - the next plan in each repository;
  - which tabs he can close.

### Carried from the third run, for Rich's review (not blocking)

- **Decisions `manifest-coord5` made under his delegation**, 7–17 (1–6 approved, `2f597659`); the third run's ledger has each:
  - 7: B1's [M2] on muddiest-point's staging.
  - 8: Stories l.130.
  - 9: FE-63 placed in B4's Task 5.
  - 10: the decisions page's l.172 sentence.
  - 11: B5's mock defaults.
  - 12: the round-robin finding to B7's review.
  - 13: B7's click before its acceptance.
  - 14: M280's four rulings.
  - 15: light work during Hatchery's design pass.
  - 16: M280's I1, m285 as built.
  - 17: B7's chance red filed, not relaxed.
  - Plus decision 18, above.
- **Two tracked-defect candidates** (the roadmap): D21's own rehearsal reads its candidate before its lock (B7's I2 pattern, against
  production); the 1-ms timeout case's stray status-0 result.
- **Findings to place**:
  - M12: the reference console's queue headline reads `oldestSince`.
  - M13 / B6-F13: `litellm-orphans.sh` reads "no users" as unreachable.
  - P11-s6-F1: `recordIamRegistration` erases an omitted certificate.
  - P11-s8-M6: no `recordedBy`.
  - B4-F4: a stale comment in `error-codes.ts`.
  - B5-F1: D21's and code-review items print a UTC day.
  - B6's c0/c7 findings.
  - B7's M1–M10.
- **His:**
  - the unowned repositories and the driver-2 mirrors (above);
  - Hatchery's docker-simple-saml worktree note;
  - the offline acceptance; the second-machine clean clone;
  - the gateway key's rotation before 2027-01-01;
  - the `MANIFEST_APP_PLAN_MODEL` line in `.env`.
- **Still carried from the second run:**
  - `manifest-coord4`'s decisions `b967a8e`, `1fe7d7f`, `9ab66d7`, `5fad350`;
  - F7 sittings 1–2's rulings and words, m211, W7's words;
  - the LiteLLM-direct investigation (`9bc0bf6`);
  - P1's F3 and F16.

### Failure handling

As the first run's, with this run's spares: **`manifest-spare3`** (platform) and **`manifest-app-spare3`** (app). If Rich has not opened
them, ask him. A second death asks Rich for `manifest-spare4` / `manifest-app-spare4`. **If your context runs out**, write a **HANDOVER
STATE** at the top of the ledger first; Rich opens `manifest-coord7` with your prompt, naming this brief and the ledger.
