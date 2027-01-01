# Orientation — read this first

**What this is.** The single entry point to `manifest-app`, for an agent with an empty window or a developer
joining. **The next job is always in the current plan's sittings table**, and [`plans/roadmap.md`](./plans/roadmap.md)
says which plan is current. This file states where things stand and the rules. It states no sitting's story.

**Where things stand, 2027-01-01.**

- **Live on 7105, in edge mode:** our `main` at `9380913`, run from `~/Developer/manifest-app-rooms`, a worktree with no branch. Its
  database is there too, in `packages/server/.data/`, at store version 18. **Never edit or check out anything in that folder:**
  our server starts again at any changed file. This folder, `manifest-app`, is for work on `main`, and nothing runs from it.
- **What a faculty member has now:** they describe an app, agree a list and a plan, choose one of three live mock-ups, and pi
  builds the app to it, in the platform's closed rooms.
- **Last finished: three designs to choose from**, merged and pushed on 2027-01-01
  ([its plan](./plans/2026-12-31-three-designs.md), which ends with the three apps made as a test: Rich has still to look at them).
- **THE NEXT JOB IS THE TESTER** ([its design](./plans/2027-01-01-the-tester-design.md), approved by Rich 2027-01-01): a second pi
  uses a copy of each new app, as the instructor and as students, before we say that it is built. Nothing is built, and there is
  no plan yet, on purpose. **Its first step is a try by hand** (the design's section 8, step 1): four goes in rooms, 10 USD at
  most, no product code. Then it stops for Rich.

**Before that: October 2026, as it was written then.** All from here to section 1 that is dated October says what was so at the time:
its *next job*, its test counts and its *our server rests in mock mode* are no longer so. Its rules and its map of the code hold.

*(2026-10-16, ~23:45 PDT, by `manifest-coord6`, the coordinator of **the fourth coordinated run**
([`plans/2026-10-16-coordination-4.md`](./plans/2026-10-16-coordination-4.md)) — answer 10 carried under Rich's delegation, manifest `6c9949a`;
before it 2026-10-15 ~22:37 by `manifest-coord5`, the third run's coordinator; before that 2026-10-14 ~19:15 by `manifest-coord4`, the successor coordinator of **the second coordinated run**
([`plans/2026-10-13-coordination-2.md`](./plans/2026-10-13-coordination-2.md), approved by Rich 2026-10-13 ~15:57; his decisions in
manifest's `docs/superpowers/2026-09-30-decisions.md`, the entry of 16:01, `c0f969e`, and the words appended to it; his answer 10 gives
this section, the next-job table and the roadmap to the coordinator while the run lasts)*: **The second run is DONE (2026-10-14 ~19:15) and
handed to THE THIRD RUN** ([`plans/2026-10-14-coordination-3.md`](./plans/2026-10-14-coordination-3.md), `manifest-coord5`; Rich's decisions in
manifest's `6c9949a` and the entries after it). The platform: **A1 EXECUTED** (Rich clicked it 2026-10-14 ~10:23, manifest `c196004`; contract
**1.9.0**); **the gentler test tiers' sitting 1 DONE** (manifest `121b3cf`); next its sitting 2, the fix session, then B. **The laptop's capable model is `gpt-6.1-sol`** since 2026-10-14 (Rich, manifest `6fa660a`). Ours: W1–W4, W6, W7 DONE (their
bullets below); **W5 re-scoped by Rich as his 12:00 demo's preparation** (a walk on 7100 in edge mode, nothing committed; its findings went to
W8); **W8 DONE** (the lead's change-round loop, the stall guard for a model that thinks unseen, plans on the capable model, *Something else*;
merged at `bee8c9e`, proved on 7100 on luna and sol, `fdc66e8`); **F7 sittings 1–3 DONE** (their agent's work on our server, `87f75e2`; their agents on the
page, `2d0becf`; the presets and the powers line, the third run's F7-3, merged at `86cae81`); **F7's sittings 4–7 wait on BP's plan** (4 after BP's sitting 4). **The contract is `1.11.0`** since 2026-12-30 (agents' rooms, manifest `9f7bf17a`: additive, and every test here passed on it unchanged, 7,191), and before it `1.10.0` (B's Task 5, `2258937e`; 79 operations, 149 codes). Our server on 7105 rests in **mock mode** from the main
checkout. **7100: real GitHub**, held by the platform's sittings one at a time, **its tables emptied** by the gentler test tiers' suites (today's
demo apps' rows gone; their containers cleaned at the third run's GT2); `office-hour-slots`, `topic-choice` and `vote-for-lectures` keep their
repositories in `Manifest-local-dev`, Rich's to delete. **The third run's front-end jobs:** F7 sitting 3 (**DONE**, `86cae81`), an eleventh minors round (**DONE**, `06f14be`), W5's walk on
7100 (**DONE**, W5B, merged at `dc73194`, its record `f78ccd2`), **contract 1.10.0 adopted (DONE, 1100, merged at `b30ba19`)**, **the load rehearsal's press (DONE, M280, merged at `701e247`)**. **The fourth run** (2026-10-16; manifest's FE-32 sitting 1 closed, `d9b2d6e3`; P11b APPROVED, `a8f9eb15`; FE-32's spec actions A, B, C
and its E404 mapping decided, `ad6648a0`): **its front-end job, a twelfth minors round (DONE, MIN12, merged at `f51b2b0`)**.

- **THE NEXT JOB, AND HOW TO CHOOSE IT** *(October's; today's is the tester, above)*. Take the first row below that is **ready**, say to Rich why, and start at his
  word. A row is ready when what it waits on has happened: a platform landing, a 7100 window, or Rich's decision. **Check
  each *Waits on* before recommending**, because things move between sessions: `ListAgents` (is a platform session
  live, and what is it doing? a coordinator such as `manifest-94` may or may not be), manifest's `git log` and its
  `docs/superpowers/ORIENTATION.md` §7e, and Rich's word (his decisions are recorded in manifest's
  `docs/superpowers/2026-09-30-decisions.md`, newest entry last).

  | # | Job | Ready? | Waits on | Why here |
  |---|---|---|---|---|
  | 1 | **Minors, a twelfth time: DONE** (the fourth run's MIN12, `manifest-app-minors12`, merged at `f51b2b0`; the eleventh was MIN11, `06f14be`): m283 fixed; m282's half needing no words fixed (its sentence for Rich); m300 filed. Open after it: **new words, for Rich** — m282's sentence (MIN12's entry proposes one), m211, m89, m91, m200, m201 (MIN11's entry proposes each), m187 (W5B's three options, (a) recommended); **decisions** — m59, m61, m75, m68's bounding, m7, m8, m128, m224, m205's plan note, m284, m285 and the REHEARSAL_RUNNING sentence (M280's *Proposed for Rich*); **m300** (a test race in `assessment.test.tsx:937`, a tracked-defect candidate: wait for the sentence, then see it red under load); m25 (FE-20); and the L ones | A thirteenth round: at Rich's word (or the coordinator's, under his delegation), once words or decisions come | — | — |
  | 2 | F5b: **EXECUTED 2026-10-13** (the run's A5, A6, A8; `b6ea94f`) | DONE | — | — |
  | 3 | F6b sitting 7: 7a, 7b DONE; **its 7100 walk 2026-10-09 and Rich's click 2026-10-13 DONE** (the run's A8) | DONE | — | — |
  | 4 | The U1 adoption | **DONE** 2026-10-08, the run's A2, `8166343` | — | — |
  | 5 | **F5b's two follow-ups** (Rich, 2026-10-09 11:24, `6a4ae2a`): **m167 DONE** (the second run's W1, `4d944e1`, merged at `3c9dd8e`); **I1 (a) DONE** (the second run's W2, `manifest-app-i1`, F5b Task 9, merged at `55771e0`) | DONE | — | — |
  | 6 | **F7 — Start your agent, sittings 1–3** (the BYOA planning run's front-end plan, [`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md), APPROVED 2026-10-13, manifest `2b3dd6d`, native): mock mode, contract 1.9.0+; sittings 4–7 wait on the platform's *BYOA on the laptop* sittings | **Waits** — **sittings 1–3 DONE** 2026-10-14 (`87f75e2`; `2d0becf`; `86cae81`); **sittings 4–7 wait on BP's plan** (4 after BP's sitting 4: not ready) | BP's plan, for sittings 4–7 (sittings 1–3 ran ahead of W5 since manifest `5fad350`, `manifest-coord4`, under Rich's delegation) | Rich's 21:50 word (`2b3dd6d`): *"1-3 early, the rest with BP"* |
  | — | **For Rich — new words of ours to read** (built this run, his to read after): **MIN12's** (built: none of ours): proposed, unbuilt — m282's sentence, *"A test with everyone at once is running on your trying-out address, so nothing new can go on it until it ends, in up to about ten minutes."* (the approved refusal's sentence without its last clause), a status on trying-out's tab while a run is under way; `manifest-coord6`'s decisions 20 (m282 (b)) and 23 (the gates' pair) for his review. **M280's** (built at his *"m280 words approved"*, manifest `c3c25955`, word for word, apostrophes curly — `manifest-coord5`'s ruling): the load rehearsal's row, [Run the test], its ends, [Fix it], the two refusals and the two lines; the fix's conversation and token named with his line *"The test with everyone at once didn’t keep up"* (the dry run's precedent; the coordinator's ruling). **For his call (M280's *Proposed for Rich*):** a sentence for the dry run running when the test is pressed (*"A dry run is running for this app. The test can start once it ends, in a moment. Nothing has changed."*; the generic notice meanwhile); **m284** — read a run back after a reload, [Fix it] and [Run the test] beside it (recommended (b)); **m285** — a launched app whose audience grew past its passed run reads *Needs you* with nothing to press on the Overview's panel (as built, at the coordinator's ruling; the press there is about an hour). **No new words built by 1100.** **W5B's, for his call:** **m187** — a change the app already does: (a) the planner says it is already true, on the plan card (e.g. *"It already does this: nothing needs to change."* with [Not now]) — W5B's recommendation; (b) the round ends with nothing committed, said so (*"It already did this, so nothing changed."*); (c) accept a small related change. The review's **M1**: two questions from one agent still share *"No <name>"*, *"No Claude Code"* as heard words, and Agents' per-row *What it has done* links repeat; **M3**: a launched app's Preview with nothing serving and no attempt would show the address alone (likely unreachable). **`muddiest-point`** (private, launched, kept; orphaned by P11's L1 truncation 11:26): his to delete when he chooses. **His settings line of 2026-10-15** (Node walk scripts on the local platform), backup `settings.json.bak-20261015-090944`. **MIN11's** (built: none of ours): m88's *"<Name> started this."* said alone after a removal (its own first sentence); proposed, unbuilt: m211 *"Started building it."*; m89 *"Waiting for '<title>' to finish, which is waiting for <Name>. It starts by itself."* / *"<Name> is working on it: <title>. It starts by itself."*; m91 *"You stopped it."*; m200 *"<App>: running two copies short"* and its body/line; m201 *"It stopped, and starting it again didn't work, so we've stopped trying."* (changes W4's approved words). Rulings for his review: m190 counts *unreachable* as Manifest's wait (no *we need you* email for it), m223 sends a preset in its own order (amends F7's *"each in MINTABLE's order"*), m205 dated by the answer (two acts left to him); `manifest-coord5`'s calls under his delegation: m97's store change built in this round, m220–m223 taken into it. **F7 s3's words: none new** beyond the design's §11, built as approved — *"Build and try it out"* · *"It may read the app, change its code, build it, make a version, put a version on the draft or trying-out address, and read what it printed."* · *"Only look at it"* · *"It may read the app and what it printed."* · *"Choose for yourself"* · *"Whatever you choose, it never lets your students have a new version, or changes who's on <App>, by itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours."* **For his click (F7 s3):** *Choose for yourself* starts with nothing ticked (his Q2, D7.9), so *Build* plus one more power is seven ticks, not the design's *"one box away"*; and its boxes are drawn at the presets' level (m224). **F7 s1's ruling, for his review** (I1): someone taken off an app now has only their own AGENT ids forgotten (`forgetMintedOf`); their conversations' and privacy answers' token ids stay ours, so our lead's work never reads as *their agent* — amends F6b's plan item 5; no new words. **W8's *luna or sol*: ANSWERED, sol** (manifest `6fa660a`); no new words of ours from W8. **F7 s2's new words of ours** (the plan's dated entry *Sitting 2*): *"Their agent '<name>'"* (a row of theirs in Conversations, after its maker's name); *"Asked to <the card's act>."*, *"Asked an owner something."*, *"Someone said yes."* / *"Someone said no."*; *"Set one of its secrets for your students' address."*, *"Took one of its secrets away from your students' address."*, *"Tried to let your students have <version>. It never answered."*; *"What it has done"*, *"Back to Agents"*; the agent page's day headings *"Today"*, *"Yesterday"*, *"Thursday 8 October"*. **And for his call (F7 s2):** a revoked agent's build still running reads *"… is working on it too"* (D7.5 as written); where the line sits (above the change box's field — the review's I1 —, beside the holder line on a waiting conversation, under Conversations' lead); m211. **W7's** (the addendum's *Words, ours, for Rich (W7)*): the line *"One of its copies kept stopping, so we stopped starting it again. Your students could still reach it."*; the email *"<App>: running one copy short"* / *"Your students can still reach <App>, but since <time> on <day> it has been running one copy short: one of its copies kept stopping, so we stopped starting it again. It gets every copy back the next time a version reaches your students. What happened is on its page:"*. **Approved by Rich 2026-10-14 07:31** (manifest `8e04181`, *"all approved"*): every word of ours built earlier in this run — W2's, W6's and W4's (their entries) — and `manifest-coord3`'s decisions under his delegation (`af8db4d`, `60ec46e`, `2f34041`, `0e9db93`, `ede301c`, `67fa118`, `3a94028`); his *"yes"* to owners told when an app runs one copy short (built, W7). **Answered 2026-10-13** (manifest `c0f969e`, `40c0f82`, `71928a2`): every word of ours built before this run ACCEPTED AS BUILT (answer 11), and A7's remaining words too; A2's (i) yes, (ii) no; FE-58, FE-59, FE-60 placed (now landed in A1); `Manifest-local-dev`'s six unowned repositories DELETED by Rich, `ask-my-notes` kept; `reading-updates`' and `a8-clocks-1`'s leftovers removed. Earlier: the click's words approved (`e44849f`); A5's, A6's, A7's D14.6 and A8's I1 (`6a4ae2a`) | His word | — | Not a sitting |

  - **First, always:** `ListAgents` (tell the coordinator, if one is live, and the platform's live session your name and ports: 7102 our mock,
    7105 our server), `pgrep -fl vitest`, and **run no Vitest while a HOLD stands**: gate every run on the platform's flag
    file inside the same command (`[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ] &&
    pnpm test …`), never `cat` it beside the run. Step 0: contract **1.10.0** (B's Task 5 `2258937e`, its sitting closed at manifest `e4266878`), 79 operations, **149 codes**; adopted by the third run's 1100 (`a120353`, `33a5295`, `d688f1f`; the record `research/2026-10-15-contract-1100-adoption.md`); 1.9.0 adopted by the second run's W4 (`6e2cc76`, `2ed4a14`, `5716eb8`);
    1.6.0 adopted whole (the faculty-ready adoption's four parts), 1.7.0 adopted (the run's A2, `231a33d`, `85cb12e`), 1.8.0 adopted (the run's A4, `7d8542c`, `9c18ac4`, `5c7558a`).
- **DOING A SITTING ON 7100** (none queued now; the steps F6's walk, F6b's sittings 1 and 6 and F5b's sitting 1 proved,
  gathered from §2, §7 and the plans; F5b sitting 1's throwaway script, `f5b-measure.mts`, was its session's own):
  1. **Rich's word, every time.** If a platform session is live, ask it for a window: no restart of the control plane, no
     test tier, no `make verify`, and our Vitest held in its windows. If none is live, Rich's word is the window. Never
     run anything in `/Users/rich/Developer/manifest`: read it.
  2. **7100 now** (2026-10-13, the coordinated run's end): **real GitHub**, no platform sitting holds it; Rich's `reading-updates`
     is live (his click); `operator` is admin (Rich's grant, 2026-10-13). Every platform `pnpm test` truncates its tables:
     `a8-clocks-1` lost its row at the platform's 2026-10-13 run and is unowned. `f5b-measure-1` and `f6b-measure-1` stay on GitHub,
     Rich's to remove. **Every restart of the control plane signs everyone
     out.** Read the latest close-out before planning a walk.
  3. **Our server to edge mode, and say so:**
     - stop the mock-mode tree by pid (§7);
     - move `packages/server/.data/app.sqlite` (and its `-wal`, `-shm`) aside under the sitting's name;
     - start `nohup pnpm dev` from the main checkout, its log in your scratchpad, **with no `MANIFEST_APP_PLAN_MODEL`**: since
       W8 (`701fd8f`) a plan or a change is written on `default-chat-large` when its session offers it, else the most capable it
       lists, else our own `PLAN_MODEL_NONE`, so the platform's stop-gap (manifest's `.env` 2g,
       its RUNBOOK's start line: theirs to sweep) is not needed; passed, it names only the first choice. **Edge mode's `whoIs`
       asks through the edge** (`Config.sessionOrigin`, `https://app.manifest.internal`; the start line says *"who at …"*), so
       the edge must be up, and Node trusts its CA by `--use-system-ca` (the System keychain's *Caddy Local Authority*).

     Back to mock mode at the end, said.
  4. **People and an app:**
     - `export NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt`, then run
       `scripts/walk/keeping-7100.ts` step by step (its header): `check`, then `people`;
     - `people` signs in `instructor`, `colleague`, `student` and `operator` once. **The walk types the laptop IdP's test
       passwords** (each is the person's own name), **only at Rich's yes**; Rich types his own. **Their names there are
       *"Test Instructor"*, *"Test Colleague"*…**: a walk reads names from `getMe`, never the mock's;
     - then **`operator`'s admin grant**: `/Users/rich/Developer/manifest/scripts/admin-grant.sh grant opr000001
       "<reason>"` (**three arguments, the reason required; by its absolute path**: F6b sitting 1's first try ran where the
       script is not). The platform session's or Rich's, never ours; **a platform session's classifier may refuse it
       (`[Permission Grant]`)**, and then it is Rich's alone (**F5b sitting 1: refused in `manifest-be`, run by Rich as `! …`
       in his terminal, ~10 minutes; do the owner's half meanwhile**). operator signs in again after it;
     - then `make <a slug never used>`: a **real private repository on GitHub that nothing deletes**. Name it to Rich (**Rich's settings line of 2026-10-15** allows the walk's Node scripts — `scripts/walk/*.ts` and a session's scratchpad scripts — on the local platform as the test users, creating private repositories in `Manifest-local-dev`; **a tab opened before it lacks it**: W5B's first `make` was refused *[Modify Shared Resources]*, and Rich typed his allow in the tab). **`clocks-7100.ts make` answers a second round of questions** (`94c7309`, `dc73194`);
     - then `launch` for a launched app.
  5. **Measuring:**
     - throwaway Node in your scratchpad, people signed in with `scripts/walk/`'s `signIn` (one jar per person; a step-up
       forgets the IdP's cookies first);
     - Bearer calls from Node, never the page;
     - every answer recorded in the plan's ledger (`.superpowers/sdd/<plan>/progress.md`);
     - a finding is the next `FE-n`.
  6. **Close:** the plan corrected where a measurement disagrees, each marked **(S1)**; its entry, its sittings table, this
     section, the roadmap; our server back in mock mode; `pgrep -fl vitest`.
  7. **Before a click on an app our fresh database never saw** (F6b sitting 6): moving `app.sqlite` aside forgets every id
     our page minted before, so *Agents* would list old tokens under *Your agents*: **`together-7100.ts tidy` revokes every
     active token our server does not know, as its minter**.
- **The fourth run's MIN12, a twelfth minors round, DONE** (2026-10-16, `manifest-app-minors12`, mock mode, merged at `f51b2b0`; the record: `minors.md`'s dated entry). Every other open minor needs new words or a decision, so the round is two. **m283** (`9fcd7ed`): while a test with everyone at once is under way, the Overview's and *Your apps*' band no longer raise the going-live need — `loadUnderWay` (`going-live/load-rehearsal.tsx`) asks `listLoadRehearsals` only when the row would need them, and the newest `running` makes the row working (`rowsOf`'s `loadUnderWay`); lost alone. **m282's half needing no words** (`3efeff0`, at `manifest-coord6`'s ruling (b), decision 20): trying-out never reads a load rehearsal's own deploys as the person's last attempt — the false *"Didn't start"* after a grant that could not start (the platform restores theirs and gives nothing back) and *"Under way"* for the grant's seconds; an instance a deploy made inside a run's window (`createdAt` to `takenDownAt`, else `finishedAt`; open while it runs) is no attempt, and a run's own serving is dated by the deploy before it (`facts.ts`: `windowsOf`, `runOf`, `asksRuns`). A fresh review: C1 (`put.test.tsx`'s fake never answered the new read; found first by the whole suite) and M1 fixed (`e32ddb4`), M2 ruled, M3/M4 in comments; no Important. Controls: 10 (m283), 9 (m282), 6 (review), all red. **3963 tests in 128 files** (utility, four workers): run 2 clean, run 1's one red a chance red (**m300**, filed, decisions 17/23); the 16:02 load reds A/B'd 159/159 at both trees; typecheck, lint, format clean; the seven in mock mode (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12) and `check-clocks.sh` 9/9; kept as `app-min12-minors12-acceptance.sqlite`. **No new words built.** Not seen: a real run on 7100.
- **The third run's M280, the load rehearsal's press, DONE** (2026-10-16, `manifest-app-spare2` in the worktree `manifest-app-m280`, mock mode, merged at `701e247`; the record `plans/2026-10-16-m280-the-load-rehearsal.md`). At Rich's *"m280 words approved"* (`c3c25955`, his (a) `d36249d0`): **[Fix it] a fix of its own on our server** (`8da4036`: `{ fix: { loadRehearsal: { loadRehearsalId, reason } } }`, the platform's reason to the agent alone; `LOAD_FIX_WORDS`; found again at `GET …/load-rehearsals/:id/conversation`); **the row and the press** (`c7a50dd`: `going-live/load-rehearsal.tsx`, the dry run's pattern — `runLoadRehearsal` in the person's session, stepped up (`?then=load-rehearsal`), the run read at its own `pollAfterSeconds`, held per app in the page's memory, a run under way found once by `listLoadRehearsals`); **m281's refusals** (`8abcef9`); **the line** (`830b1c0`, no email). Under LIGHT, each task red first, file by file; sixteen negative controls red. A fresh review: no Critical; I1 → **m285** (ruled as built); M1, M2, M4, M6, M7 fixed (`9452cd5`: the reason one plain line, the poll at most once a second, a run under way that can't be read said), red first one test at a time (`701e247`); M3 widens **m284**. **3939 tests in 128 files** twice; typecheck, lint, format clean; the seven in mock mode (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12) and `check-clocks.sh` 9/9; the press's walk at 1440 and 375, `MANIFEST_MOCK_LOAD=passed` 14/14 ×2, `=failed` 17/17 ×2 (and 62/62 again after the review's fixes); kept as `app-m280-acceptance.sqlite` and `app-m280-walk2.sqlite`. **No new words but Rich's.** Not seen: m281's refusals and the line in a browser (mock mode cannot show them), a real run on 7100.
- **The third run's 1100, contract 1.10.0 adopted, DONE** (2026-10-15, `manifest-app-1100`, mock mode, merged at `b30ba19`; the record `research/2026-10-15-contract-1100-adoption.md`). **FE-62 read by our keeper** (`33a5295`): a production Incident is a change that didn't go live exactly when its event says `cause: deploy`, `replacing: null`, whoever it names (a person's deploy the platform finished after its restart is told at last); replacing, the stop (`exit_stopped`, even with the exit unheard) and m198's exit Incident read from the events; the events' order and actor only for an event heard before 1.10.0. **FE-63 read by the page** (`d688f1f`): the platform's replacement is never the last attempt (**m262** *"Under way"*, **m199** *"Didn't start"* closed) nor a press's own new instance, and the set serving is dated by the deploy its replacements began from. **B's own** (the three load-rehearsal operations, three codes, one event) **not adopted by 1100; adopted by M280** (2026-10-16), m282 apart. Written under a HOLD as checkpoints, then 21 of 27 new tests red against the parent's code (6 guards by design); a fresh review: no Critical, **I1** (a replacement that served, then stopped, read *"It's the one answering"* — a regression of the first cut) and M1–M5 fixed test-first; two hand controls red. **3856 tests in 126 files** twice under FREE; typecheck, lint, format clean; the seven in mock mode on manifest `7235b69` (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12) and `check-clocks.sh` 9/9; kept as `app-1100-acceptance.sqlite`. **No new words built.** Not seen: a replacement on 7100 (the mock streams none).
- **The third run's W5B, W5's walk on 7100, DONE** (2026-10-15, `manifest-app-walk2`, edge mode on 7100 09:40–11:25, then mock mode; merged at `dc73194`; the record `minors.md`'s dated entry *W5B*, `f78ccd2`). **`muddiest-point`** (`Manifest-local-dev/muddiest-point`, **kept**; a `class` app made through our API as the page drives it, built by our lead on sol, a 19-s image build) went through Going live in the person's session (every page 8/8) with `operator` as the Manifest team and UBC, and **launched on two members** (10:48:52 PDT). **A member killed** (`docker kill` of the set's first, 10:49:46): the platform's Incident (cause *exit*) and a whole new set healthy at +14 s; **our page, headless for 8 minutes, held W4's adoption** — the Overview kept the serving version; no band, no *"didn't go live"*, no *"It never answered"*, no *"can't reach it"*, no email, no history line, no problem; *"We're starting it again."* rightly not shown (students never lost the address); W7's one-short not met. **Found there:** the Preview's *For your students* said *"Not live yet"* on every launched app since F4 (**m261**, fixed `a91d498`); the Overview reads the platform's replacement as *"The last attempt: Under way"* for ~30 s (**m262**, for 1100). **On the real model:** m188 not reproduced, fixed; **m189 reproduced on main** (JSON after the *why*'s sentence), fixed; **m142 proved, no fix** (a fault only the draft printed, planted: the plan carried its cause and the lead fixed it unseen); **m187's loop gone since W8, its root not** (a change already true: one invented commit, the asked change claimed; Rich's words); **m92, m111** fixed and **re-proved on 7100 by exact accessible names** (*No Reading helper*, *Revoke Reading helper*, *Take off Test Colleague*); **m260** (the intake's names were sentences, addresses cut) found and fixed. **m167's case met on 7100 for the first time** (the trying-out registration's card flagged four details unread, [Take it out] offered; not pressed). A fresh review: no Critical; I1–I4 and Minors 2, 4, 5, 6 fixed (`dc73194`); M1, M3 for Rich. **3829 tests in 126 files** twice under FREE; typecheck, lint, format clean; controls red; the seven in mock mode (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12), kept as `app-w5b-walk2-acceptance.sqlite`; the walk's edge database as `app-w5b-walk2-edge.sqlite`. **No new words built.** Its first `make` was refused by the classifier (*[Modify Shared Resources]*: Node scripts, which Rich's 2026-10-14 line did not name); **Rich typed his allow in the tab and added a Node line to his settings himself** (2026-10-15 09:09, a script staged for him).
- **The third run's F7-3, F7 sitting 3, the presets and the powers line, DONE** (2026-10-14, `manifest-app-f7-s3`, mock mode, web only, merged at `86cae81`; the record: the plan's dated entry *Sitting 3*). **Task 4** (`d584690`): *Let an agent of your own in*'s *What may it do?* is three choices (Rich's Q2): ***Build and try it out***, first and chosen (`project:read`, `source:write`, `build:create`, `release:create`, `release:deploy`, `output:read`), ***Only look at it*** (`project:read`, `output:read`), ***Choose for yourself*** (the eleven boxes, nothing ticked, forgotten on any switch: D7.9), each preset with the design's sentence (`screens/agents/presets.ts`, pure: `PRESETS`, `capabilitiesOf`); above [Make it], whatever is chosen, *"Whatever you choose, it never lets your students have a new version, or changes who's on <App>, by itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours."*; the mint sends exactly `{ name, capabilities, expiresInDays }` (D7.8, no `rateLimit`); a test holds `words.agents` free of Q1's words. A fresh review: no Critical; **I1** (F6b's `scripts/walk/together-7100.ts` pressed a box *Build* no longer shows: it now chooses for itself first) and **I2** (its a11y Minor raised by effect: [Make it] is described by the powers line) fixed red-first (`64931d1`); m220–m224. **3731 tests in 125 files** twice under FREE (19:35, 19:36, before GT2's HOLD); typecheck, lint, format:check; six negative controls red; the walk at 1440 and 375 **49/49** (mock mode, the worktree's server on 7105, a fresh database, our kept ids from a fixture), its control red. No seven scripts (web only). No new words beyond the design's §11. Not seen: a *Build* key acting on 7100 (sitting 7's walk).
- **The third run's MIN11, an eleventh minors round, DONE** (2026-10-14, `manifest-app-minors11`, mock mode, merged at `06f14be`; the record: `minors.md`'s dated entry). **Forty-six fixed test-first, and m68's second read**: the fold of their agents' work (m205–m210), the agent pages and Conversations (m212–m219 but m211), *Agents* (m146, m147, m149, m216, m220–m223: a preset now sent in its own order), the round (m204 a lost commit's answer, m36, m54, m55, m56, m58, m60 Stop cuts an answer still streaming, m198 an outage fix reads its exit's record), the words guard (m57), the keeper and our API (m148, m183, m190 — a wait that is Manifest's or an administrator's is never *needs you*: chip, band and emails —, m191, m202, m203, m97 **store version 10**, `member_names`), going live and trying out (m20, m21, m22, m23, m196, m197), another's conversation (m88, m90), the clock card at 375 (m195). m24 found already fixed; **m199 written up as FE-63** (carried to B). A fresh review: no Critical; I1 (a Stop mid-answer then Carry on: the cut answer's late cost read wrote the stopped leg over the new) and I2 (m57's *committed to main*) and Minors 4, 5, 7, 9, 11, 12 fixed test-first. **3808 tests in 126 files** twice under FREE; typecheck, lint, format clean; every new test red with its fix stashed, each guard red under its control; the seven (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 14, keeping 8 + 12) and `check-clocks.sh` 9/9 in mock mode; kept as `app-min11-minors11-acceptance.sqlite`. Main's `app.sqlite` migrated to version 10 at the merge, its version-9 snapshot kept as `app-before-min11-v10.sqlite`. **No new words built**; for Rich: m211, m89, m91, m200, m201 (proposed words in the entry), m88's *"Sam started this."* said alone (a nod).
- **The second run's W8, the lead's change-round loop, DONE** (2026-10-14, `manifest-app-w8`, merged at `bee8c9e`, proved on 7100; the record: `plans/2026-10-14-w8-the-leads-loop.md`). At Rich's *"fundamental to the app working"* (manifest `e2377ab`), `72a5c3e` and `5fad350`: **a change ends** — the round keeps each landed commit with the run (`RunDetail.committed`) and the lead's view lists them; a written file stays shown as written; someone else's commit drops stale files; what failed since stays said until a commit lands (`unfixed`); the rules end a change once what it asks is committed. **The stall guard waits for a model that thinks unseen**: quiet = the first-word wait (round 120 s, asking 60 s), and every model trace row carries `received.longestQuietMs`. **Plans on the capable model** (`default-chat-large` first; floor unchanged). **Something else** no longer stays chosen when names arrive. A fresh review: no Critical, I1 and Minors 2, 3, 4, 6 fixed; 21 negative controls red. 3595 tests in 118 files twice under FREE; the seven and check-clocks in mock mode. **The proof on 7100:** on luna the stuck *Office hour slots* change, Carry on → one commit, done (5 moves), built; Add times Thu 2–3pm works for instructor and student; on sol a new change's plan in 14 s and its round in 3 moves, sol's mid-answer pause measured at 42,886 ms (past the old 30 s, inside the new bound). **Rich kept sol** (manifest `6fa660a`). New minor m204. No new words.
- **The second run's F7 sitting 1, their agent's work on our server, DONE** (2026-10-14, `manifest-app-f7-s1`, mock mode, merged at `87f75e2`; the record: the plan's dated entry *Sitting 1*). `theirWorkOf` (`keeping/their-work.ts`, pure) folds the keeper's history into each agent of theirs — any token our server does not keep as ours (`oursOn`: minted rows but agents', the watch, every watch handed over, expired included; D7.2) — and its acts (§5b); `GET /api/apps/:projectId/their-agents` for kept members alone, else 404, never an event's words, a commit's id or message, or a secret's name. A deploy is one act per version, place and run, a run continuing only for whoever began it (A1's sets, BF-M2). A fresh review: no Critical; I1 (above, for Rich) and I2 (a run went on for whoever put the same release on next) fixed red-first; m205–m210. 3616 tests in 120 files twice under FREE (3635 after its rebase onto W8); the seven (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, **together 10 + 14** — its new check 12 —, keeping 8 + 12) and `check-clocks.sh` 9/9 in mock mode; kept as `app-f7-s1-acceptance.sqlite`. No new words. Not seen: a real agent's events (sitting 7's walk).
- **The second run's F7 sitting 2, their agents on the page, DONE** (2026-10-14, `manifest-app-f7-s2`, mock mode, web only, merged at `2d0becf`; the record: the plan's dated entry *Sitting 2*). **Task 2** (`3bf03f1`): Conversations gains a row for each agent of theirs that has acted (`…/their-agents`, with `listTokens` read in the person's session), merged among ours by time without reordering ours (our server lists ours newest-started first): *"Sam Helper · Their agent 'Claude Code'"*, *"… (you) · Your agent '…'"*, *"An agent '…'"*; the chip reads *needs you* while a question waits (*"It's asking something"*, a link to Agents; *"Needs an owner"* to a helper), *working* while it is at work, otherwise none; a revoked or stopped agent's row stays. **Its page**, `/apps/:slug/agents/:tokenId` (`app-agent`, `screens/agents/agent.tsx`): what it has done, newest first under Today, Yesterday or the day, in our words (`actWords`, `their-work.ts`) and never its own; read-only; Agents' rows of theirs link to it (*"What it has done"*). **Task 3** (`29d1922`): `atWorkOf` (D7.5, BF-M1: a build counts only while `getBuild` answers running) and one shared read every minute (`useTheirWork`, in `working-too.tsx` rather than the plan's `at-work.tsx`, which cannot sit beside `at-work.ts`): *"<Name>'s agent '<name>' is working on it too."* [See what it's done] at the top of Conversations, beside the holder line on a waiting conversation, and above the change box's field with *"If you both change the same thing, we read its changes first and carry on."*; it never holds our line. **How it was proved:** written under the HOLD as checkpoints, each test checkpoint red and each code checkpoint green under FREE; a fresh review: no Critical or Important as it graded, its Minors 2 and 3 raised to Important by effect and fixed test-first (`87fba50`: a refused re-read never keeps a build running; the line never sits between their words and [Ask for it]); m211–m219. **3710 tests in 124 files** twice under FREE (load ~130, nothing timed out); 3685 at `3bf03f1`; typecheck, lint, format:check clean; the walk at 1440 and 375 **75/75** (mock mode, the worktree's server on 7105, a fresh database, their read answered from a fixture), its control red; kept as `app-f7-s2-walk.sqlite`. No seven scripts (web only: the plan's rule). Not seen: a real agent's events (sitting 7's walk).
- **The second run's W5, re-scoped as Rich's 12:00 demo's preparation** (2026-10-14, `manifest-app-walk`, nothing committed): 7105 in edge mode on 7100 (real GitHub); *Office hour slots* described, named and built on the real model in 5 m 4 s (the build 3 m 44 s, $0.03); its change looped (→ W8); seven findings, all placed in W8 or the minors. Its edge database kept as `app-w5-w8-edge.sqlite` (with W8's proofs). Its original scope was done by the third run's **W5B** (2026-10-15, above).
- **The second run's W7, owners told once when their app runs one copy short, DONE** (2026-10-14, `manifest-app-w7`, mock mode; the
  record: the addendum to `research/2026-10-14-contract-190-adoption.md`, Decisions 11–14). At Rich's *"Re: 3: yes"* (manifest
  `8e04181`) on the case `67fa118` left open: the platform stopped replacing a live member (`stoppedOf`'s signals) while the rest still
  serve. The keeper decides it **once per stop, at the first look begun after the stop was heard that settles our watch**: answering —
  every owner emailed once (*"<App>: running one copy short"*) and a line in *what happened* (the history, *Since you were last here*)
  for every member, **no band need**; down at a miss of the look's own — never (W4's outage path tells it); one miss, a `410`, or a
  watch still down but answering again settles nothing. `keeping.short` written to history once either way (dated by the deciding
  look; the stop named by its first Incident, `shortSinceOf`, dated by its member's exit). A fresh review (under the HOLD): no Critical;
  I1 (a recovering watch's answer settled it untold) and Minors 1, 3, 4, 5 fixed, 2 in part. The code held as a patch under the HOLD,
  red first under FREE (23), five negative controls red. 3576 tests in 118 files twice under FREE; the seven (seeing 8/8, going-live
  8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 13, keeping 8 + 12) and `check-clocks.sh` 9/9 in mock mode; kept as
  `app-w7-one-short-acceptance.sqlite`. New minors m200–m203. **Not met on 7100 by W5B** either: the platform replaced the killed member at once and never stopped replacing.
- **The second run's W4, contract 1.9.0 adopted, DONE** (2026-10-14, `manifest-app-190`, mock mode; the record:
  `research/2026-10-14-contract-190-adoption.md`). The page reads `Environment.instances`: `asServed` is the set's answering member,
  so a `class` app whose first member stopped still reads as answering; a live address none of whose members answers reads *"Your
  students can't reach it"*, never *"It never answered"*; the Preview reads `Incident.cause`, so an exit is no failed attempt.
  **FE-4's overlap** (the platform now replaces a live member that stops): an exit's Incident is never *"a change didn't go live"*
  — the keeper tells by the events' order (`manifest-coord3`'s `67fa118`: a deploy's `instance.failed` comes before its Incident,
  and a replacement names nobody), because the watch token can't read `cause` at `high`; while the platform replaces, the band says
  *"We're starting it again."* with no [Start it again] and the outage email is held — told once, with the offer, if students still
  can't reach the app when replacing stops or after 10 minutes, to nobody if the replacement brings it back; once replacing has
  stopped (`3a94028`), the band and email say *"It kept stopping, so we stopped starting it again"* and offer [Give this to your
  agent] with the stop's Incident, then [Start it again]. **m178**: `changeRequestedFrom` `'active'` is UBC's to answer, and the
  history line reads *"The Manifest team sent it on to UBC's identity team"*. **m177**: a change for another detail still holds the
  round; the card says *"Another request is with the Manifest team…"*, and the person is emailed *"you can ask for the new detail
  now"*. A fresh review: 2 Critical, 3 Important, 7 Minor, all fixed or recorded; the code written under the HOLD as four patches,
  applied red-first once FREE; nine negative controls red. 3550 tests in 118 files twice under FREE; the seven acceptance scripts and
  `check-clocks.sh` in mock mode (seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 13, keeping
  8 + 12, clocks 9/9); kept as `app-w4-190-acceptance.sqlite`. **FE-62** written (`incident.opened` carries `cause`), placed in B's
  Task 5. New minors m198, m199. **Seen on 7100 by W5B** (2026-10-15): a `class` app's member killed and replaced; the page held (no failed change, no band, no email).
- **The second run's W6, a tenth minors round, DONE** (2026-10-13, `manifest-app-spare` in the worktree `manifest-app-w6`, mock mode;
  the record: `minors.md`'s dated entry). Nine fixed test-first with new words: m140 (`BUILD_MODEL_NONE`: *Waiting on Manifest*), m145
  (the owners' email says what their agent's question would act on), m154 (a spent month or no model on the assessment card: whose month
  and when; no report, no *Try again*; our own `SUGGEST_MODEL_NONE`), m168, m171, m173 (`LineView.holder.waitingOn`), m174
  (`changeAskedOf`: a change's answer after launch, linked to the Overview), m176 (`handedBackEmails`), m179 (`alsoOf`: a drop or a move
  named before it is sent); **A2's (i)** (`ai.models_withdrawn` reaches the watch token's stream, so no finding: a history line wherever,
  an email to owners for the live address once live, one per app per hour). m177 → **FE-60**. A fresh review: no Critical; I1 (the
  platform's `MODEL_NOT_AVAILABLE` passed on is a failure, not *no model*) and Minors 3, 4, 6–10 fixed; Minors 2 and 5 recorded as m190,
  m191. 3481 tests in 118 files twice under FREE at the rebased tree; the seven and `check-clocks.sh` in mock mode, twice (before and
  after the rebase). **Ours, for Rich:** the For Rich row. Its databases kept as `app-w6-minors10-acceptance.sqlite` and `-2`.
- **The second coordinated run's W2, DONE** (2026-10-13, `manifest-app-i1`, mock mode; the record: F5b's dated entry *Sitting 6*).
  **F5b Task 9, I1 (a)** at Rich's (a) (`6a4ae2a`), with **the platform's F16(b) adopted** (`3bcb269`, `0c7a2a3`; contract 1.8.0
  unchanged): production's step reads its checklist item while UBC's registration is in force — covering what goes live it is done
  whatever change is in flight, its line saying where (*"A change is with the Manifest team."* …); not covering it with nothing asked it
  **needs you**, the card's own [Start] drafting the change and [Send it to the Manifest team] (`a8e6af9`); a change's draft held
  against `getSpec` (the newest valid manifest, where the platform draws it); a change asking UBC for nothing new
  (`LAUNCH_CHANGE_EMPTY`) says the way out, *"Your newest version needs nothing more from UBC's identity team: put it on your trying-out
  address."* (the review's I1, `1a82cf0`), only while the newest version is the one it was drawn from (the re-review, `0c088b5`). A
  fresh review: no Critical. 3423 tests in 118 files twice under FREE; the seven (seeing 8/8, going-live 8/8, slice 8/8, describing
  18/18, building 12/12, together 10 + 13, keeping 8 + 12) and `check-clocks.sh` 9/9 in mock mode; the walk at 1440 and 375
  (`approved`, the iam item rewritten unmet, 35/35; `change-before-launch` 15/15). Kept as `app-w2-i1a-acceptance.sqlite`. **Ours, for
  Rich:** the six sentences in the For Rich row. New minors m195–m197. **Not seen:** I1's case on 7100 (W5's walk if it meets one).
- **The second run's W3, a ninth minors round, DONE** (2026-10-13, `manifest-app-minors9`, mock mode; the record: `minors.md`'s
  dated entry). **Twenty-five fixed test-first:** m64 (`check-keeping.sh`'s check 1 judged by the first answer's `until`, past 18
  November; the page never revokes the id it just minted), m150 (the press test's flake found: counted once the page has read), m151
  (`useFocusTo`: the focus never falls to the page after the assessment's and registrations' presses), m152, m153, m155, m156, m157,
  m158, m159, m161, m162, m163, m164, m165, m166, m169, m170, m175 (the detail card re-reads every minute while it waits), m180 (its
  apostrophes curly), m181, m182, m184, m185, m186; m160 found already fixed (`be5c376`); **m178 written up as FE-59**. A fresh
  review: no Critical; I1 (a StrictMode 404 read) and I2 (m157's revoke cutting a token our server may still use) and seven Minor
  fixed. **Ours, for Rich: no new words.** 3396 tests in 118 files twice under FREE; the seven in mock mode (seeing 8/8, going-live
  8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 13, keeping 8 + 12) and `check-clocks.sh` 9/9; m64's and m164's
  controls red on the old forms. Its database kept as `app-w3-minors9-acceptance.sqlite`.
- **The second coordinated run's W1, DONE** (2026-10-13, `manifest-app-m167`, mock mode; the record: `minors.md`'s dated entry *W1*).
  **m167** at Rich's "yes" (`4d944e1`): a change from [Take it out] keeps its attribute's name in the conversation's piece
  (`Piece.attribute`) and hands it to the change planner and to the lead, as context never shown; a name like code the planner writes
  into the plan anyway is asked once more (m143's rule). Our routine call, told to `manifest-coord3` first: the lead gets the name too
  (only it edits `manifest.yaml`'s `auth.attributes`); rejected: the planner alone. **No new words.** **m141** closed, measured within
  its deadlines on 7100 by A8 (*No longer applies*); **m104**, **m130**, **m131** confirmed closed (A4). 3327 tests in 118 files, twice
  under FREE. Not seen: the real planner and lead on an attribute the platform flags unread (7100's; W5's walk if it meets one).
- **The coordinated run's A1, Rich's two `ask-my-notes` defects, DONE** (2026-10-08, `manifest-app-w1`, mock mode; the
  record: [`minors.md`](./minors.md)'s dated entry): **a `high` or `very-high` app's change is planned again** (`ec7cf43`: the
  model its session offers; our own `PLAN_MODEL_NONE` where none, never *"waiting on a Manifest administrator"*), **a
  change's planner reads what the draft printed last** (`e25cdd2`: the sandbox's last 50 lines, the latest 4,000 characters,
  as the app's own words), and **m143 at Rich's *"(b) Every part + names"*** (`ac04877`: the re-ask over every part of a
  change's plan and a printed name like code). No W0 (Rich's answer 5); **A8's 7100 walk proves both, a `very-high` change
  among them** (m141). **Ours, for Rich:** `PLAN_MODEL_NONE`'s sentence. New minors **m140** (the round's own "no model"
  still says administrator), **m141** (the plan's deadlines on other models, unmeasured), **m142** (the lead never reads
  the output), **m144** (a round ending after its app's DELETE fails its foreign key, `INTERNAL`, unseen; found in the
  acceptance). 2965 tests twice; the seven acceptance scripts in mock mode at `4b41cf9`, the counts of every round before;
  contract 1.8.0's fixtures adopted in three tests (`4b41cf9`).
- **The U1 adoption, DONE** (2026-10-08, the coordinated run's A2: `manifest-app-w2`, finished by `manifest-app-w9` after w2's
  session exited at ~10:25; mock mode; the record: [`research/2026-10-08-u1-adoption.md`](./research/2026-10-08-u1-adoption.md)).
  `231a33d` is the platform's U1 NOTICE's ask, test-first: the lead declares `data.classification` every time in U1's four
  levels, any personal information `high`; an Incident refused to our token at `high` and above reads as `high`;
  `web/src/words.test.ts` holds every sentence in `words` free of *confidential*. `85cb12e` holds the fresh review's fixes. The
  two sentences name no cause we cannot know: *"The model we were using is no longer allowed to work on your app. Carry on
  continues with the on-campus model."* and *"The model we were using was stopped part-way, then allowed again. We carried
  on."* The lead is told S2: an app at `high` or `very-high` asks only `default-chat-onprem` for its own AI, and has no embedding
  model. *(Changed by Rich, 2026-12-23: only `very-high` is on-premise alone; see *An app's own AI* below.)* `api-findings.md` records the U1 landing; its 1.7.0 lines for FE-46/47/5's breaks say 1.8.0. **Ours, for Rich:** those
  two sentences. **For Rich:** whether *Keeping watch* tells owners of `ai.models_withdrawn` (unread by our keeper), and whether
  a person hears that their app's level rose (under narrowing nothing we use is withdrawn, so nothing is said). 2967 tests in
  110 files, twice, on `850b097` (the same code), against manifest `7a0e47c` (1.8.0). The seven acceptance scripts in mock mode
  on a fresh worktree database: seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 13,
  keeping 8 + 12.
- **The coordinated run's A4, DONE** (2026-10-08, `manifest-app-w4`, mock mode; the records: F6b's plan, dated entry
  *Sitting 7a*, and [`minors.md`](./minors.md)'s A4 entry). **F6b sitting 7a**: their agent's question says who, or which
  version (FE-5 (a), Task 15 written `1ae2e4b`, built `5c7558a`). It names a member by name; anyone else by CWL login or email,
  in mono, else *someone* and *We can't tell who that is.* (never a PUID or id); a deploy by its release's day and where it
  goes. The honest line stays for `object: null` only. **The platform's sitting 2 adopted** (contract 1.8.0): FE-53 `7d8542c`
  (a question waits until its event's `expiresAt`; whose agent asks by `tokenMintedBy`, on the band and in the email; **m130,
  m131 closed**); FE-54 `9c18ac4`, with the review's I1 `89c5106` (a change after launch is judged by
  `sensitiveSinceApproved`; the platform's null with nothing to name says nothing; **m104 closed**). A fresh review: no
  Critical, I1 fixed. 3026 tests in 110 files, a clean pair under FREE (m150, a load-only flake in `live.test.tsx:445`, in a
  third run). The seven acceptance scripts in mock mode at `d29dcc6`: seeing 8/8, going-live 8/8, slice 8/8, describing
  18/18, building 12/12, together 10 + 13, keeping 8 + 12. The walk of *Agents* 43/43 at 1440 and 375. **Ours, for Rich:**
  the card's sentences (F6b Task 15's *Words proposed*), and the email's *"Your agent asked to …"* / *"<Name>'s agent asked to
  …"* for an agent with no name we know. New minors m145–m150. **For A7:** Task 14 is still a sketch, written at its own Step
  0. **For A8's walk:** the card's object is seen on 7100 only through a real agent's question (`members:manage` or a
  production deploy).
- **The coordinated run's A8, DONE** (2026-10-08 to 10-13, `manifest-app-w8`; the records: F5b's entries *Sitting 5, half one*
  and *half two*, F6b's *Sitting 7, the walk on 7100*, `minors.md`'s two A8 entries). Half one (mock mode): `scripts/check-clocks.sh`
  (`078cf86`; run it after `check-keeping.sh`, the mock at `MANIFEST_MOCK_RECORDS=drafted MANIFEST_APP_MOCK_REQUESTS=<file>`, as `REQUESTS=<file> bash
  scripts/check-clocks.sh`); the whole-branch review's I2, I3, M1, M4, M5 fixed (`def891e`). Half two (edge mode): the joint walk on `a8-clocks-1` with
  **`scripts/walk/clocks-7100.ts`** (`4c7c093`, `2d24125`: make, change, page, team, launch, team-watch). A1, A3, A4 and A7 all seen
  to hold on 7100; m141 and m142 hold; m167's and I1's cases not reached. **Found and fixed there: `be5c376`**, the assessment card's
  StrictMode read said *couldn't suggest* while our agent worked. **Rich's click**: its first try stopped at the platform's own scan
  of its `proxy-addr` pin (**FE-57**, fixed on the platform `5869070`); the second, on his `reading-updates`, went all the way,
  *"All worked, no notes"*, the new words *"Approve as built"*. **FE-58**: the project list's 500 while a project is made (the
  platform's, tracked `b4fb9b5`). 3318 tests twice; the seven and `check-clocks.sh` in mock mode.
- **The coordinated run's A7, DONE** (2026-10-08, `manifest-app-w7`, mock mode; the records: F6b's plan, dated entry *Sitting
  7b*, and [`minors.md`](./minors.md)'s A7 entry). **F6b sitting 7b**: a new sign-in detail asked for through the Manifest team
  (FE-47 as it landed, manifest `3565b10`; Task 14 written `c4bec8f`). **Our server** (`568b656`): a round stopped for the
  detail is *waiting* while the change is with the Manifest team or UBC (`changeWaitsOf`, from the kept history: the chip, the
  app's conversations, the band, no *"we need you"*), and its person is emailed when UBC's answer is recorded, linked to the
  conversation. **The page** (`7e2645c`): the card reads production's registration (to ask, with the team, with UBC, handed
  back, UBC's questions, agreed), and **[Ask UBC's identity team]** drafts the live registration again as a change and sends
  it, only what the card named. A fresh review: no Critical; six Important fixed (`4c8b823`); the walk's two defects fixed
  (`4c8b823`, `278cba4`: a React key warning at every load). 3303 tests in 118 files, twice under FREE. The seven acceptance
  scripts in mock mode, twice (at `7e2645c` and `278cba4`): seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building
  12/12, together 10 + 13, keeping 8 + 12. The walk at 1440 and 375: default 67/67, `change-with-team` 19/19. **Ours, for
  Rich:** the press *[Ask UBC's identity team]* (his word question, D14.6), *"Sending it to the Manifest team…"*, *"We couldn't
  send it to the Manifest team just now. Nothing has changed."*, *"What it needs from UBC's identity team has changed, so
  nothing was sent. Read it again, then ask."*, the chips *"Waiting on the Manifest team"* / *"Waiting on UBC's identity
  team"*, the email *"UBC's identity team answered about the new detail "<title>" needs for <App>. The conversation says
  whether we can carry on:"*, and A6's hand-back email's *request* for *change*. **FE-47 adopted and FE-55 recorded landed**
  (`api-findings.md`). New minors m173–m182. **For A8's walk on 7100:** mock mode cannot show our server's *waiting* (the mock
  streams no records event): on 7100, a change whose plan adds a detail (e.g. *eduPersonAffiliation*) stops at the card;
  [Ask UBC's identity team] sends it (the queue's `iam-change-to-file`); the conversation then reads *waiting* in
  *Conversations* and leaves the band; `operator` files it (`submitIamRegistration`), then records UBC's answer `submitted`,
  then `active` with the detail; the person's email reaches Mailpit; the card says agreed; [Carry on] builds.
- **The coordinated run's A6, DONE** (2026-10-08, `manifest-app-w6`, mock mode; the record: F5b's dated entry *Sitting 4*,
  [`minors.md`](./minors.md)'s A6 entry). **F5b Task 7** (`fa08f83`): the registrations' cards on Going live's steps 2 and 3 —
  [Start] drafts it in the person's session; *What it asks UBC for*, in our words by attribute name, never the entity,
  addresses, certificate or metadata; an unread attribute needs them, with [Take it out] (a change of our words carrying
  `attribute: { name }`, found again at `GET /api/apps/:projectId/attributes/:name/conversation`); a stale draft told by
  structure (`staleOf`) and drafted again, never sent; [Send it to the Manifest team] (`sendIamRegistration`), every refusal by
  its code. F5's admission and `sending` are gone: every step is theirs. `platform/api.ts` gains `draftIamRegistration`,
  `sendIamRegistration`, `getBuild` and `getSpec`. **Rich's yes of 16:09 (b)** (`733d127`): every owner is emailed when the
  Manifest team hands a record back. The review (fresh): no Critical; I1, M3, M8 fixed (`535ade5`); m172 fixed (`9b8307f`).
  3247 tests in 117 files, twice. The seven in mock mode: seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building
  12/12, together 10 + 13, keeping 8 + 12. The walk at 1440 and 375: assessed 30/30, the default 20/20, the re-walk 12/12.
  **Ours, for Rich:** the failed send's *"We couldn't send it just now. Nothing is lost."*; *"one more thing about each
  person"*; I1's five refusals; the hand-back emails. **For Rich:** FE-56 (the platform's send never checks the commit a draft
  was drawn from) and m167. New minors m165–m171. **For A8:** `check-clocks.sh` step 5 has its server route; on 7100, see
  whether *"Stop asking UBC for their first name…"* takes `givenName` out (m167).
- **The coordinated run's A5, DONE** (2026-10-08, `manifest-app-w5`, mock mode; the record: F5b's dated entry *Sitting 3*,
  [`minors.md`](./minors.md)'s A5 entry). **FE-46 adopted as it landed** (our names matched): *what happened* says the Manifest
  team's step — sent to the team, sent on to UBC (Rich's lines), handed back (ours) (`49a57ed`); a record the team hands back,
  or drafted again since it last went anywhere, is the person's to check and send (`a03ac6c`, `87aeffb`). **F5b Task 5**
  (`6c02248`): *Privacy answers*, our agent, on the person's agent session; POST/GET/PUT `…/assessment` routes; **store version
  9** (`assessment_answers`). **F5b Task 6** (`6ece1dc`): the assessment's card on Going live ([Start]; *What Manifest filled
  in*, closed; a field per gap in our words, saved as typed; [Send it to the Manifest team], every gap answered; *What you
  sent*); the band's [Start them]; the going-live need from a step that needs them. `sending` is step by step (`SENDING =
  ['assessment']`) until Task 7. A fresh review: no Critical; I1–I4 fixed (`87aeffb`). 3160 tests in 114 files, twice. The
  seven acceptance scripts in mock mode: seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together
  10 + 13, keeping 8 + 12 (8 + 11 first: m164, the check's own race). The walk at 1440 and 375: none 12/12, drafted 10/10,
  with-team 12/12. **Ours, for Rich:** the twelve gap questions; *"We couldn't suggest an answer to this one from your app.
  Say what you know."* and *"Every question needs an answer before it's sent. “Not decided yet” is an answer."* (replacing the
  design's *"Only the Privacy Office can answer this one…"*, untrue under his FE-46 (ii)); *"We couldn't start it just now.
  Nothing is lost."*; *"The Manifest team handed it back."* · *"They'll be in touch about why."* and the history's two
  hand-back lines. New minors m151–m164. Its acceptance database is kept as `app-a5-acceptance.sqlite`.
- **Minors, an eighth round, DONE** (2026-10-08, `manifest-app-w3`, the coordinated run's A3, mock mode; the record:
  [`minors.md`](./minors.md)'s dated entry): **m137** (`b8e5dfa`, `9392466`: *Waiting to reach your students* reads the live
  address in its own reading, and tells the Overview when it finds a newer one), **m139** (`3012516`: a quiet reading that
  fails in part keeps a version's date, and, shown again, the sign-off read for that same version; on Going live too),
  **m138** (`5e887c8`, `9392466`: a landing keeps what the reading named as the press started; one candidate per reading; on
  landing the panel reads again, so a reading begun mid-press is never drawn), **m144** (`fd76ed6`, `a4b5d92`: a round still
  ending as its app is deleted saves, says, traces and reports nothing). The review: no Critical; I1 and Minors 2–7 fixed.
  **Ours, for Rich:** no new words. 2987 tests twice; the seven acceptance scripts in mock mode at `fd76ed6` and `a4b5d92`.
  Skipped: m140 (new words), m141 and m142 (A8's walk). **For A8's walk:** I1's fix rests on the platform's
  `listEnvironments` naming the new instance as soon as `deploy` answers healthy; the walk sees it.
- **Minors, a seventh round, DONE** (2026-10-03, late evening, `manifest-app-cf`, mock mode, coordinated by `manifest-af`; the
  record: [`minors.md`](./minors.md)'s dated entry): **m134** (`f191d2b`: no production registration *in force*, read from
  `readiness.ts`), **m136** (`25f045e`, `c1a0705`: the panel's shown-again read; the facts' live region filled only when a
  press's ending gives way, `LetStudentsIn`'s `onHold(hold, gaveWay)`), **m135** (`91793a6`, `155696d`: *"We don't know this part
  yet: it was never written down."*, who gets in included, kept on the next change), **m99** (`94350b3`, then `bd696e3` at Rich's
  23:31 *"Line only while the press works"*), **m73** (`f66eb11`, `25bef8d`), **m106** (`6803954`), **m103** (`72bcd99`),
  **m105** (`d096a5d`). **Accepted by Rich:** m45. **Ours, for Rich:** m135's sentence, m103's undated words, m73's moment. The
  review, the walk, the acceptance and the gates: its entry.
- **Minors, a sixth round, DONE** (2026-10-03, evening, `manifest-app-c1`, mock mode, coordinated by `manifest-af`; the record:
  [`minors.md`](./minors.md)'s dated entry): **m133** (`97d1ce4`, `cadee0f`: `rounds.interruptedOnBoot()` and `line.onBoot()` in
  Fastify's `onListen`, before the keeper, each its own `try`; Review Focus 3's *"before this server can listen"* replaced; the
  listen names an address, as `main.ts` says), **m82** (`170ea27`, `5a6fb10`: **`Keeper.readMembers`** with a stranger's change
  token, kept by `keepMembers`), **m67**'s first scan a minute after `start()` (`1965e40`), **m46** (`9559b1f`, `2f867b0`: opened
  on `needs: token`, the interrupted card), **m41** (`d41b8e6`: **`readFor`** in `trying-out/parts.tsx`, five minutes by the
  clock, no overlapping reads), **m101** (`0bb0c8b`, `d4a6ef2`), **m98** (`8b83978`: the Overview's rows in Going live's list).
  **Accepted by Rich:** m16, m67's guard. **Ours, for Rich:** no new words. The acceptance and the gates: its entry.
- **F5b's sitting 1, the measurements on 7100, DONE** (2026-10-03, 20:35–21:17 PDT, `manifest-app-79`, coordinated by
  `manifest-af`; the record: the plan's dated entry, its (S1) marks, the ledger): M1–M8 on `f5b-measure-1`; the corrections
  above; FE-55, m134, m135; **the `__Host-` adoption's clicked half: rehearsed headless 6/6, `MODE=edge check-slice.sh` 4/4,
  then Rich's click (21:12, *"all looked great"*)**. Documents only: no code changed, no Vitest of ours ran.
- **Rich's minors and a fifth minors round, DONE** (2026-10-03, evening, `manifest-app-f6`, mock mode, spawned by Rich,
  coordinated by `manifest-94`; the record: [`minors.md`](./minors.md)'s dated entry, `api-findings.md`'s FE-54 and FE-53):
  **m69/m76** (`2d2f887`): the keeper holds a round's *we need you* a minute (the platform revokes the token before it tells
  our stream), then says why it stopped, *"Your change to <App> stopped because the app was switched off."* (or *deleted*, or
  *you were taken off the app. Its owners can add you again.*), *"Building <App> stopped because…"* for a first build; a
  deletion heard while a round works is told at once, before the rows go; someone who left by their own word, or a minute our
  own watch stopped with nothing else heard (FE-48), is told nothing; a stop decides what is held (**F6b Review Focus 1's
  *nothing* for a removal is replaced**). m109, m119, m123 in his words; m107, m112, m114, m117 ours (his *"Yes, its call"*);
  **m70** (`7cc841c`: the keeper starts in Fastify's `onListen`, so an idle watcher refused 7105 starts none;
  `check-together.ts` starts its own), **m11** (`9b31e00`), **m12** (`eda591b`: `RoundView.forgotten`). **The fresh review's
  fixes** (`ad1eb6b`: a leave silent whichever word comes first, the switch kept from the event, **`Keeper.deleting`** called
  by our DELETE route before its Stop; `5b763d8`, `a54e88c`, `3066286`); **m133** new (an idle watcher still marks the live
  server's rounds interrupted: Review Focus 3's *"before this server can listen"*, a ruling). 2878 tests twice; the seven
  acceptance scripts in mock mode on the dev database as it was, before and after the review's fixes.
- **Rich's decisions, Q10, m129 and a fourth minors round, DONE** (2026-10-03, afternoon, `manifest-app-5a`, mock mode,
  spawned by Rich, coordinated by `manifest-94`; the records: the adoption note's *Part four*, [`minors.md`](./minors.md)'s
  dated entry, `api-findings.md`'s FE-44, FE-45, FE-53): `3c5521e`, `f8f55b7`, `275e2b5` (his decisions recorded, two of their
  times corrected); **`e8072e2` (Q10)**: `EventFrame.actor` kept with each event (store **version 8**, `history.actor`), an
  administrator who is not a member named in *what happened* (*"Operator One, a Manifest administrator, switched it off, and
  said: ‘…’"*, *"…, worked on it, and said: ‘…’"*, one line per act within the hour) and in the people emails; **`937f99f`
  (m129)** and **`0d9dc10` (m132)**: whose agent asks, on the card, the email and the band; minors m13, m94, m43, m9, m108, m84,
  m40, m35, m28, m81, m120, m6, m5; the review's fixes `d4cd8b0` (I1: an added person named from their own event's read).
  **Ours, for Rich:** *"An agent '<name>'"* and *"an agent is asking something"* where the maker cannot be named; Q10's fold
  (told to `manifest-94`). 2831 tests twice; the seven acceptance scripts in mock mode on the dev database as it was. **The mock
  streams no administrator**, so Q10 is seen only in our tests until a sitting on 7100.
- **Minors, a third sitting, DONE** (2026-10-03, overnight, `app-minors-3`, mock mode, spawned by `manifest-3d`; the record:
  [`minors.md`](./minors.md)'s dated entry): server m126, m122 (watch half: **closed**), m83, m18, m37, m31, m32, m27, m86, m38,
  m39; web m15, m42, m93, m17, m10, m29, m49; `check-together.sh`/`.ts` hand over secrets naming their own ids (`1b12316`).
  **New refusals of our own API** (no new code): a token id beside a secret that does not name it is `400 KEEPING_INVALID`,
  `PROJECT_INVALID` or `CHANGE_INVALID` (`api/token-names.ts`'s `secretNames`). **Ours, for Rich:** no new words; m17's quiet
  failure and m83's absent id not read from the secret, each a line to change. **The review** (fresh, read-only):
  no Critical, nothing of Rich's taken, no caller broken; its fixes in `abaf069` (m93's focus, m126's reset kept, m18 after
  *done*, m38 guarded); **the final review's two I2 tests are now held by m17** (every reading during a press is quiet, and I2's
  `lastSeen` is reached by none today). 2785 tests twice; the seven acceptance scripts in mock mode on the dev database as it
  was; our mock restarted on Task 10 (`efcaaeb`).
- **The faculty-ready adoption, part three, DONE** (2026-10-03, overnight, mock mode, spawned by `manifest-3d`; the record:
  `research/2026-10-01-faculty-ready-adoption.md`, *Part three*): `5e656e4` (***Agents* by `Token.mintedBy`**: `rowsOf(tokens, kept,
  members, now)`, `Row.minter` always the platform's; `listMembers` read with the page; `KeptTokens.agents` ids alone, its `by`
  dropped: m122's agents half, m127), `2755283` (**[Revoke] answers no question**: Decision 16's reject step gone with *"This agent was
  revoked."*), `d6037d8` (**`pending_action.expired`** held for every cause at `/api/needs` and in `check-together.ts`'s check 8; **a
  question waits no longer than its token** where we kept its end, `tokenEndsOf`, in the band and the owners' email), `f84c6bf` (F8's
  `422` with the platform's exact body, a streamed request's; m62 no longer applies). **Ours, for Rich:** no new words; m129
  (*"Your agent"* for another's agent) and m130 (the band's day for a token made elsewhere); m131 found by its review. 2752 tests twice; the seven
  acceptance scripts in mock mode on the dev database as it was; our mock restarted on `d8ce094`'s rebuilt contract.
- **The `__Host-` adoption, part two, DONE** (2026-10-03, overnight, mock mode, spawned by `manifest-3d`; the record:
  `research/2026-10-01-faculty-ready-adoption.md`, *Part two*): `39b4a0b` (**`whoIs(cookie, config)`** reads
  `sessionCookieFor(config.origin)` alone, `__Host-manifest_session` through the edge and the plain name in mock mode; a plain
  one beside `__Host-` ignored, as the platform's Decision 8; two of the name read still none, FE-28 (b); it asks at
  **`Config.sessionOrigin`**, through the edge in edge mode, the mock in mock mode; `platformOrigin` is the token calls'
  alone; the test platform reads the plain name exactly and `AS_ALICE`… are the `__Host-` name), `68bbbcb` (**`jar_holds`** in
  every `check-*.sh`, by curl's name field; the walk's **`sessionCookie(app)`**, and `signIn` signed in only by it, carrying
  `__Host-manifest_login` across the hops; self-test 55), `7ef6bea` (the start line), and `5d17771` (the platform's Task 13:
  two Token fixtures gain `mintedBy`, nothing more). **Ours, for Rich:** the note's question 9 answered our way (a plain
  cookie beside `__Host-` is ignored, not fatal); no new words. **Proved on 7100** headlessly as `instructor` (nothing made,
  signed out): the `__Host-` login cookie across the three hops at `Path=/`, our `whoIs` (edge config) answering *Test
  Instructor*, the old request to 7100 itself `401`. 2742 tests twice; the seven acceptance scripts in mock mode on the dev
  database as it was (**stopping our server was refused by the classifier**, so not a fresh one); our mock restarted on
  Task 13's fixture. Minors **m127** (the fixtures' maker) and **m128** (`close-out.sh`'s mock name), open. Owed: Rich's click
  on `app.` in edge mode, at F5b sitting 1 (row 1).
- **The 1.6.0 adoption, part one, DONE** (2026-10-03, overnight, mock mode, spawned by `manifest-3d`; the record:
  `research/2026-10-01-faculty-ready-adoption.md`, *Part one*): `4c5144f` (Step 0 in `api-findings.md`), `5ea2275` (our
  `/api/problems` keeps `requestId`, a UUID, in `platform_request_id`), `b331142` (`refusalOf` carries `requestId`;
  **`reported()`**, what a report of a refusal carries, used by every report from a platform refusal; `UNEXPECTED`'s status 0
  no longer sent, which lost those reports), `3746337` (`PlatformRefusal.requestId`: the round's, the work's and a secret's
  rows and lines), `79cf355` (FE-29: moment 3's limits read `error.limit.resetsAt`; our copy of the rules only when it states
  none), `fa80bf0` (**`refusedLine()`**: every refused read's console line names the id), `d5e1274` (m125: a session start
  refused as the model's keeps the id, `ModelError.requestId`), `3518242` (m124: our refusals relaying the platform's carry it as
  `error.platformRequestId`, read by `OurRefusal` and reported by **`ourReported()`**; and the shell's refused `getMe` and *Name
  it*'s mint, missed at first). **Ours, for Rich:** the person is shown our reference alone, never the UUID (no new words).
  `error.session` unused (each start a fresh key); FE-31, FE-50, FE-51 move nothing. **2722 tests twice**; the seven acceptance
  scripts from a fresh dev database, three times. m124 and m125 found and fixed; **m126** open.
- **F6b sitting 6, DONE: F6b EXECUTED** (2026-10-03, `manifest-app-a1`, mock mode, then **edge mode** in `manifest-71`'s
  7100 window; the plan's entry *Sitting 6*): `fee43d9` (**`scripts/check-together.sh` and `.ts`**: half one our API as the
  mock's one person, an owner; half two four people, our server and keeper in-process, real email to Mailpit; the mock
  trusts one session since FE-26), the whole-branch review's two Important fixed in `726bb53` (**I1:** someone who takes
  themselves off tells our server, `POST /api/apps/:projectId/leave`, `keeper.left`: the asker's own standing alone, their
  work ended, so a watch's minter who leaves is never emailed about work no longer theirs; a yes to an agent's
  `members:manage` question looks at our watch again; **I2:** *Yes, once* on a question gone during the second sign-in
  says *"It has stopped waiting."*, its id kept for the way back in `sessionStorage`), **`scripts/walk/together-7100.ts`**
  (`853d159`, `6b6cb59`, `2054949`, `c4c9649`): every step passed on `f6b-measure-1` (People, theirs read and stopped, a
  change signed off by operator and let through to students, their agent's question, someone taken off, tidy), the walk's
  own seven bugs fixed. **Rich's click**: all four of the design's *Success*. 2651 tests twice; the seven acceptance
  scripts from a fresh dev database, twice. Minors m120–m123 (**m123 found on 7100**: the change planner's machinery
  words in a plan's *Things we assumed*).
- **F6b sitting 5, DONE** (2026-10-02/03, `manifest-app-ba`, mock mode; the plan's entry *Sitting 5*): `495af2b` (Task 11:
  ***Agents***, `screens/agents/`: ours by our kept ids, theirs in words, **[Revoke]** asked in place where it can work, an
  agent of their own let in, its key shown once and kept nowhere), `f14a877` (Task 12: **their agent's question**: the
  keeper emails each owner once, the band's `agent-asks` need from history until answered or a day old, the card on
  *Agents* for an agent that can still act, **[Yes, once]** behind the second sign-in, **[No]** with their words or *"No
  reason given."*), `a96a907` (the walk's 375 fix), the review's fixes `4c44f2a` (**[Revoke] revokes first, then answers
  *no***; **every watch id we were handed kept**, store **version 7** `watched`; a refused revoke says what is true; a
  failed re-read keeps the key). 2638 tests; the walk 35/35 at 1440 and 375, twice; the six acceptance scripts from a
  fresh dev database, twice. Minors m107–m119.
- **F6b sitting 4, DONE** (2026-10-02, `manifest-app-30`, mock mode; the plan's entry *Sitting 4*): `093ff61` (Task 8:
  each commit's sensitive fields kept, the kind of change said on the work panel), `7a3d476` (Task 9: a build refused
  `SPEC_ATTRIBUTE_NOT_REGISTERED` stops at once, the details from `getSpec` minus the registration; the card and
  **[Leave it out]**), `6efc46e` (Task 10: *Waiting to reach your students*, `screens/overview/new-version.tsx`; F5's
  `LetStudentsIn` gains `afterLaunch`), the review's fixes `3c31dd0` (the kind only for rounds since launch, `null`
  otherwise; the panel's sign-off unmet as F5b's `SignOff`, UBC's two named, no [Going live]; [Stop here] on the detail
  card; a detail failure only read, or carried on, never a try). 2541 tests; walks 39/39 and 40/40 at 1440 and 375; the
  six acceptance scripts from a fresh dev database, twice. Minors m98–m106.
- **F6b sitting 1, DONE** (2026-10-02, `manifest-app-30`, **edge mode** in `manifest-96`'s 7100 window; the plan's entry
  *Sitting 1*): M1–M5 on `f6b-measure-1` (made, launched, a second version live). `52a1717` (M3–M5) and the close-out
  commit. **What moved:** `auth.attributes` is a catalogue of five, any other refused at the commit (`SPEC_INVALID`); an
  unregistered one fails the build with `SPEC_ATTRIBUTE_NOT_REGISTERED` on the conversation token's stream, and
  `getLaunchRecords`' `registeredAttributes` answers that token; the owner's re-escalated press asks the step-up, then
  `409 RELEASE_REESCALATED`; `sensitiveFields` stays after approval (`reescalated` is the signal); FE-48 seen live (and the
  `4401` carries a reason after all); FE-50 is the code's rule (a helper cannot answer even their own agent's question);
  **FE-51** and **FE-52** written; **Decision 16** (ours); **m97** (our history loses a removed person's name). 2476 tests
  twice; no code changed.
- **F6b sitting 3, DONE** (2026-10-02, `manifest-app-b8`, mock mode; the plan's entry *Sitting 3*): m77 `9502d7c` (ids
  beside the names: `LineView.holder.by`, `RoundView.stopped.by`), `005a552` (the platform's six calls; People in the
  rail, Agents with its page), `1559bc6` (**People**, moment 18: `/apps/:slug/people`), `842a403` (**working together**:
  another's conversation read-only, an owner's Stop, who stopped it), the review's fixes `3912ff3` (what a colleague
  reads, **a set-aside keeps who**: `PieceView.stopped`; People's focus; FE-48's page half; an owner may leave). 2476 tests
  twice; walks at 1440 and 375; the six acceptance scripts from a fresh dev database. Minors m87–m96.
- **F6b sitting 2, DONE** (2026-10-02, `manifest-app-b8`, mock mode; the plan's entry *Sitting 2*): `a751003` (every
  member reads every conversation on an app, only its own person acts, an owner may stop it: `api/sharing.ts`,
  `api/work-end.ts`), `2e3a21a` (store **version 6**, `minted`: the ids of the tokens our page mints, never a secret;
  `GET …/minted`, `POST …/agents`; the page sends `tokenId` beside every secret), `144d513` (someone taken off an app has
  their work here ended, on `member.removed` or the next read of the members: `Keeper.onRemoved`), the review's I1 and I3
  `2169b13`, a flake `32887f1`. 2386 tests twice; the six acceptance scripts from a fresh dev database. **The review's I2
  is carried with m69 for Rich (m76), a departure from the plan's Review Focus 1**; its minors m77–m86.
- **F6, *Keeping watch*, EXECUTED** (2026-10-02, `manifest-app-c0`; the plan's entry *Sitting 7, part two*): the walk on
  7100 (`scripts/walk/keeping-7100.ts`, its first run there; **four of its own bugs fixed**: a closed disclosure read,
  `student` refused as a member (the helper is `operator`), §7's working-line trap at the second sign-in, the history's
  *"… added …"*) and **Rich's click** (*"yes it all looks good"*): the fall emailed both owners in 65 s, *Start it again*
  with his second sign-in, switched off and back on, the history. **m69 seen live** (a switch-off mid-round emails *"we
  need you"*); **m75 found** (an outage ended by a switch-off never gets its recovery line). Its sittings 1–7: the plan's
  table and entries ([`plans/2026-10-01-f6-keeping-watch.md`](./plans/2026-10-01-f6-keeping-watch.md)).
- **F5b sitting 2, merged** (2026-10-02, `manifest-app-c0`; built on the branch `f5b-s2` by `manifest-app-80` overnight;
  the plan's entries): rebased onto `main` (m1–m4 met it: every conflict kept both sides; **m3 carried onto the step card**,
  its title at `h2`), the review's M9 test (a switched-off app's unasked sign-off raises no need), fast-forwarded to
  `807347f`; **the walks at 1440 and 375 in the mock's seven stages** (`MANIFEST_MOCK_RECORDS` none, assessed, approved,
  default; `MANIFEST_MOCK_APPROVAL` pending, rejected, default): **one defect found and fixed** (`fc0cce1`: a grid `<li>` is
  no list item, so the steps after the first were unnumbered and the current one read *1.*); the six acceptance scripts
  pass from a fresh dev database. **Its *For Rich* items are in *Open for Rich*, below.**
  - **A background session in a sibling worktree** (F6 sittings 6 and 7, F5b sitting 2): `git worktree add -b <branch>
    /Users/rich/Developer/manifest-app-<name> main` (never under `.claude/worktrees/`: `link:../manifest` must resolve),
    `pnpm install --offline --frozen-lockfile` there; **keep the session's directory in the main checkout and edit by
    absolute path inside the worktree** (never the worktree tools: one asks a permission only Rich can answer); git, tests
    and prettier there by `cd`; land each task with `git merge --ff-only <branch>` from the main checkout after `git
    status` there; at the close `git worktree remove` and `git branch -d`. **A background session ends after ~60 minutes
    idle**: commit what is finished before a long hold. **No worktree is open now.**
  - **The prep sessions** (Rich started three on 2026-10-01 to work ahead; their commits are on `main`):
    `manifest-app-d9` (the contract digest's addendum `2d94516`, F5b, F6b's design: done); `manifest-app-47`
    (`scripts/walk/`, `8a63767`, `1b82119`; **`scripts/close-out.sh`, `2a53a6d`, dry-run only until Rich reviews it**;
    `scripts/check-keeping.ts` and `.sh`); `manifest-app-3a` (the faculty-ready adoption note `3529411`; `docs/minors.md`;
    the email edit `a7f5542`).
  - **Every landing:** re-read `openapi.json`, `pnpm typecheck`, `pnpm test`, and record it the same day (§8). Every
    session starts with `pgrep -fl vitest`. **Restart `pnpm mock`** after a landing that moves the mock's fixtures.
- **Minors, three sittings** ([`minors.md`](./minors.md)'s dated entries; the third, `app-minors-3`, above): **m1–m4, m14, m19, m63** at Rich's word
  (`manifest-app-minors`, 2026-10-02); **thirty more overnight** at his *"Its pick, no decisions"* (`manifest-app-minors-2`,
  2026-10-03, mock mode, `a947482`..`c1412af`: web, server and scripts; m77 found already fixed): test-first, the
  read-only walk 38/38 (m72) and the walk self-test 53/53 under `FORCE_COLOR` (m74), a fresh read-only review
  (no Critical; its two Important and a Minor fixed test-first), 2689 tests twice, the seven acceptance
  scripts twice, each from a fresh dev database.
- **F4a, executed** ([`plans/2026-09-29-f4a-only-faculty-build.md`](./plans/2026-09-29-f4a-only-faculty-build.md), its
  sitting 1 entry is the record): the platform decides (`Me.mayBuild`, its 5a); our server refuses a new start
  (`403 BUILDING_NOT_OPEN`, a `getMe` with no decision building as today); someone who may not build and keeps no app sees
  *"Manifest isn't available to you at the moment."* wherever they arrive; someone who keeps apps has them, without
  *Start something new*. **Rich's click** (2026-10-01, ~06:50Z, in `manifest-92`'s 7100 window): *"all works as expected"*.
- **F5, executed** ([`plans/2026-09-29-f5-going-live.md`](./plans/2026-09-29-f5-going-live.md)): moments 10–15, Rich's own
  app live on 7100 (*Class check-ins*, 2026-10-01 03:45Z). The platform's truncations have since removed it from 7100.
- **Open for Rich:**
  - **pi in the platform's rooms, 2026-12-30** ([`research/2026-12-30-pi-in-rooms-trial.md`](./research/2026-12-30-pi-in-rooms-trial.md)): only pi
    as the default is still open (the roadmap). Merged at `2b6aa0e`. **Decided by him the same day, and done:** work goes on by itself after
    an outage of the platform; after Stop and Carry on a piece of work has what is left of its cap; the words for `agent:room` on
    *Agents*. **Decided, for when pi becomes the default:** apps that may use the on-campus model alone stay with `ours`. All four
    are in [`minors.md`](./minors.md), just above its *Not minors*.
  - **Decided by Rich, 2026-10-03, 14:42–15:16 PDT** (through `manifest-94`; built by `manifest-app-f6`, [`minors.md`](./minors.md)'s
    fifth-round entry): **m69/m76 *"A different email"*** (approved as drafted at ~14:51, a first build's own words at 14:52),
    **m109** and **m119** his words, **m123 *"Re-ask once"***, **m104 (a): FE-54** (~14:48; open until it lands), **FE-53
    widened by `tokenMintedBy`** (15:09), **m107, m112, m114, m117 *"Yes, its call"*** (15:16: ours, under *"approve, change on
    sight"*: m117's *"We couldn't copy it. Select it and copy it yourself."* and m114's *"We can't tell right now whether you
    can answer this."* are new words of ours, for his click). m111 waits for 7100.
  - **`manifest-app-5a`'s, told to `manifest-94`** (none takes a decision of his; [`minors.md`](./minors.md)'s fourth-round
    entry): *"An agent '<name>'"* where the members do not name its maker, and *"an agent is asking something"* (band, email
    subject) for an agent our page did not let in, whose maker then reads *"an agent"* on the band while *Agents* says *"Your
    agent"* (`Token.mintedBy` on the event, with FE-53, would mend it); **Q10's fold**: the same administrator and reason within
    the hour of their last event is one line, so a second act is said only as the first; **m5 at source** (every card ending
    on its sentence loses the space beneath it), not walked.
  - **Decided by Rich, 2026-10-03, ~13:45 PDT** (`manifest-94`'s question tool; recorded in `api-findings.md`, `minors.md`
    and here): **m120 *"Yes, any member"*** (the sign-off row and its ask for any member after launch; fixed in the fourth
    minors round); **THE WORDS BACKLOG *"Approve, change on sight"*: every word marked *ours* and listed for him to date is
    APPROVED** (F6b sittings 3–6, the faculty-ready adoption's parts 1–3), his to change at his click; **not covered**, and
    **decided by him at 14:42 PDT** (above, built): m104,
    m107–m119 (m109, m119 among them), m123, m69/m76; **F5b sitting 1 *"After sitting 7, pre-authorised"*** (row 1); **FE-44 (a)** (the
    platform builds §24's load rehearsal as its own plan, after FE-46/47/5, before FE-32; no earlier warning); **FE-45 (a)**
    (`archived` → `removed`, the owner's; an administrator's to list, restore or delete; after the vulnerability database).
  - **Decided by Rich, 2026-10-03, ~12:45 PDT** (manifest's `docs/superpowers/2026-09-30-decisions.md`, item 4; relayed by
    `manifest-94`; recorded in the adoption note, `minors.md` and `api-findings.md`): **question 9 confirmed** (a plain cookie
    beside `__Host-` ignored), **question 11 confirmed** (our reference alone, never the platform's UUID), **question 10 YES**
    (an owner told in *what happened* that a platform administrator acted on their app, and the reason they gave: the sentence
    is new words, his), **m129's words** (*"<Name>'s agent '<name>'"* for another's agent; *"Your agent '<name>'"* for the
    reader's own), **m130: FE-53** (the question's `expiresAt` on `pending_action.created`, placed with FE-5 after
    faculty-ready; m130 and m131 close when it lands), **m17, m83, m110, m66 accepted as made**.
  - **The 1.6.0 adoption's** (`research/2026-10-01-faculty-ready-adoption.md`, *Part one*): its Decision 2: our copy of the
    platform's reset rules is said only when the platform states no time.
  - **F6b sitting 6's** (its entry): m120 decided (above), **m123** (the change planner wrote *"environment variables
    provided by the platform"* into a plan, on 7100), m121–m122; the review's I1 and I2 fixed with no new words (I2 says
    *"It has stopped waiting."*, already his); m76 with m69 decided and built (above); **`Manifest-local-dev/f6b-measure-1`** gone from
    7100 at the platform's sitting 2, its repository his to remove with `keep-walk-1002` and `f6-watch`.
  - **F6b sitting 5's** (its entry): its words marked *ours*, **approved** (the backlog, above); its rulings (the revoke
    confirmed in place; *How an agent uses it* as two addresses, not a link; unknowns in mono; nothing ticked, 30 days);
    **m107–m119**: m109 and m119 in his words, m107, m112, m114, m117 ours at his word (all above, built); m111 waits for 7100.
  - **FE-49 and FE-50 placed by Rich in the faculty-ready plan, and landed** (`Token.mintedBy`, `0d5a743`; FE-50's words,
    `e355d10`); FE-46, FE-47 and FE-5 after it.
  - **The faculty-ready adoption, part three's** (the note's *Part three*): its decisions, ours (the maker's name from
    `listMembers` read with the page; `pending_action.expired` says nothing of its own; a token made elsewhere keeps the
    band's day until FE-53). m129 and m130 decided (above).
  - **F6b sitting 4's** (its entry): its words marked *ours*, **approved** (the backlog, above); its rulings (the versions'
    days with a time; *a helper is offered no ask* overruled by m120's *"Yes, any member"*); **m98–m106**, m104 (*[Leave it
    out]* over-says the kind) decided: FE-54 (above).
  - **F6b sitting 1's** (its entry): **Decision 16** (ours: *Agents* asks only about an active agent's question; its [Revoke]
    answering *no* went when FE-52 landed, the adoption's part three); **FE-51** and **FE-52** (landed, the faculty-ready
    plan's sittings 2 and 4); **m97**; *"It has stopped waiting."* for `PENDING_ACTION_RESOLVED`, which means someone else answered.
  - **F6b sittings 2 and 3's** (their entries): **m76** decided with m69 and built (above); someone added since our last
    read of the members meets 404 on their own new change for a moment (m82); sitting 3's words marked ours **approved**
    (the backlog, above); the plan's *Words proposed* and Decisions still stand for his word at
    each sitting; **FE-49 and FE-50** (in the platform's §8 *Open* too).
  - **FE-44** decided (a), above: a large course's or a public app cannot launch until the platform's load rehearsal plan
    lands.
  - **FE-43**'s read half (nothing reads a dry run back; the platform's half, `REHEARSAL_RUNNING`, landed).
  - **FE-46, FE-47 and FE-5 (a)** (written 2026-10-01 in `manifest-app-d9`'s session): **CONFIRMED by Rich in
    `manifest-6d`'s session** (19:56 PDT, manifest `ddc76d7`). **Each needs a spec action** (the platform's planning session)
    before any platform task builds it; F5b's part two waits for FE-46, F6b's moment 17 for FE-47. **The three spec actions
    are drafted, not applied** (manifest `6c77c15`, `docs/superpowers/plans/2026-10-01-fe46-fe47-fe5-spec-actions.md`):
    Rich decides.
  - **`scripts/close-out.sh`** (`manifest-app-47`, `2a53a6d`): review it before anyone runs it for real (only `--dry-run`
    so far).
  - **F6 sitting 5's words marked "ours"** (`words.ts`, `keeping`): who did it (*"Alice added Dan New"*, *"Alice made Dan
    a helper"*, *"Alice took Bob off it"*, *"Alice switched it off"*, *"…back on"*, *"…renamed it from …"*), *"What needs
    you"*, the history's *"Nothing has happened yet."* and *"Try again"*.
  - *F6 sitting 6's words marked "ours" and the hand-over held back while the app is not running: **approved by Rich**
    (2026-10-01, ~22:35 PDT, `3ae288c`).* Its deferred minor stays deferred (*Your apps*' card keeps *"Switched off"* as its
    students' fact after a restore, until started).
  - **F6's, after its execution** (the plan's entries *Sitting 7*, parts one and two): **FE-48** (written, not carried: a
    watch's `4401` carries no reason, and the change behind it never arrives; the residual is a former member's
    hand-crafted reads of an app's history, and our `DELETE`, until another member visits); a note: `GET /api/needs` and
    `/api/since` each record a visit, so a same-site page could move *last here* and hide *Since* lines (Decision 7's,
    kept); **m64–m71, m75** (`minors.md`; **m69 seen live** on 7100, **m75 found** at his click: its fix needs his word).
  - **F5b sitting 2's** (its plan's entries): the new words (each in `words.ts`, marked F5b: the steps' lines, *Trying out*'s
    *"Registering it is the second of three steps on Going live: …"*, the sign-off's); **M1** (sent back) and **M2** (signs
    nobody in) read from the platform's code until sitting 1 measures them; the walk-through's *"the Manifest team is
    emailed"* on an ask, which nothing does until FE-46 (until then *"A Manifest administrator looks at this next."* rests on
    the administrators' queue alone); his *Trying out* sentence reading stale once registered, and for an app that signs
    nobody in; **[Open it]** hidden on trying-out with a change on file (the design's *"once active"*); the day words in the
    reader's zone beside counts in Vancouver days.
  - **The platform's F8** (a provider's `422` as `200` `null`): its faculty-ready plan fixes it. **Ours reads a plain
    `422` and `200 null`, but not a refusal that arrives mid-stream**: `model/stream.ts` reads any `error` chunk as
    `MODEL_UNREACHABLE`, so the page would say *"We can't reach the model"* (`manifest-app-3a`; `docs/minors.md`'s m62). A
    small fix of its own; the platform's Task 1 [M3] decides which form arrives.
  - **F5 sitting 6's decisions** (that plan's two sitting 6 entries): the capable model's view 120,000; the
    blocking-not-built row's words; the intake's audience ceilings; *"A dry run is already running…"*.
  - **Removing the real repositories** `Manifest-local-dev/keep-walk-1002` (F6's walk and click), `f6-watch` (F6 sitting
    1's) and **`f6b-measure-1`** (F6b sitting 1's, live on 7100), when he wishes: the only three in the organisation.
  - **Deferred minors: [`minors.md`](./minors.md)** (`manifest-app-3a`, `1f14057`): every plan's, each checked against
    the code (61 still true; F3's and m15 were only in git-ignored ledgers, so this is their one committed record), for
    Rich to choose from. *The 375 focus ring was no defect*: F4a's walk matched `<body>` (`16a79b1`).
- **Done so far:** **F1** (2026-09-27), **F2** and **F3** (2026-09-28), **F4** (2026-09-29), **F5** (2026-09-30/10-01),
  **F4a** (2026-10-01), **F6** (2026-10-02), **F6b** (2026-10-03): Rich clicked each on the real platform. The walk-through is the design ([`walkthrough.md`](./walkthrough.md)).
- **The platform** (the sessions in `/Users/rich/Developer/manifest`; §8):
  - **Who is who** *(names change at every handover: `ListAgents` first)*: `manifest-60` its planning session (Rich's
    decisions, anything cross-repo); `manifest-8e` ran its sitting 7 (closed; its session ended 17:10Z); `manifest-8d` ran its sitting 8 (Task 11; **closed at `c5116e0`**, 2026-10-01); `manifest-6d` ran its sitting 9 (Task 12; **closed at `4a6f6c6`**, 2026-10-01, `a1d4baa` and its fix wave `a230c1a` adopted); `manifest-3d` ran its sitting 10 (Tasks 13 and 14; **closed at `8ff925f`**, 2026-10-01, ~22:00 PDT): the mock's `0969d45` (real packages and a draft in the records' fixtures, the ACS `/auth/ubcshib/callback`, the launch-path operations refusing as the platform would with no option set, FE-40's opt-in switches `MANIFEST_MOCK_RECORDS`, `_STEP_UP`, `_APPROVAL`, `_REHEARSAL`, `_QUEUE`), the console's `e55b0bf`, the text pass `b571471` (1.5.0, text only: no section, decision or phase cited), `9e43588` and the fix wave `6d76459` (the mock plays the gate while a launch is scripted; `_STEP_UP` asks a session only): **each adopted with no change of ours** (F6 sitting 6); its sitting 12 (Task 15, the acceptance) **CLOSED at `d5c76d5`** in `manifest-5a` (2026-10-02, ~19:55 PDT: the launch-path plan EXECUTED; it held 7100 for F6's walk and click before, and sent F6b's sittings 2 and 3 its holds); **`manifest-96`** (2026-10-02, ~21:00 PDT, started by Rich with no task: gave F6b sitting 1 its 7100 window, read back operator's grant, checked FE-51 and FE-52 in its code; then **opened and closed the faculty-ready plan's sitting 1 at `2e63cb4`**, docs only, Rich placing FE-49, FE-50 and F7 in it and FE-46/47/5 after it); its faculty-ready sitting 2 then went to **`manifest-71`** (2026-10-03: Spec actions 1–4 applied at Rich's word, `9914bab`, `3fc92a2`; it held its Vitest for F6b sitting 6's window, ran sitting 2 from our *"7100 released"* and **closed it at `1b404f2`**); its
sitting 3 (Task 5, the `__Host-` cookies) was **`plat-s3`** (`7b85326`, `d4291dd`; **closed at `f6b9ee8`**); its sitting 4 (Tasks 6, 8, 13) is **`plat-s4`** (running, 2026-10-03: `5effd5e`, `2dd6fdd`, Task 13 in its working tree; its hold flag in `manifest-3d`'s scratchpad, `platform-window`); **`manifest-3d`** is the night's coordinator Rich set up (2026-10-03, ~01:10 PDT, his decisions at manifest `29f4922`): holds, frees, the 1.6.0 notice and the platform's close-outs come through it, and it spawns our overnight sittings; a new session of ours tells the running platform sitting its own name; `manifest-s5-b3` Rich's S5 spike,
    **finished** (2026-10-01, its findings at manifest `0bb544c`): nothing of it runs, and it no longer needs telling of
    our test runs.
  - **Its launch-path plan**: sittings 1–5, 4a, 5b and **5a CLOSED** (`003adf7`: `Me.mayBuild`, `403 BUILDING_NOT_OPEN`,
    `409 MEMBER_MAY_NOT_BUILD`, `MANIFEST_ADMIN_PUIDS`; the mock's `MANIFEST_MOCK_MAY_BUILD=0`; the laptop's `student` may
    not build, `instructor` and `colleague` may, `operator` only as an administrator). **Mailpit landed** (`8155bcf`).
    **Sitting 6 CLOSED** (`manifest-92`, Task 9, `d54e1e1`; fix wave `db2ddbf`): two operations, `submitIamRegistration`
    and `submitPrivacyAssessment`; five codes; `since`, `stagingRegistration`, `submittedAt`/`submittedBy` (adopted in our
    test data, `f8dcfbc`; nothing else of ours moved). **Sitting 7 CLOSED** (`manifest-8e`, Task 10: `draftIamRegistration`, `IamRegistration.package`, `6cbb489` and `dec71d8`);
    **sitting 8 CLOSED** at `c5116e0` (`manifest-8d`, Task 11: `draftPrivacyAssessment`, `81892d4` and `4aaf0ef`); **sitting
    9 CLOSED** at `4a6f6c6` (`manifest-6d`, Task 12: `requestApproval`, `listQueue`, `changeRequestedFrom`, the fleet's
    names; `a1d4baa`, fix wave `a230c1a`), Rich having chosen (a) on `change_requested`. Each adopted with no change of
    ours. **FE-46, FE-47 and FE-5 are CONFIRMED by Rich** (`ddc76d7`), each awaiting a spec action from its planning
    session; sitting 10's mock keeps the records as they are until then. **Sitting 10 CLOSED** at `8ff925f`
    (`manifest-3d`: the console and the mock, the guides, the published-text pass). **Sitting 12 CLOSED** (`d5c76d5`: the launch path EXECUTED), then its
    **faculty-ready plan**: sitting 2 **closed at `1b404f2`** (contract 1.6.0: **adopted, part one**); sitting 3 (Task 5,
    the `__Host-` cookies, `7b85326`, `d4291dd`) **closed at `f6b9ee8`** (**adopted, part two**); sitting 4 running (Task 6's
    F8 `5effd5e`, Task 8's init `2dd6fdd`, Task 13's `mintedBy` in its working tree: row 1). `api-findings.md` has each shape.
  - **The contract is 1.6.0, 72 operations, 142 codes** (the faculty-ready sitting 2, `71df40d`, `95843e2`, `e355d10`; closed at
    `1b404f2`): `x-request-id` on every answer and `error.requestId` on every refusal (FE-30), `error.limit` and `error.session`
    (FE-29), the fixture unlisted (FE-31), `TOKEN_ACTION_PENDING`'s words (FE-50, FE-51). **Adopted** (part one, above).
    **Its sitting 3's `7b85326`** (still 1.6.0): `__Host-` cookie names on https and `sessionCookieFor(baseUrl)`, which the
    contract's client uses, **for an origin Manifest serves, never 7100's own port** (`d4291dd`): **adopted** (part two).
    **Its sitting 4's Task 13** (still 1.6.0, `0d5a743`): `Token.mintedBy` required, `pending_action.expired`: adopted (part
    three). **Its sitting 6's Task 10** (still 1.6.0, `beb4827`..`efcaaeb`; **143 codes**): `EventFrame.actor` (`{ name,
    asAdministrator, reason, token } | null`, required on every event; `token` is `{ id, name } | null`), the request header `Manifest-Admin-Reason` on 24 operations,
    `400 ADMIN_REASON_REQUIRED` (a non-member administrator without a reason), and the build, deploy and validate sentences
    naming who acted: **our typecheck and tests clean against it with no change; not adopted** (nothing of ours reads `actor`,
    and our server acts for members alone).
    **At run time our server takes `@manifest/contract` from manifest's git-ignored `dist/`** (its `exports`' default), which
    the platform's sessions rebuild; only our tests alias it to `src/` (Decision 5). `dist/` held `sessionCookieFor` from
    04:07.
  - **Mailpit, for F6** (`manifest-60`): SMTP `127.0.0.1:7111` (no authentication, no TLS); the inbox
    `http://127.0.0.1:7112`, its API under `/api/v1/` (`GET /api/v1/messages`, `GET /api/v1/search?query=…`, `DELETE
    /api/v1/messages` with `{"IDs":[…]}`). **Host `127.0.0.1` or `localhost` only** (any other is `403`). In memory, at most
    500, gone at a restart; nothing leaves the laptop. The inbox is shared (`make verify` sends a probe): filter by your
    own subject or recipient. manifest's RUNBOOK *Mailpit* has the rest.
  - **7100 runs on real GitHub** (`Manifest-local-dev`): anything created there is a real private repository nothing
    deletes; a real-platform walk is Rich's word, every time, **in a window the running platform sitting gives** (F4a's
    pattern: no Vitest, no Docker tier, no `make verify`, no restart; it keeps writing code). Never restart the control
    plane yourself. Every platform sitting's first test run truncates its database.
  - **The laptop's on-premise model is `qwen3.8:27b`**; the capable model `default-chat-large`, read from
    `session.models`. **The platform's `make doctor` asks our `GET /api/__doctor`**: keep it.
- **The machine** *(2026-10-14, ~14:30, the second run)*: **7105 mock mode from the main checkout** (W8 restored it at 14:24, node 57537;
  `tsx watch` restarting node on each merge), our mock on 7102 (node 39756, default stage); kept in
  `packages/server/.data`: `app-w5-w8-edge.sqlite` (the demo's edge-mode data and W8's proofs on 7100), `app-w8-acceptance.sqlite` (W8's), `app-f7-s1-acceptance.sqlite` (F7 s1's), `app-f7-s2-walk.sqlite` (F7 s2's walk), `app-w7-one-short-acceptance.sqlite` (W7's), `app-w4-190-acceptance.sqlite` (W4's), `app-w6-minors10-acceptance.sqlite` and `-2` (W6's), `app-w2-i1a-acceptance.sqlite` (W2's), `app-w3-minors9-acceptance.sqlite` (W3's), `app-edge-a8-click.sqlite` (Rich's click),
  `app-a8-7100-walk.sqlite`, `app-before-a8-7100.sqlite`, `app-a8-acceptance.sqlite`, `app-a1-acceptance.sqlite`, and **Rich's
  `app-edge-ask-my-notes.sqlite`** (and `-wal`, `-shm`: his `ask-my-notes` conversations, 2026-10-05). 7100: real GitHub,
  held by the platform's A1 sittings one at a time; its tables emptied by sitting 1 (`reading-updates` let go at Rich's word; `operator`'s
  admin grant gone with the users table — a 7100 walk needs it again). *What follows is the machine as of 2026-10-03:*
- **The machine** *(2026-10-03, ~15:30 PDT)*:
  - **Our server on 7105 is in MOCK mode** (`nohup pnpm dev:mock` from the main checkout, one watcher, started 05:07, its log
    in the 1.6.0 adoption's scratchpad, `…/scratchpad/adopt-160/dev-mock.log`; `tsx watch` has restarted it on every server
    commit since, `manifest-app-5a`'s last), on **the dev database** (**version 8** since Q10's commit migrated it) that the
    1.6.0 adoption's third acceptance run began fresh, **with every acceptance run since on top** (the `__Host-` adoption's two,
    part three's, the third and fourth minors rounds': stopping our server for a fresh one was refused by the classifier
    twice, and not tried since), against **our mock on 7102** (`pnpm mock`, its default stage, **restarted at ~13:28 on the
    platform's sitting 5 commits** `56c614a` and `9b216d3` by `manifest-app-5a`, its log in that session's scratchpad,
    `…/scratchpad/mock.log`; nothing of the mock has changed since; restart it whenever the platform's mock changes). The databases before are kept
    in `.data/`: `app-adopt160-acceptance-1.sqlite` and `-2` (the adoption's first two acceptance runs),
    **`app-adopt160-before-acceptance.sqlite`** (the minors sitting's second acceptance run),
    `app-minors2-acceptance-1.sqlite` (the minors sitting's first acceptance
    run), **`app-minors2-before-acceptance.sqlite`** (F6b sitting 6's last acceptance, then the minors sitting's walks,
    which wrote nothing), **`app-edge-f6b-s6.sqlite`** (edge mode, F6b sitting 6's walk and Rich's click: our watch of
    `f6b-measure-1`), `app-f6b-s6-acceptance.sqlite` (sitting 6's first acceptance), `app-f6b-s6-before-acceptance.sqlite`
    (sitting 5's last acceptance, then sitting 6's `check-together` runs), **`app-f6b-s5-acceptance.sqlite`** (sitting 5's first acceptance), `app-f6b-s5-before-acceptance.sqlite` (sitting 4's
    last acceptance, then sitting 5's walks, which wrote nothing), **`app-f6b-s4-walks-2.sqlite`**
    (sitting 4's walks, two runs edited to stand for moment 17), `app-f6b-s4-acceptance.sqlite`, `app-before-f6b-s1.sqlite`
    (sitting 3's last acceptance), **`app-edge-f6b-s1.sqlite`** (edge mode, F6b sitting 1: our watch of `f6b-measure-1`),
    `app-f6b-s3-walks.sqlite` and
    `app-f6b-s3-walks-2.sqlite` (sitting 3's walks, a second person seeded), `app-f6b-s2-first-acceptance.sqlite` and
    `app-before-f6b-s2.sqlite` (sitting 2's), **`app-edge-f6-walk.sqlite`**
    (edge mode, 07:51–12:05: F6's walk and click, our watch of `keep-walk-1002`; version 5 until opened),
    `app-before-f5b-acceptance.sqlite` (the walks'), `app-before-demo.sqlite` (the night's mock mode), and the older
    `app-before-f6s*.sqlite`, `app-before-f4a.sqlite`. **Its key file**,
    `packages/server/.keys/keeping.key`, seals the watch tokens our page hands over. **Its keeper sends email** in both
    modes, to Mailpit, from *Manifest &lt;manifest@app.manifest.internal&gt;*, and **looks at live addresses only in edge
    mode**. Switch to edge mode before anyone clicks the real platform, and say so.
  - **7100 is the platform's**, **real GitHub**: truncated by its faculty-ready sittings (the four people, operator's grant,
    `f6b-measure-1` gone), restored by its sitting 3 at 05:00 on `d4291dd`, which holds `7b85326`: **our edge mode's `whoIs`
    asks through the edge since part two**, proved there at 05:24 (`instructor` signed in and out; nothing made).
    `manifest-3d` coordinates its holds and frees tonight. **LiteLLM on 7106; Mailpit on
    7111/7112** (in memory; F6b sitting 6's emails were deleted by its scripts, the walk's and the click's left there).
  - Our dev script trusts the system's CAs; to switch modes, stop our server's whole tree (§7), then `pnpm dev` or
    `pnpm dev:mock`.
- **How to run it** is §6, below.
- **The workspace:**
  - `packages/ui` is the design system, **ours since Rich's *"fix it at source"***. Its stylesheets are in `src/`,
    and `reference/bundle.js` holds the components' markup by the parity test. Our extensions have tests of their own:
    SideNav's two; FormField's `count`, `FieldCount` and `secret`; LiveSteps' `line` and `detail`; `Disclosure`;
    SegmentedControl's arrow keys, tab order, `controls` and `label`; **ClockItem's `state`** (and its card's top row
    wraps, a styles test); **Choice's `labelledBy`** (m116: a group named by a visible label).
  - `packages/web` is the app. Only `src/platform` calls the platform, and `words.ts` holds every sentence.
    `mode.ts` says which platform our server answers from (Vite's `define`), and `App` draws the mock-mode banner from it.
    **Every reader of an address's instance takes its environment through `your-apps/model.ts`'s `asServed`** (sitting 6):
    before a launch, the live address a dry run left `gone` is nothing there (the platform's 5b).
    **An app's pages:** `/apps/:slug` is the Overview (`screens/overview/`: its rows, moment 10's band, and **moment 15's
    hand-over in `students.tsx`**, read once launched), `/apps/:slug/preview?tab=…` the Preview (`screens/preview/`,
    moment 7: its facts pure, in `facts.ts`), `/apps/:slug/going-live` *Going live* (`screens/going-live/`: `checklist.ts`'s
    `rowsOf` and `CLOCK_IDS`, **F5b's `steps.ts`** (`stepsOf`, `stepOf`, `bandOf`, `phraseOf`, `vancouverDays`, `dayWords`:
    the three steps in UBC's order, pure; `clocks.ts` is gone) and **`step-card.tsx`'s `Steps`** (an `<ol>`: the current
    step a `ClockItem` card at `h2`, each other a line inside its `<li>`), **`dry-run.tsx`: `dryRunRow` and *[Run the dry run]*** (Task 7's press, sitting 6: the step-up card and `?then=dry-run`, *[Fix it]* with what it saw, our deadline's reads, this attempt's incident) and
    **`sign-off.tsx`'s `signOffRow`, `talkWords`, *[Talk it through]* and F5b's *[Ask a Manifest administrator to sign this
    off]*** (`requestApproval`, the note in place), all pure but the components; `row.tsx` draws a
    row, lit when it changed; **`live.tsx`, moment 14's *[Let your students in]***, held by the page while a press is under
    way), `/apps/:slug/conversations` and `/change` moment 8 (`screens/change/`). The router's `canonical` rewrites F4's
    `/apps/:slug?tab=…` in `useRoute`'s read, and `remember` keeps an address without a navigation. `screens/building/` is
    moment 6, `screens/trying-out/` moment 9 (`put.tsx`; its stations and the question's version pure, in `stations.ts`; **what it and
    moment 14 draw alike in `parts.tsx`**: `Stations`, `Secrets`, `StepUpCard`, `WhatWentWrong`, M1's `cutByOurDeadline`,
    M2's `incidentOf`),
    and `ours/pretend-people.ts` the pretend people (FE-3). **F6 (sitting 5):** `screens/keeping/` (`watch.ts`, the
    Keeping watch token minted; `role.ts`, owner or helper; `lines.ts`, every happening and need in words; `needs.tsx`,
    the band; `since.tsx`; `how.tsx`) and `screens/history/` (`/apps/:slug/history`). **F6 (sitting 6):** `screens/keeping/start-again.tsx` (*Start it again*,
    *Start it for your students*, *What happened?*), `screens/overview/switching.tsx` (*Switching it off*, *Switch it back
    on*, *Delete it*), `screens/change/notice.tsx` (`PressNotice`: `PROJECT_ARCHIVED` said one way on every press's notice);
    the Overview's `?then=` (`start-again`, `students`, `switch-off`, `delete`, and F6b's `new-version`). **F6b (sittings
    2 and 3):** `screens/people/` (*People*, `/apps/:slug/people`, `?then=people`: `model.ts`'s `whoOf` and
    `refusalWords`), `screens/change/together.tsx` (`Theirs`, `StartedBy`): a conversation that is not the reader's is
    read-only on every screen (`theirs` threaded through Building, Plan, Waiting, SetAside, Work, RoundNeeds, Thread), its
    role read by the conversation page itself (`useRole`). **F6b (sitting 5):** `screens/agents/` (*Agents*,
    `/apps/:slug/agents`, `?then=agents`: `model.ts`'s `rowsOf`, `askingOf`, `CAPABILITY_WORDS`, `MINTABLE`, all pure;
    `agents.tsx` the page and the key shown once; `question.tsx` their agent's question, `ACTION_WORDS`), the band's
    `agent-asks` line (`keeping/lines.ts`), *Agents* the rail's sixth. **F6b (sitting 4):** `screens/building/kind.ts` (the kind of change in words, from `RoundView.sensitive`,
    which our server makes `null` for a round begun before launch) and `detail.ts` (a new detail in words; [Leave it
    out]'s words), the detail card in `needs.tsx`; `screens/overview/new-version.tsx` (*Waiting to reach your students*:
    its own checklist read; F5's `LetStudentsIn` with `afterLaunch`; F5b's `SignOff` for the sign-off unmet). **Only
    `src/auth.ts` names an `/auth/` path** (sign in, sign out, step-up).
    **Who may build (F4a)** is the platform's `Me.mayBuild`, read and never re-derived: `screens/keeps.ts`'s `useKeeps`
    (someone who may not build is asked `listProjects` once; its answer keyed to the person), `screens/not-open.tsx`
    (the screen, and `/new`'s two sentences), and `not-open.ts`, the signal a `BUILDING_NOT_OPEN` met part-way raises
    (from the platform's fetch or our `call()`), on which `session.ts` reads `getMe` again; Describing and Name it say
    nothing of it.
    **Mock-ups (2026-12-31):** `screens/mockups/`, between the yes to a first plan and its build: `mockups.tsx` the three,
    `closer.tsx` one of them, `change.tsx` what they want changed, `model.ts` what is said of how far we are (pure), and
    **`frame.tsx`, the only place where a mock-up is shown**.
  - `packages/server` is 7105. `/api/me` replays the session to `GET /v1/me` and nothing else (FE-2), **under the name our
    origin reads and at `Config.sessionOrigin`**: `__Host-manifest_session` through the edge in edge mode, the plain name to
    the mock in mock mode (`identity.ts`; the `__Host-` adoption); `Person` carries the
    platform's `mayBuild` (a `getMe` without it builds), never stored, and `POST /api/conversations` refuses a new start
    `403 BUILDING_NOT_OPEN` (F4a). **`Person.email`** (F6) is kept in `persons`: an address is not a credential.
    - `store/` is its only database reader: one SQLite file in `.data/`, git-ignored, holding no credential **but F6's
      sealed watch tokens** (D2; `watch_tokens.sealed`, never in the clear). **Version 18**: `drawings`, `mockups` and
      `mockup_pages`, and the conversation's state `choosing`. **A program refuses a store of a later version than its
      own, and does not start; but those from before version 18 (27f0997 and older) do not know to**: they open it,
      serve a state they have no page for, and cannot delete an app that has mock-ups. So **to go back from version 18
      to 17**, stop our server first. Then either put back the copy made before, in place of all there is (`app.sqlite`,
      and its `-wal` and `-shm`: take away one that the copy has not; what was made since is lost); or keep the data and,
      after a copy of those files, put this in a file and run `sqlite3 -bail packages/server/.data/app.sqlite < that-file`, as tried on 2027-01-01
      (`-bail` stops at a mistake only when it reads a file):

      ```sql
      pragma foreign_keys = on;
      begin;
      update conversations set state = 'plan-ready' where state = 'choosing';
      delete from mockup_pages;
      delete from mockups;
      delete from drawings;
      pragma user_version = 17;
      commit;
      pragma foreign_key_check; -- prints nothing
      ```

      Then check out the older program and start it. Whoever was at the mock-ups reads their plan again, and every mock-up
      is gone. A room that a drawing had is forgotten with its row: the platform stops it after 45 minutes without use, and
      until then that person's build may stand in line. Going forward again needs nothing. **Version 8** (the adoption
      note's question 10):
      `history.actor`, who acted on each event as the platform sent it. **Version 7** (F6b sitting 5, the review's I2):
      `watched`, the id and expiry of every watch token we were handed (never one we did not read the project with), so
      *Agents* calls an older one ours until it expires. **Version 6** (F6b D5): `minted`
      (`store/minted.ts`), the ids of the tokens our page mints, never a secret. **Version 5** (F6): `apps`, `members`,
      `watch_tokens`, `history`, `emails` (`store/keeping.ts`), and `persons`' visits (`visit`, Decision 7).
    - **`keeping/` is the keeper** (F6, D4): `seal.ts` (AES-256-GCM; the key from `MANIFEST_APP_KEEPING_KEY` or
      `packages/server/.keys/keeping.key`, never in `.data/`) and `keeper.ts` (one stream per kept token through F3's
      `platformStream`; every event once to `history`; `keeping.gap`, `keeping.stopped`; each new happening emailed once;
      *your work is waiting*, at a round's end with no page watching (`Hub.watched`) and once an hour for a day's wait).
      **`happenings.ts`** reads an entry into a `Happening` and chooses the lines (pure); **`emails.ts`** says who is
      emailed what (pure), **`words.ts`** every sentence of an email, **`mail.ts`** delivers each once (nodemailer).
      **The live-address watch** (sitting 4): **`outage.ts`** (pure: `answerOf`, `observe`, `outageFrom`: down after two
      misses, answering again after three answers, the outage ending at the first; a fall within 30 minutes of a recovery
      told to nobody; `410` off) and **`probe.ts`** (one `GET`, no redirect, 10 s, routed by `x-manifest-instance`); the
      keeper looks once a minute (`probing` is false in mock mode) and answers `outage(projectId)`. **It only reads**, with
      `platform/watching.ts` (`getProject?expand=environments`, `listMembers`). **`api/keeping.ts`** takes the token a
      page hands over, and answers the page (sitting 4): `GET /api/needs` and `/api/since` (the person's kept apps; each
      load a visit), `GET /api/apps/:projectId/history` (a member's alone), `DELETE /api/apps/:projectId` (an owner's,
      after the page's `deleteProject`). **F6b:** the keeper keeps the members whole and says once who was taken off
      (`Keeper.onRemoved`, which `buildServer` answers by ending their work); `Hub.watched` asks whose page holds a
      stream. **F6b sitting 5:** an agent's question (`pending_action.created`) is emailed once to each owner
      (`emails.ts`'s `questionEmails`), and `happenings.ts`'s `questionsOf` reads the ones still waiting from history (the
      band's `agent-asks` need, `api/keeping.ts`), never a line. Started in `buildServer` after the line; `main.ts` reads the key before it
      listens.
    - `api/` is our own API. Every change is guarded by `Origin`, and every request by the person. **Who someone is to a
      conversation is `api/sharing.ts`** (F6b D3: `standingOf`, pure, over the kept members; `reachable` with `mayRead`,
      `mayAct` or `mayStop` in front of every route that names a conversation): every member reads, only its own person
      acts, Stop is also an owner's (`api/work-end.ts`'s `endWork`, shared with a removal); someone taken off the app is a
      stranger to their own. **`api/minted.ts`**: the token ids our page mints (`…/minted`, `…/agents`). Its contract with
      the page is `api/progress.ts`. One piece of work per conversation at a time runs through `api/work.ts`, its
      claims kept in the hub (`events.ts`), which the line reads. The folds: `intake-state.ts`, `round-state.ts`,
      `piece-state.ts` and `line-state.ts`. `api/build.ts` is the building routes, `api/apps.ts` an app's
      conversations, the secrets we asked for, the fix under way for an incident (**a fix names its address: `environment:
      'production'` for the live address**), the change under way for a refusal
      (`/refusals/:approvalId/conversation`), **a dry run's fix** (`{ fix: { dryRun } }`, held to its four fields, never the
      platform's `reason`; found again at `/rehearsals/:rehearsalId/conversation`), **an outage's fix** (`{ fix: { outage:
      { from, to } } }`, F6 sitting 4: no incident, the lead looks in the code; no lookup route yet, Task 10's), and the
      hand-over's two rows (`/plan?before=`),
      and `api/plan.ts` a plan. **F6b (sitting 4):** `api/sensitive.ts` (`unionOf`: the seven sensitive fields in the
      platform's order); `platform/details.ts` (`getSpec`'s asked attributes and production's `registeredAttributes`,
      with the conversation's token); the round keeps each run's fields and whether it began after launch
      (`Projects.launched`), and stops at once on `SPEC_ATTRIBUTE_NOT_REGISTERED` (`needs: detail`).
    - `model/` asks a model for structured output only, and says which model answered. **Every call streams** (F5
      sitting 2): `model/stream.ts` reads the events, and `client.ts` holds three deadlines per use (`ROUND_DEADLINES`,
      `ASKING_DEADLINES`: a first word, words or reasoning arriving, a ceiling); an answer is counted (`received`), never
      kept. `agents/` are the agents, each a schema and a prompt: the three intake agents, the plan, the change planner,
      the lead, the CWL specialist and the explaining agent.
    - **`runtime/`** asks an agent for one structured answer (`agent.ts`) and keeps the trace (`trace.ts`). It knows no platform. What an app's mock-ups
      came to is one row there, of kind `mockups`, under its conversation's id, in numbers and our own words
      (`draw/came-to.ts`): none for mock mode's, and an app that is deleted takes its own with it.
    - **`build/` is the round of work, whichever builder writes the app** (the split, 2026-12-23): `round/` its order, Stop,
      Carry on and restarts (`round/index.ts` is the way in; it renews a session the platform withdrew, once a leg);
      `steps/` one file a step; `session.ts` the model session and its cost; `cap.ts` the one cap of a piece of work, over all of
      its sessions; `failures.ts` the tries; `checks/` what every commit and every word is held to; `desk.ts` what a builder is
      lent; `line.ts` the line. What we wait for by ourselves is in `round/ending.ts` (our models, or the platform: tried again for a
      day) and `round/room-waits.ts` (a room).
    - **`builders/` is who writes the app.** `builder.ts` is the interface, and its comments are the contract: read it before
      writing one. `ours/` is the lead: its loop, moves, view, prompt and the sign-in specialist. **A builder can be
      swapped**: another is a folder beside `ours/` and a name in `builders/index.ts`, and nothing else imports it.
    - **An app's own AI** (Rich, 2026-12-23): up to `high` a new app starts on `ubc-luna`, and gets `ubc-terra` only when its
      instructor asks for something better; at `very-high`, or a level that cannot be read, `default-chat-onprem` alone.
      `default-embed` stays at `medium`, and an existing app keeps its model until somebody asks. A commit
      whose `manifest.yaml` names a model and no level we can read is sent back (`build/checks/files.ts`): the platform would
      take it for `medium`. The names are in
      `model/app-models.ts`, with the kit's own copy in `kit/proxy-models.mjs`. Our server, never a builder, tells the
      instructor once an app that a larger one is there (`build/round/own-ai.ts`). The platform must list both at `high`
      (its `MANIFEST_GATEWAY_MODELS`), and nothing tells us if it does not (**FE-65**).
    - **`builders/pi/` is pi, a coding agent, and it builds everybody's apps** (Rich, 2026-12-30: *"Make Pi the default."*), in the
      platform's closed rooms. `builders/ours/` is our older builder. `builders/choice.ts` says who gets which, and our log says at
      each start which builder everybody has:

      | Setting | Not set | What it may be |
      |---|---|---|
      | `MANIFEST_APP_BUILDER` | `pi` (`pnpm dev`); `ours` in mock mode, where there is no pi | **`ours` gives everybody the older builder**; `pi` |
      | `MANIFEST_APP_BUILDER_PEOPLE` | nobody | `<email>=ours,<email>=pi`: one person's own |
      | `MANIFEST_APP_PI_PLACE` | `rooms`, the platform's | `docker`: containers of our own, never tested as a safe place, so for named people alone. With no builder named everybody else then has `ours`; with `MANIFEST_APP_BUILDER=pi` our server does not start |
      | `MANIFEST_APP_PI_DETAIL` | pi's plans have no long half | `1`: they have |

      - **What the platform must have for it:** a wall (`MANIFEST_ROOM_WALL`) and pi's image (`MANIFEST_ROOM_IMAGES`) in its `.env`: its
        RUNBOOK, *Agents' rooms*. `bash scripts/pi-image.sh` makes the image and prints its line. With no wall, everybody whose
        app is to be built reads *"We can't start work on your app just now…"*, and our log says, once for each reason, which refusal it was and that
        `MANIFEST_APP_BUILDER=ours` is the way round it.
      - **On this laptop "everybody" means the test accounts.** Its wall is `container`, which is not for real instructors. They
        need `MANIFEST_ROOM_WALL=gvisor`, which this laptop cannot give, and nothing in our server checks which wall there is. pi was
        tried under gVisor once, for one small app, in the spike of 2026-12-23 and 24; never in the platform's rooms with this code.
      - The builder is written on the run when it begins (store version 17), so a setting changed later never changes it
        part-way. A change to an app that `ours` made is a new piece of work, and so is pi's.
      - **pi builds with UBC's own models too** (Rich, 2026-12-30: *"Pi shouldn't be limited to cloud models"*). A builder names the
        models it can ask, the best first (`Builder.asks`), and a round takes the first that its session offers: for pi
        `default-chat-large`, then `ubc-qwen-27b` as UBC hosts it, then the platform's own (`AT_UBC`, `model/client.ts`). An app that
        loses the large model in the middle goes on in the same room and conversation, after the card that asks them. Only a
        session with none of these goes to `ours` (`build/round/hand-over.ts`), with its cap of 2 USD.
      - **The platform offers the large model to every app that is being built, whatever its data level**, unless it is started with
        `MANIFEST_AGENT_BUILDER_MODELS=on-premise`. So that setting is what keeps the building of a sensitive app at UBC.
      - **Whatever these settings are, the platform must be at contract 1.11.0 or later:** every conversation's token asks
        for `agent:room`, and an older platform refuses each of them, so nobody could begin or carry on an app.
      - **Before you change `docker` to `rooms`, or leave the setting out where it was `docker`, clear Docker's containers while still on `docker`:** nothing of ours looks at
        them afterwards, and what pi had not saved there is lost to it. Let the work under way end, or Stop it; stop our
        server; list what is left with `docker ps -a --filter label=manifest-app.builder=pi`, look at its label
        `manifest-app.store` for whose each is, and remove our own store's alone, with their volumes (`docker rm -f -v`).
      - A conversation whose token is from before there were rooms gets another from its person's page, once by itself, and
        nobody is told. After that only their Carry on brings another, one for each press. With another token pi gets
        another model session, for what is left of the old one's cap.
      - `kit/` is what is in its image: **after any change there run `bash scripts/pi-image.sh`**. In rooms, the
        platform takes only the image whose digest its `.env` names, so put the script's new line there and start the platform again.
        Named but not there, the person reads *"We can't start work on your app just now…"*; not named, *"Something went wrong on our
        side…"*; our log names the refusal and the setting either way. On `docker`, our server takes only an image made from its own
        kit: without one, a person on pi sees the wait for our models, and our log says what to run. `place.ts` and the files only it
        imports are all that know of Docker.
      - Its tests with real containers: `pnpm --filter @manifest-app/server test:docker`. `pnpm test` uses no Docker.
        Both need the image, and the platform's npm mirror on 7108.
      - Its containers are named `mfa-pi-<run>-{agent,proxy,mongo}`, and `-rules` for a moment as they start. They and their
        volumes have two labels: `manifest-app.builder=pi`, and `manifest-app.store`, whose they are. **Touch none without the first, and none of another store's.** A server that is
        gone for good leaves its own behind: list them by its store's label, and remove those.
      - It asks for 10 USD a piece of work, which is the most the platform gives one session by itself. Where 7100 is
        started with a lower `MANIFEST_AGENT_SESSION_CAP_USD` it gets that, and stops there. Docker needs 12 GB or more.
    - **`draw/` is the drawing of three live mock-ups of a first app**, before it is built (2026-12-31;
      [`plans/2026-12-31-three-designs-design.md`](./plans/2026-12-31-three-designs-design.md)). Whose: a first app of somebody
      whose builder is pi in the platform's rooms. Whoever has `ours`, or pi on `docker`, goes from the plan to the build as before. Its rules:
      - **Drawing is a piece of work of its own** (`drawings.ts`, `course.ts`): it goes on beside the plan, never claims the
        conversation, and has its own room, sessions and money, 8 USD an app. **Its room is gone before the build asks for
        one**, since a person has one at a time.
      - **A page that comes out of a room is a stranger's.** Our server writes it anew from what is on its lists
        (`clean.ts`, `allowed.ts`, `clean-css.ts`), and the browser shows it in `<iframe sandbox="">`. It is never logged, never
        opened as a page of ours, and nothing in it can be pressed. What is not on a list is added there, never let past.
      - **Stuck is told from slow by a sign, not a clock** (Rich): a design whose files change is left alone.
      - **Yes to the plan saves nothing in the app** when there are mock-ups. Choosing one saves the plan and starts the build, whose pi
        is given that one in `/job/design` (`builders/pi/design.ts`). What the plan says the app does is right, where they differ.
      - **The prompts and the programs in the room** are `draw/kit/`: `SYSTEM.md`, `ideas.md`, `draw.md`, `redraw.md`, and
        the `.mjs` files. They go into `/job` as a room is opened, so **pi's image is not made again for a change there**.
      - **Mock mode is the exception:** there every first app has mock-ups, whoever builds it, and they are always the same three, of a
        booking app (`ready-made.ts`, `ready-made/`), one every 4 seconds, with no room and no money. In any other mode
        that drawer refuses to start.
    - **No source file in `build/`, `builders/` or `draw/` is over 400 lines, no test over 800, and none is in an import cycle**:
      `build/size.test.ts` holds it. Split by what a file is for; do not raise the number.
    - `platform/` is every call our server makes, **always with the conversation's token or a model key**, never
      the person's session, and **never a deploy anywhere but the sandbox**. `platform/sign-in.ts` follows a draft's
      `/login` to the IdP.
  - **The gates:**
    - `pnpm test` (**3939 tests, 128 files**, at `701e247`), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`; **`launch-actions.test.ts`** scans our
      server's text for every `/v1/` and `/auth/` path, and refuses a launch action; **and (F6) holds `keeping/` to the
      watch token's reads, and refuses `archive`, `restore` and a project's `DELETE` anywhere**;
    - `scripts/check-slice.sh` (F1's, 8), `scripts/check-describing.sh` (F2's, 18), `scripts/check-building.sh`
      (F3's, 12), **`scripts/check-seeing.sh` (F4's, 8)**, **`scripts/check-going-live.sh` (F5's, 8)**, **`scripts/check-keeping.sh`
      (F6's: half one 8, half two 12, with `CONTROL=actor|restart|clear-token|mock-probe`)**, **`scripts/check-together.sh`
      (F6b's: half one 10, half two 13, with `CONTROL=secret`)**: each in mock mode, `pnpm mock` and `pnpm dev:mock`
      running. Run `check-seeing.sh` first, then `check-going-live.sh`, while the mock's app is free; `check-together.sh`
      after `check-building.sh`; **`check-keeping.sh` last** (its `DELETE` forgets the mock's app, every conversation on it
      included).
    - **The mock-ups' walk: `node scripts/walk/mockups.ts <base>`**, in mock mode alone, at 1440 and 390, with `axe` on our own
      parts. It forgets the app that it finds, so give its server a database of its own.
    - **The walk on 7100 for F6: `scripts/walk/keeping-7100.ts`** (proved on 7100, 2026-10-02: `check`, `people`, `make`,
      `launch`, `quiet`, `members`, `fall --stop`, `again` (the fall's second half alone), `switch`, `draft`, `mail`, `stop
      --stop`; Rich's word, every time; the helper is `operator`).
    - **The walk on 7100 for F6b: `scripts/walk/together-7100.ts`** (proved on 7100, 2026-10-03: `check`, `people`, `app
      <slug>` (a launched app; `make`/`launch` are `keeping-7100.ts`'s), `quiet`, `helper`, `theirs`, `change` (the real
      lead, operator's sign-off), `agent`, `off`, `tidy` (before a click), `mail`; each step takes up what a run before left;
      the helper is `colleague`).

---

## 1. What Manifest is, and what this repository is

Manifest is UBC's internal developer platform. A faculty member describes an application in plain language, an AI
agent builds it, and Manifest deploys it, signed in with CWL and running on UBC infrastructure, **without the
faculty member ever seeing a container, a YAML file or a log line.**

The platform lives in `/Users/rich/Developer/manifest` (the control plane, the edge, the IdP, a mock, and a plain
reference console). **This repository is the product faculty actually use**: the "manifesting" front-end that the
platform's spec (§5) makes a SEPARATE PROJECT. It owns chat, the agents and ideation. The platform owns everything
that runs.

- **Served at** `https://app.manifest.internal` on the laptop, through the platform's edge. The edge sends `/v1/*`
  and `/auth/*` to the control plane and **everything else to port 7105**, which is ours.
- **Two credentials, two places.**
  - The person's **browser** holds their session: it creates projects, mints tokens, answers questions, steps up,
    goes live.
  - **Our server** holds delegated tokens the browser minted: one per conversation, and one *Keeping watch* per
    app. It runs the agents with them.
  - Our server learns who it serves by replaying the session cookie it receives to `GET /v1/me`, **and for
    nothing else** (FE-2, decided by Rich).
- **The API** is consumed only through the platform's generated client, `@manifest/contract`, by a `link:` to
  `../manifest/packages/contract`. It reads manifest's working tree, which another agent is changing.

## 2. The rules — each has a reason

- **Never change anything in `/Users/rich/Developer/manifest`.** Another agent executes plans there and commits to
  `main` all day.
  - Read it freely.
  - **Never run there:** `pnpm test`, Vitest, `pnpm test:docker`, `make reset`, any `make demo*`,
    `pnpm contract:write`. They truncate the shared database or restart the shared edge.
  - Running `manifest-mock` (7102) is harmless. **Ask Rich before starting the real control plane.**
- **Ports:** the platform owns 7100–7199. **7105 is ours**, 7102 is the mock, 7104 the reference console.
  **Never touch Laravel Valet** (it owns `.test`, port 53 and ports 80/443).
- **Passwords are Rich's to type.** An agent stages everything and asks once. Against the mock, sign-in is
  faked.
- **Ask before `sudo`.** It cannot prompt from a tool call.
- **Never edit the platform's spec.** Propose changes to Rich, who carries them to the platform session.
- **An API gap is a finding, never a workaround.** Add it to `api-findings.md` as the next `FE-n`: the screen, the
  moment, what we would call, what is missing, why it matters.
- **Commits:**
  - Commit on `main`, per task. Stage by name, **never `git add -A` / `.` / `commit -a`**.
  - Nothing is pushed.
  - End each message with the attribution lines the session gives you.
- **The machine:** macOS, bash 3.2, a BSD userland; the tool shell is zsh. Node 24 via nvm, pnpm 11 via corepack.
  Write multi-line scripts to a file and run them with `bash`.

## 3. The product's rules — from the design system and the walk-through

- **C3: a faculty member is never shown infrastructure.** No containers, YAML, exit codes, digests, ports, or
  platform state names (`provisioning`, `healthy`…). `design/system/10-language.md` in manifest has the table.
  A version is *"the version from 18 September, 9:00am"*. Hostnames are allowed, in mono.
- **Five states only** (`20-states.md`): working · waiting on someone · needs you · steady · not yet.
  - *Motion means a machine is moving; stillness plus a number means a person has it.*
  - No spinners.
- **Every refusal says what is still true. Name the owner of every wait. *We*, everywhere** (Rich).
- **Accessibility is a legal requirement:** real `<button>`/`<a>`/`<label>`, visible focus, never colour alone.
- **The prototype's words are a starting point, not a script** (Rich). The walk-through's words are the design.

## 4. The document map

| Read | For |
|---|---|
| [`walkthrough.md`](./walkthrough.md) | **The design**: 20 moments, each with its screen, words, the operation behind every value, failures and waits, and Rich's decisions |
| [`agents.md`](./agents.md) | The agents: who calls whom, what each is given, who pays |
| [`api-findings.md`](./api-findings.md) | What the platform lacks (`FE-n`), and when the platform session is doing what |
| [`plans/roadmap.md`](./plans/roadmap.md) | The plans, in order, and what each waits on |
| [`2026-09-27-reading-note.md`](./2026-09-27-reading-note.md) | What the first session read, and what surprised it |
| [`research/`](./research) | A digest of the contract (every operation, event, code), and an inventory of the prototype and components |
| [`plans/2026-10-01-f6-keeping-watch.md`](./plans/2026-10-01-f6-keeping-watch.md) | F6, *Keeping watch*, **executed 2026-10-02**: its sittings, Rich's decisions (in its design, [`…-design.md`](./plans/2026-10-01-f6-keeping-watch-design.md)) and ours |
| [`plans/2026-10-01-f5b-the-clocks.md`](./plans/2026-10-01-f5b-the-clocks.md) | F5b, approved by Rich, native: part one on today's contract (**sittings 1, 2, 3 and 4 done** — 3 by the coordinated run's A5, `b836ba2`, 4 by its A6, `bc3df1e`; the measurements on 7100 corrected Tasks 2–8, marked **(S1)**), part two when FE-46 lands. Its design, [`…-design.md`](./plans/2026-10-01-f5b-the-clocks-design.md) |
| [`plans/2026-10-01-f6b-working-together-design.md`](./plans/2026-10-01-f6b-working-together-design.md) | F6b's design (moments 17, 18, *Agents*), approved by Rich |
| [`plans/2026-10-02-f6b-working-together.md`](./plans/2026-10-02-f6b-working-together.md) | **F6b, executed 2026-10-03** (Rich's click on 7100): seven sittings, fifteen tasks; sittings 1–6 done (the measurements; our server; the page's People and working together; a change after launch; *Agents*; the acceptance); **sitting 7 waits for FE-47 and FE-5 (a)** |
| [`plans/2026-12-31-three-designs.md`](./plans/2026-12-31-three-designs.md) | Three live mock-ups before the build: its plan, with every approved word. Why it is as it is: [its design](./plans/2026-12-31-three-designs-design.md) |
| [`plans/2027-01-01-the-tester-design.md`](./plans/2027-01-01-the-tester-design.md) | **The next job:** the tester's design, approved. Section 8 is the order of work |
| [`minors.md`](./minors.md) | Every deferred minor, checked against the code, for Rich to choose from |
| [`research/2026-10-01-faculty-ready-adoption.md`](./research/2026-10-01-faculty-ready-adoption.md) | What the platform's faculty-ready plan (1.6.0, `__Host-` cookies) moves of ours, and the order to adopt it |
| [`plans/2026-09-29-f5-going-live.md`](./plans/2026-09-29-f5-going-live.md) | F5, executed: its sittings, Rich's decisions and ours, and what waits on the platform (F5b) |
| [`plans/2026-09-29-f4a-only-faculty-build.md`](./plans/2026-09-29-f4a-only-faculty-build.md) | F4a, approved: built when the platform's `Me.mayBuild` lands |
| [`plans/2026-09-28-f4-seeing-and-changing-it.md`](./plans/2026-09-28-f4-seeing-and-changing-it.md) | F4, executed: its sitting 7 is the record of Rich's click |
| [`plans/2026-09-28-f3-building-it.md`](./plans/2026-09-28-f3-building-it.md) | F3, executed: its sitting 7 is the record of the real platform |

*`research/contract-digest.md` is of 1.4.0 at `186fa34` (57 operations); its addendum,
[`research/contract-digest-addendum.md`](./research/contract-digest-addendum.md), covers everything to 1.5.0 at `a230c1a`
(72): read both. manifest's guides (`launching.md` above all) predate its sittings 6–9.*

**In manifest, read-only:**
- `docs/superpowers/design/system/`: the design system, the language, the states, the components;
- `docs/api/`: the API's own guides, also served at `GET /v1/docs`;
- `packages/contract/openapi.json`: the source of truth;
- `packages/console/src/api.ts`: how every call is made.
- **For F3:**
  - `docs/api/agents.md`, `authoring.md` and `events.md`: how an agent is expected to loop, commit, build and follow
    the stream;
  - `blueprints/node-ts-mongo/agents/AGENTS.md`: the blueprint's knowledge pack, the stack the lead builds on (fixed:
    no dependency may be added, FE-32);
  - `blueprints/node-ts-mongo/skeleton/` and `starters/proof-app/`: what an app starts from;
  - `docs/superpowers/ORIENTATION.md` §7e: the platform session's own next job, and its notes about us.
- **For F4:**
  - `docs/api/frontend.md` (*Seeing a running app*, *Two credentials*), `launching.md` and `journey.md`: environments,
    `deploy`, releases, incidents, and what a token may and may not do;
  - spec §9's *Staging: a registration with UBC's staging IdP*, and §21: the laptop's staging is the Manifest IdP's;
  - `design/system/components/SegmentedControl/` and `Timeline/`: the READMEs' rules, which the reference's markup
    does not all carry.

## 5. How to work here

- **Superpowers skills:** `brainstorming` before design, `writing-plans` for a plan, TDD when building,
  `verification-before-completion` before claiming anything.
  - **Subagent-driven execution keeps a ledger** in `.superpowers/sdd/<plan>/progress.md` (git-ignored): each task's
    rulings and results. F2's is kept there. Its record for Rich is always the plan's *What executing this plan
    found*.
  - **A design is settled in the plan, not in a separate spec.** The walk-through is the product's design. Rich's
    decisions for a plan are its *Decided by Rich*.
- **Decide, then document.** Settle routine questions, and record the option chosen, the options rejected and
  what changing course costs. Ask Rich only what is genuinely his.
- **A green result is not evidence a control is in force.** Break the thing, watch the named test go red,
  restore it.
- **Assert the shape of the answer, never that an answer arrived.** A test that expects a refusal names its
  `code`.
- **The contract moves under us.** When Rich relays that a platform sitting has landed, re-read `openapi.json` and
  re-run `pnpm typecheck`.
- **Close out at the end of every sitting:**
  1. the plan's sittings table;
  2. its *What executing this plan found*, dated;
  3. this file's *Where things stand*, replaced and not appended;
  4. the roadmap.

  The next sitting is a different agent who believes these documents.

## 6. Running it

**Against the mock** (no platform needed), in two terminals, then open `http://127.0.0.1:7105/`:

```bash
pnpm mock        # manifest-mock on 7102, from source (never manifest's own `dev`, which builds in manifest)
pnpm dev:mock    # our server on 7105: the app, /api/*, and /v1 + /auth proxied to the mock; our older builder builds,
                 # and a first app's mock-ups are always the same three
```

- The mock fakes CWL, so *Continue with CWL* signs you straight in as Instructor One.
- It trusts only the one session it issues (FE-26, since the platform's sitting 10), so it is one person: two people in
  mock mode are in-process (`scripts/check-together.ts`). It answers `listInstances` from the document's example (FE-27).

**Against the platform, through the edge** (the control plane on 7100, started per manifest's RUNBOOK, *Running the
control plane*; ask Rich first, and check with the platform session):

```bash
pnpm dev         # our server on 7105, edge mode; open https://app.manifest.internal. pi builds, in the platform's rooms;
                 # MANIFEST_APP_BUILDER=ours pnpm dev: our older builder, for everybody
```

**The checks:**

```bash
pnpm test && pnpm lint && pnpm typecheck && pnpm format:check   # the four gates (run test twice at a sitting's end)
bash scripts/check-slice.sh                                     # the headless acceptance, mock mode (starts nothing)
MODE=edge bash scripts/check-slice.sh                           # the same, through the edge
bash scripts/check-describing.sh                                # F2's acceptance: our API as the browser drives it (pnpm mock and pnpm dev:mock first)
bash scripts/check-building.sh                                  # F3's acceptance: a round to built, and Stop, read from the trace (the same)
bash scripts/check-seeing.sh                                    # F4's acceptance: the line, the change's plan, Stop freeing the app (the same; run it first)
```

**Installing:**
- `pnpm install --offline --frozen-lockfile` works from the store, **unless the lockfile has changed since it was
  last verified**. pnpm 11 then wants registry metadata to re-check it.
- Once, `pnpm install --frozen-lockfile --prefer-offline` fetches metadata only.

## 7. Traps: each one cost a sitting something

- **`--maxWorkers=N` alone is refused by our workspace** (*"options.minThreads and options.maxThreads must not conflict"*: nothing runs, in milliseconds): pass `--minWorkers=1` with it. **And a whole suite at default workers on a loaded machine drove the 1-min load past 200** (MIN12, 16:02: seven timeouts in five untouched files, all green alone at both trees): run a whole suite as `taskpolicy -c utility pnpm test --maxWorkers=4 --minWorkers=1`, in a quiet slot of its own.
- **Squashing checkpoints on a worktree's own branch**: `git branch -f` is refused while the worktree has it checked out; build the commits with `git commit-tree <tree> -p <parent>`, check `git diff <proven> <new>` is empty, then `git reset --keep <new>` inside the worktree (1100).
- **An edit tool's `\u` escape can arrive as the character itself** (W5B: `naming.ts`'s `/[\u0300-\u036f]/` became the two combining characters, invisible in review; the review's M4). Write an escape-bearing line by a script with the backslash doubled, and read it back with `od -c`.
- **A walk's loop keyed on a conversation's state misses a second round of the same state** (W5B: our understanding's round 2 is *questions* again, with new questions; the walk waited 30 minutes unanswered). Key a loop on what the page would act on: the round and the questions' words.
- **Prettier rewrites what you write** (`pnpm format`). Re-read a file before an exact-text edit.
- **The tool shell is zsh.**
  - A glob that matches nothing aborts the whole command: `rm -f x*` stops everything after it.
  - A `rm` of a variable path (`rm $DIR/*`) is refused by a safety check. Name files literally.
  - Quote heredocs (`<<'EOF'`), or backticks run.
- **Vitest 2.1.9 cannot `import 'node:sqlite'`.** `store/db.ts` loads it with `createRequire`, and a test that
  needs the file directly does the same (`store/testing.ts`).
- **Platform tests run in `node`, never jsdom:** the contract sends no session header when it sees a `document`.
  Screen tests opt in per file with `// @vitest-environment jsdom`.
- **StrictMode in a test** is Testing Library's `reactStrictMode: true`. A `<StrictMode>` wrapper around
  `renderHook` ran effects once (measured).
- **The mock answers the document's examples, whatever is asked** (FE-27): another project, another name, and
  fixed times long past. It accepts any session (FE-26), and holds one taken slug, `mock-app`. **Assert what was
  sent, against a recording fake,** never what the mock answered.
- **Through the edge, a restart of our server closes `EventSource` for good**: its retry meets the edge's
  `502`. The page reopens it (`ours/conversation.ts`), and mock mode can never show this.
- **A test that passes the first time proves nothing yet.** Break what it guards, watch it go red, restore it:
  each sitting's entry lists these as its *negative controls*.
- **Walk the screens in a real browser**, as every sitting since F1's has: headless Chrome over the DevTools
  protocol, from a script in the session's scratchpad, with Node 24's global `WebSocket` and no new dependency.
  It found two defects in F2's sitting 4 and one in sitting 5 that no unit test could. `pnpm dev:mock` must be
  running; `tsx watch` restarts our server on each edit, so wait for it after a formatting pass.
  - **A walk that throws leaves its headless Chrome running**, holding the DevTools port and its profile, and the
    next walk talks to the old one and hangs. Stop Chrome in `process.on('exit')`. Sitting 5 found two left
    behind on port 9334.
  - **A walk signed in at the real IdP needs a fresh profile each run**: the IdP remembers who signed in.
  - **A walk must wait for a round's page to change** before it reads the next round: a fast press reads the old
    one.
- **Our own server is left running by every session, and its idle copies pile up.** `tsx watch` keeps watching
  after its child fails to take 7105, and it ignores SIGTERM with no child. Sitting 6 found twelve, one of them in
  mock mode, ready to take 7105 at the next edit. Before switching modes:
  - list `pgrep -f 'tsx/dist/cli.mjs watch'`;
  - stop each with its `pnpm` parents (`kill -9`, the pids named one by one: zsh passes `$LIST` as one word).
- **The mock cannot show agents racing:** its model answers at once, and it lists one blueprint. The real platform
  lists a test fixture first (FE-31), and its model takes seconds. Two of sitting 6's four real-platform defects
  were races.
- **A negative control that writes state leaves it behind.** Sitting 6's "token kept in a message" wrote the mock's
  token into the dev database, and the no-credential check stayed red until the row was deleted.
- **The platform session's name changes with each of its sittings** (`manifest-de` for 9a, `manifest-b1` for 9b). A
  name in these documents is a record, not an address. Find the live one with `ListAgents` every time (§8).
- **The platform truncates its database while it tests.** Projects made on the real platform, the test user's
  included, vanish between its sittings. A real-platform walk starts from nothing, and must sign in afresh.
- **Node's time-zone data (`2025b`) predates British Columbia's end to clock changes** (Rich, 2026-09-28). It still
  has Vancouver falling back on 1 November 2026, so a Vancouver time after that shows an hour off, until the data
  (Node's, the browsers', the platform's) catches up. Nothing in our code can fix it. FE-29's `resetsAt` would leave
  only the platform's clock to get right.
- **Never `maxLength` on a field people paste into:** it cuts a paste off without a word. Say the limit, keep their
  text, and hold the send (F2's deferred Minor, `FieldCount`).
- **A problem's reference is only as good as its report.** If a reference shown on screen is missing from
  `problems` (`packages/server/.data/app.sqlite`), the report was refused. That is how sitting 4's second defect
  was found.
- **A `200` from `default-chat-large` is not proof OpenAI answered** (F3 sitting 1). LiteLLM's fallback answers any
  failed primary call, a request OpenAI refused as malformed included, from the 4B model, and cuts its prompt to
  16k tokens without a word. Read `x-litellm-attempted-fallbacks` on every answer. A zod union at a schema's root is
  such a request: wrap it in an object.
- **A script's `DELETE` with `content-type: application/json` and no body is `400`**, which looks like "not
  allowed". Send no content-type without a body. It hid F3's revocation test for one run.
- **Scripts through the edge need the platform's CA:** `NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt`,
  set before Node starts. Sign in as `instructor` by manifest's three hops (`infra/lib/idp-login.sh`, read-only), or its
  Node port: `fetch` with `redirect: 'manual'` and a cookie jar per host.
- **An event's `subject` is opaque**, and on the real platform some name the slug (`project:<slug>`). Match builds and
  instances by `machineDetail`'s ids.
- **A fake that names things the way the real one does can hide a control.** Sitting 5's restart test passed with the
  old session never ended, because the new server's fake also called its first session `session-1`. Give each fake
  process its own ids. The same sitting's test message, *"Twelve weeks"*, was also in the plan it ran on.
- **Stop is checked in several places after a platform call, by design.** A control that removes one check stays
  green; remove them all to see the test go red.
- **A negative control can hang instead of failing.** A mutation that makes React render in a loop inside `act`
  (an effect's dependencies removed) never yields to Vitest's timeout. A harness that restores the file only when
  Vitest returns then leaves it broken: stop the Vitest processes, and check the file (sitting 6). **Its worker can
  outlive the session**: F4 sitting 6 found one (`node (vitest 3)`, parent launchd) at 100% of a core for 11 hours,
  loading the machine the platform's test tiers time against. Run `pgrep -fl vitest` at a sitting's start and close.
  **And so can a red-first run against the code before a fix** (M280: a test of a poll that must never loop, run against the code
  that looped — `setInterval(fn, 0)` under fake timers — never returned, and Vitest's own timeout cannot fire in a synchronous loop).
  Run such a red one test at a time, in its own process group (`set -m`), killed whole after a bound: that kill is its red. Never
  `pkill -f vitest`: it reaches every session's.
- **`git status --short` lists a new directory as one line**, so piping it into `prettier --write` misses the files
  inside. Name the directory.
- **Vitest reads `$0` in an `it.each` title as a variable**, so a title holding money prints garbled.
- **Node's en-GB short month is *"Sept"***. Moment 6's folded time is built from en-US's parts.
- **The platform's Vitest truncates the shared database** (`packages/control-plane/vitest.global-setup.ts`), and a root
  `vitest.workspace.ts` can pull it in. To check one of its pure functions, import it into a `tsx` script with the
  context its test builds (sitting 7's `fe37-check.mts`), never its Vitest.
- **The platform's truncations leave repositories behind** in `manifest/.manifest/repos`. `checkSlug` then says a slug
  is free, and `createProject` answers `409 SOURCE_CONFLICT`: its seed meets the old `main`. A walk picks a name with no
  leftover repository.
- **A cookie-less fetch of the IdP meets *"Missing cookie"* (`200`)** after the app's `/login`. That is the IdP taking
  the request. Its refusal is a `5xx` on its first answer (`platform/sign-in.ts`).
- **OpenAI's strict mode holds a schema's `maxLength` as it writes**, so a ceiling that binds cuts text mid-word. Ask for
  less in the prompt, and keep the ceiling out of reach.
- **The lead sees only its last move's report.** Anything it must remember across moves (the specialist's proposal, its
  own questions) needs a section of its own in the view, or it asks again. Sitting 7 found three such loops. **W8 found a fourth**
  (*Office hour slots*, 7329-495E): after a commit it read the file again and recommitted it 18 times, never done; the view now keeps
  the round's commits (`RunDetail.committed`), the file as written, and what failed since (`unfixed`), and the rules say when a change
  is done.
- **After our server restarts, the page mints a new token, and the round cannot end the old session** (`FORBIDDEN`:
  another token's). The orphan runs out its 240 minutes, spending nothing.
- **A walk's own bugs cost runs.** Pick a name by its title, never the first radio of each group. Make Bearer calls from
  Node, not the page (the page adds its cookie). Watch several files with a `Monitor` filter that drops `tail -F`'s
  headers.
- **The tool shell's `ls` prints a long listing, and zsh passes an unquoted `$VAR` as one word** (`$=VAR` splits it).
- **A React id (`useId`) holds `:`, which a CSS `#id` selector refuses.** A walk that types into a field by
  `querySelector('#' + id)` throws on the plan's questions; look an id up with `getElementById` (F4 sitting 1).
- **`listInstances` is ordered *seen most recently*, not newest made.** A deploy's new instance can be listed second
  while it starts: find it by the id that was not there before, never by position (F4 sitting 1, M3).
- **A test that pins the platform's own words moves when the platform rewords them.** Its sitting 11 renamed the slug
  in published text (`8ef685d`), and one of our tests followed.
- **A scripted model's `calls` counts each `complete`, not each attempt** (`model/scripted.ts`). A refused first answer
  and its retry are one call: see the retry by what came back, never by `calls` (F4 sitting 2).
- **Headless Chrome refuses the clipboard** (*"Document is not focused"*) until the walk sends
  `Emulation.setFocusEmulationEnabled`, and its `readText` answers empty even after a write: trust the page's own
  *"Copied"*. **And a walk at 375 finds what no unit test can**: sitting 3's copy rows ran 13 px past the phone
  (F4 sitting 3).
- **A navigation moves the focus to the page** (App, on every change of address). A control that keeps its state in
  the address, as the Preview's tabs do, uses `router.remember` (no navigation), or the focus leaves the control.
- **In mock mode every conversation is on the mock's one project** (FE-27), so the dev database's older conversations
  (F2's `agreed` ones among them) **hold "the app"**, and a change asked there waits for ever. A walk of the line, or
  `check-seeing.sh`, starts from a fresh dev database (move `packages/server/.data/app.sqlite` aside, with our server
  stopped), or sets those rows aside. **The mock also holds no `docs/plan.md`**, so a change planned in mock mode marks
  all five parts (F4 sitting 4).
- **Work's claims live in the hub** (`hub.claim`, `hub.busy`), not in `work.ts`: a test that builds its own Work shares
  its hub's. A claim is released by its own run alone, and only then is the line told (`ended`): agree's run starts
  round *n+1* inside itself, and its end tells the line nothing (F4 sitting 4).
- **A change's planner runs at once when its token is held** (Task 7): a test that wants a change to stay `planning`
  gives its harness a planner that stays at work (a budget read that never answers). A default planner that fails also
  leaves `planning`, for the wrong reason (F4 sitting 4).
- **An explicit `undefined` takes a parameter's default.** Sitting 5 passed `hint={undefined}` to mean "no hint", and
  the waiting box said F3's *"We read it at the next step"*, untrue there. Only the walk showed it. Pass the words
  you mean (F4 sitting 5).
- **A screen test that reads what arrives later must wait for it**: under the larger suite, a list read right after its
  heading appeared lost to its rows 6 runs in 8, and an effect's `console.warn` read after its words appeared was
  missed 1 in 12. `findBy…`/`waitFor`, never `getBy…` on something async (F4 sitting 5).
- **The web's needs switch has no default**: a new `Needs` kind draws nothing until its card is added, and typecheck
  says nothing (F4 sitting 5 found it with `withdrawn`).
- **A mutation that only changes a type proves nothing**: `case 'x' as never` still matches at run time. Remove the
  code (F4 sitting 5).
- **A button lays its children out apart, with a gap** (`mf-btn` is a flex box): a label with inline markup (a word
  kept whole) must be ONE child span, or the word becomes its own item with a gap before it (F4 sitting 6).
- **A walk's own check can pass without the fix.** Sitting 6's first label check measured each label against its own
  station and stayed green with the defect in place. Run a new walk check once with the fix removed, as any control.
- **The mock's trying-out always serves the draft's version** (M2), so a walk of moment 9 against it sees only
  *"already there"*. Sitting 6's walk rewrote trying-out's answers in the browser (DevTools `Fetch` at the response
  stage) and answered the deploy itself. **A Node call to the mock** uses the mock's own session
  (`manifest_session=mock-session`) and an `Origin` for a change; any other session value is `401`.
- **Zod strips a key its schema does not name.** A negative control that makes a model's extra field matter (a `slug`
  it was told not to write) must change the schema **and** the code that reads it, or it stays green (F4 sitting 2).
- **A model call's deadline is a guess until the real platform answers it.** The lead writes whole files: at Rich's
  click one call wrote 9,564 tokens in 68.9 s, and our 60-s deadline cut it off and said *"We can't reach the model"*,
  though the gateway answered and billed it. **Since F5 sitting 2 every call streams**, with a deadline to the first
  word, between words and on the whole; a stall says so (`MODEL_STALLED`, `MODEL_TOO_LONG`), never *unreachable*. The
  platform session can read LiteLLM's spend log: ask it. **W8: `gpt-6.1-sol` thinks unseen mid-answer** (no reasoning chunk, no
  comment; 42,886 ms measured on 7100): quiet is now the first-word wait (120 s a round, 60 s asking), and **every model row of the
  trace carries `received.longestQuietMs`**: read it before moving a bound.
- **`check-clocks.sh` refuses a request log that does not exist yet** (*"No request log"*): the mock appends to it only on its first
  request, so `touch` the file after starting the mock at `drafted` (W8).
- **A plan that names `x.ts` and `x.tsx` side by side cannot be built as written**: `./x.js` reaches only one of them
  (`moduleResolution: bundler` tries `.ts` first). Name the component for what it draws (F7 s2: `working-too.tsx` beside `at-work.ts`).
- **Code written under a HOLD lands red-first by checkpoint commits**: tests, then code, each its own WIP commit; a FREE window runs
  every checkpoint in one scripted go (`git checkout --detach <sha>` per stage, each Vitest gated on the flag in the same command),
  then squash into the plan's commits — `git commit-tree <tree> -p <parent>` keeps a proven tree exactly (F7 s2).
- **Never edit the server someone is clicking on without telling them first**, and make the change one edit: `tsx
  watch` restarts on each save, and Rich's press landed between two edits of one fix (a constant used before its
  import): `INTERNAL`, a reference, and a restart under him (F4 sitting 7).
- **The lead's own commit can raise an app's classification mid-round** (`internal` to `confidential`, with
  `ai.models: [default-chat-onprem]`), and the platform then ends **every** live session on the project
  (`models_withdrawn`), even when the capable model stays allowed. The round renews once a leg (`5a1aa1f`); the
  platform's next plan trims the key instead.
- **A quoted example in a prompt is copied.** The change planner titled an unrelated change *"Word count"*, its
  prompt's own example (F4 sitting 7). Say what a field is for, and give no example the model can copy whole.
- **`innerText` returns CSS's `text-transform`**: the facts' overline reads *"SERVING RIGHT NOW"*. A walk that matches
  words case-sensitively misses it; `textContent` does not transform.
- **`Environment.instance` is the Instance itself, not its id**: compare `env.instance.releaseId`.
- **A negative control's run stays in the dev database.** A script check that reads the whole trace table goes red
  after a control, for good: scope each check to the conversations its own run made (`check-seeing.sh`'s check 5). A
  control that sends a round's deploy to staging leaves the round at needs-you holding the mock's app: clear it
  through our API (*Stop*, then *Not now* on what waited) before the next run.
- **The tool's safety classifier can refuse a read it takes for a deploy** (it refused a control's log as
  *"Production Deploy"*). Do not route around it by another tool: say so to Rich, and let him decide.
- **Real GitHub on 7100** (from the platform's next plan's Task 1): a driver-1 project answers `409
  SOURCE_PROVIDER_MISMATCH`, and a project made through 7100 is a real private repository on github.com that nothing
  deletes. A walk that makes projects there needs Rich's word, every time.
- **A mock-mode server answers through the edge too.** `packages/web/vite.config.ts` allows the host
  `app.manifest.internal` in either mode, so the edge sends everything but `/v1` and `/auth` to 7105 whatever it is. On
  2026-09-29 Rich signed in on the real platform, typed in *Describe*, and met our mock-mode server: refused, with a
  reference (`0565-503F`) that never reached `problems`, because the report was refused the same way. **Before anyone
  clicks the real platform, put our server in edge mode, and say so.** F5's Task 3 adds a banner in mock mode.
- **LiteLLM is on 7106** (the platform session, 2026-09-29), not 7100. Our server reaches it as `session.baseUrl`; the
  key still comes from an agent session on 7100.
- **A change to `packages/web/vite.config.ts` needs our server restarted.** `tsx watch` excludes `../web/**`, and Vite in
  middleware mode did not reload its config: the first `curl` after F5 sitting 0's edit served the old one. **And in our
  dev server a `define` is not written in place**: Vite sets it as a global in `/@vite/env`, which `/@vite/client` loads
  before the page, so read it with `typeof` (`mode.ts`); a build writes it in place.
- **Real GitHub on 7100 refuses a starter's app** (FE-41, F5 sitting 1): `createProject` with `starter: 'proof-app'`
  answered `409 SOURCE_GIT_FAILED` twice; without a starter, `201`. **The bare skeleton does not start** (it declares no
  `services:`, *"MONGODB_URI is required"*): a measurement that needs a launchable app commits the platform's own
  starter files through `createCommit` (the manifest's `name` set to the slug).
- **The dry run is an administrator's** (FE-42): the owner's `runRehearsal` is `403`. So are the launch records, and the
  approval asks a step-up. A script plays the administrator as `operator` **only after the platform session's admin grant**
  (`scripts/admin-grant.sh grant opr000001`, after `operator` has signed in once), and the grant goes at every truncation.
- **Node can sign in through the edge by the three hops** (F5 sitting 1's `lib.mjs`, manifest's `idp-login.sh` ported):
  **one jar per person, keyed by host**, so the ACS post carries the `manifest_login` cookie hop 1 set; a separate IdP
  jar loses it and the sign-in is refused. A step-up forgets the IdP host's cookies first, so its form is served.
- **Shapes that cost a run** (F5 sitting 1): a build's field is `status`, an instance's `state`; `getProject` carries no
  environments and no spec (`createProject`'s answer does: use `listEnvironments` and the tree's `commitSha`); an
  audience's `burst` is `steady` or `synchronised`.
- **`openAiCompatible`'s `fetch` was the global at the moment the model was made** (F5 sitting 2): a test that stubbed
  `fetch` after making the model sent real requests (sitting 2's first deadline test reached the real LiteLLM on 7106, with
  made-up keys, refused). **Since m37 (`b9ddb64`) it is the global at the moment it asks**; a test still names a closed port
  (`127.0.0.1:9`) or passes its own `fetch`, never a `.test` host (Valet answers those).
- **A negative control must break what the test guards, not something beside it** (F5 sitting 2): a 5-minute first-word
  timer was not *"the old total deadline"* (the first word replaces it), and stayed green. Read why a control stayed green
  before trusting the test or the control.
- **`textContent` runs one element's words into the next** (*"Takes weeksManifest can't…"*), so a guard like
  `/weeks?\b/` over it misses a word that ends an element. Match without the boundary (`/week/i`), or join the texts
  with spaces (F5 sitting 3: two *"never weeks"* guards were weaker than they looked).
- **A walk's width check does not catch a chip running past its card**: `scrollWidth <= innerWidth` holds while a child
  overflows a card inside the page. Check each card's children against the card (F5 sitting 3, a clock's chip at 375).
- **A new read added to a page's `Promise.all` holds that page in every test whose fake never answers it** (the
  `platform()` helpers answer nothing they are not told): answer it in the shared fakes (`mockPlatform`, `two`), as
  sitting 3 did for `getLaunchReadiness`.
- **The mock's checklist and records must agree in a rewritten walk**: since sitting 3's review a clock card reads both,
  so an approved record beside an unmet item draws *"With the Manifest team"*, correctly.
- **jsdom names a button without the leading space of its visually hidden part** (*"Copythe address"*); Chrome names it
  *"Copy the address"*. A unit test matches the name with `\s*`; a walk reads Chrome's accessibility tree
  (`Accessibility.getFullAXTree`) (F5 sitting 4).
- **A walk's spill check measures boxes, and overflowing text does not grow its `<p>`**; and Chrome breaks a long address
  at its hyphens. To prove a sentence wraps, check each sentence's `scrollWidth` against its `clientWidth`, with a word that
  cannot break (F5 sitting 4: the check stayed green twice before it could go red).
- **In a wrapped `<textarea>`, `End` moves to the end of the visual line**, not of the value: a walk that types at the end
  sets `setSelectionRange(length, length)` first (F5 sitting 4).
- **The hand-over's rows are asked `?before=` production's release date** (S4): the mock's release is from 18 September,
  older than every agreement in the dev database, so in mock mode the message has no second part unless a walk rewrites
  the release's `createdAt`.
- **Our mock runs from source and reads the platform's fixtures once, at its start.** When the contract lands (1.5.0's
  `createdAt`), restart `pnpm mock` (7102), or it answers the old fixtures while our typecheck reads the new contract.
- **A second `vi.useFakeTimers` does not replace the first** (`beforeEach`'s): a test that needs `setTimeout` faked too calls
  `vi.useRealTimers()` first, and `shouldAdvanceTime: true` keeps Testing Library's waits running (F5 sitting 5).
- **A `hidden` tab panel has no accessible name to Testing Library**, so `getByRole('tabpanel', { name, hidden: true })`
  finds nothing: read it by its `aria-label` in the DOM. **And the Preview, told a put ended (`onPut`), follows an attempt
  under way with reads of its own every 2 s**: a count of `listInstances` calls is not only yours (F5 sitting 5).
- **An effect keyed on an id does not run again for a reading with the same id**: key it on the reading itself (a new object
  each time) when each reading matters (F5 sitting 5's M4, found by a control that stayed green). **And a tokenizer of
  string literals is thrown out of step by an apostrophe in a comment**: `launch-actions.test.ts` scans the raw text.
- **Stopping our server's process tree can be refused by a session's permission classifier** (F5 sitting 5, overnight:
  *"Interfere With Workloads"*): a fresh-database acceptance run then needs Rich, or a session allowed to. Never route
  around a refusal.

- **`waitFor` polls with `setInterval`**, so in a test that fakes `setInterval` it re-checks only when the page changes: a
  call made after an async read (the dry run's `runRehearsal`, after the press's `listInstances`) changes nothing, and
  `waitFor` times out at 1 s. Settle the queue instead (`act` over a real `setTimeout(0)`: `dry-run-press.test.tsx`'s
  `settle`) (F5 sitting 6).
- **The mock lists no incident anywhere** (FE-27): a script that asks for a fix names an incident of its own, and checks
  where our round reads it (`listIncidents` named `production`), never what the mock finds (`check-going-live.sh`).
- **bash 3.2 reads a multibyte character straight after `$VAR` as part of its name** (`"…$REASON”"` is *"unbound
  variable"*): write `${VAR}` (F5 sitting 6).
- **The platform names the newest instance as an address's when no route serves one** (its `servingInstanceOf`, per
  `manifest-d4`): after a first launch that never answered, `Environment.instance` is that failed attempt, and after a dry
  run (the platform's 5b) the dry run's instance, `gone`. Neither is served: `asServed`, and a failed attempt compared by
  its id (`live.tsx`) (F5 sitting 6).
- **A control that sends a round's deploy elsewhere leaves that round needing you**, and every conversation after it waits
  in line: the acceptance script then spends its 90-s budgets waiting (about ten minutes) before it reads the check the
  control is for. Free the app through our own *Stop* after it (F5 sitting 6's `control.sh`, in its scratchpad).

- **The dry run's second sign-in arrives after its working line** (the platform's 5b): the row works for a moment, then
  shows the card. A walk that waits for "working, or the card" and then for "an end" takes the card for the end: wait for
  the card or an end, then sign in again and press (F5 sitting 6).
- **An app's audience decides its launch**: on the platform today a *large course* or *public* app can never be `ready`
  (its load rehearsal is blocking and not built: FE-44). A walk that needs a launch describes a class (one course section,
  up to ~400) (F5 sitting 6).

- **A test that stops waiting before its round ends leaves the round writing to a store its cleanup closed**: every test
  passes, and Vitest still exits 1 on the unhandled *"database is not open"* / *"statement has been finalized"*. Wait
  for each round's end (`untilStatus(…, 'done')`); F4a found F5 sitting 6's lead's-view test doing it, 5 runs in 5.
- **A `findBy…` inside `act(async () => …)` never sees the page arrive**: `act` holds React's updates until it ends, so the
  body stays empty and the query times out. Find the element first, then click it inside `act` (F4a sitting 1).
- **We read the platform's working tree, not its commits** (`link:`): a platform session's contract edits reach our
  typecheck before it commits them, so *"wait for the commit"* changes nothing we see. Say OK, and adopt it (F4a: sitting
  6's `since` reached five of our test literals mid-review).

- **Walks: import `scripts/walk/index.ts`** (its README; `manifest-app-47`, `8a63767`): headless Chrome over DevTools, Node 24,
  no dependency, with the walk traps above closed once; **`node scripts/walk/self-test.ts` proves its checks (53)**. A
  walk's *"focus reached X"* reads a focusable element's accessible name, **never `document.activeElement.textContent`**:
  past the last control, focus is `<body>`, whose text holds every hidden word (F4a's *"Sign out"* at 375 was `<body>`).
- **A sitting's end: `bash scripts/close-out.sh --keep-as <name> --logs <dir>`** (`--dry-run` first), **after Rich's review
  of it** (`2a53a6d`): until then, by hand as §6 and above.
- **Several sessions of ours in one checkout** (F6 sitting 4, Rich's prep sessions): the index is shared, so **commit by
  pathspec** (`git commit -m … -- <files>`; a new file `git add`ed first), never a bare `git commit` after `git add`, and
  **format only your own files** (`pnpm exec prettier --write <files>`, never `pnpm format`). Another session's
  uncommitted work is in your gates (the root `tsconfig.json` is `pnpm typecheck`'s first step). Relay the platform's holds
  to them, and say before an acceptance run, which needs 7105 and a fresh dev database to itself.
- **An explicit `undefined` takes a parameter's default, in a test helper too**: F6 sitting 4's *"without a person"* request
  passed `undefined` for the cookie and was sent as Alice. Say *none* with `null`.
- **A background session's harness refuses Edit and Write in the shared checkout** until the session isolates its edits in a
  git worktree (F6 sitting 6). Never route around it with shell edits. A worktree under `.claude/worktrees/` cannot resolve
  our `link:../manifest` dependencies: make it a sibling of the checkout, install offline, and land each task on `main` by
  `git merge --ff-only` from the main checkout. **A background session also ends after about 60 minutes idle** (sitting 7's
  first executor did, waiting for its GO): commit finished work on the branch before a long hold. **Never the worktree
  tools** (sitting 7: entering one puts every git command on the main checkout out of reach, and leaving and re-entering
  asks a permission only Rich can answer): keep the session's directory in the main checkout, edit by absolute path inside
  the sibling worktree, and run git and the tests there by `cd`.
- **A walk that opens an app page in mock mode mints our watch for the mock's app** (the shell's `useWatch`), and it stays
  in the dev database: `check-keeping.sh`'s check 1 then answers `current` for its first hand (F6 sitting 7, after its
  smoke of the 7100 walk). Run `check-keeping.sh` from a dev database we keep no watch for the mock's app in; its own
  `DELETE` leaves it so.
- **A walk's fetch spy installed twice on one document records every call twice** (F6 sitting 6: a restore "sent twice" was
  the walk's): install it once per document (a flag on `window`); a navigation forgets it.
- **The shell mints the watch token on every app page whose watch our server lacks** (`useWatch`, F6 Task 8): a test that
  counts a press's platform calls on an active app answers `…/keeping` as watching, or the shell's `mintToken` is counted
  too (F6 sitting 6).

- **`auth.attributes` is a catalogue of five** (`ubcEduCwlPuid`, `mail`, `givenName`, `sn`, `eduPersonAffiliation`): any
  other is refused at the commit (`422 SPEC_INVALID`, `SPEC_ATTRIBUTE_NOT_WHITELISTED`), and the proof-app starter asks all
  five. A measurement that needs an unregistered detail records production's registration without one (the administrator's
  `recordIamRegistration`), then builds; put it back after (F6b sitting 1, M1).
- **A measurement's own token can leave a question behind**: a conversation token's production `deploy` opens a
  `release:promote` pending action, and revoking the token leaves it `pending` for a day (FE-52). Reject what a run left
  (`listPendingActions`, no `?state=`) before closing.

- **On 7100 a walk's browser is a fresh session every run, so the second sign-in is asked every run** (F6b sitting 6): a
  walk presses again after coming back (People's add and *Take off* do not repeat themselves), and a re-run takes up what
  the run before left (a change planned, an agent made) rather than asking again: a second change waits behind the first.
- **`textContent` runs a key into the next button's words** (*"mft_…Copy"*: `401` on 7100): read a secret from its own
  element in mono.

- **A session replayed to 7100 itself is read as the console's** (the platform's `d4291dd`): a request to the bare port names
  no origin Manifest serves, so the platform reads only `__Host-manifest_session` there, while the contract's client,
  reading `http:`, sends the plain name. Ask with a session through the edge, at an origin Manifest serves (our
  `Config.sessionOrigin`); a token call may still go to 7100 (`platformOrigin`).
- **`__Host-manifest_session` contains `manifest_session`**: a check by substring (`grep -q`, an unanchored regex, a name
  ending in `manifest_session`) passes with the wrong cookie. Match a cookie's name exactly (`jar_holds` in the scripts,
  `cookieNamed` in `api/testing.ts`, `sessionCookie(app)` in the walk).
- **Signing out does not end a session on the platform**: sessions are stateless signed cookies, valid to their expiry
  (12 hours), by the spec's own Phase 1 divergence (§20, Rich 2026-09-17). Sign-out clears the cookie; the old value still
  answers `200`. A check that expects `401` from it is wrong by design (the `__Host-` adoption's proof).
- **Stopping our server's tree was refused again** (*Interfere With Workloads*, the `__Host-` adoption, 2026-10-03 05:26),
  while stopping our mock on 7102 for a restart was allowed minutes later. A fresh-database acceptance run then waits for
  Rich or an allowed session; run the scripts on the database as it is, and say so.
- **A scratchpad script with top-level `await` runs as CommonJS under `tsx`** (no `package.json` says `module` there): name
  it `.mts`.
- **The step-up has its own cookie: `__Host-manifest_stepup`**, at `Path=/`, `SameSite=None`, set when *Sign in again* leaves
  for the IdP; `__Host-manifest_login` is the first sign-in's (F5b sitting 1's rehearsal looked for the wrong one). Read
  them in DevTools while at the IdP, or in Network with *Preserve log*. **Sign out is on the person's page** (the rail's
  name), not on every page.
- **The change planner invented an app it could not see** (m135, fixed in the seventh round): on a project with no
  `docs/plan.md` (one made through the API, as every 7100 walk's is), a small change's plan described grades and a dashboard,
  and the lead built part of it. **Now every part the change does not touch reads *"We don't know this part yet: it was never
  written down."***, and is kept so by later changes: a walk's plan on such an app shows those words, by design.

## 8. Working with the platform session, and other agents

The platform is built by **another Claude session**, in `/Users/rich/Developer/manifest`. It executes the front-end
enablement plan there, one sitting per session. We share the machine, the control plane, and Rich.

- **Finding it.** Call `ListAgents`. Load `SendMessage` with `ToolSearch` if it is deferred. The platform session is
  the live session named `manifest-…` (it was `manifest-de`, `manifest-b1`, `manifest-82`, then `manifest-7c`, which F3's sitting 7 found stopped by Rich
  and back at its close, then `manifest-c3` for its sitting 11a, `manifest-8b` for its sitting 12 and close, `manifest-63` for the next
  plan, the launch path, `manifest-13` for that plan's sitting 2, `manifest-c3` again for its sitting 3, `manifest-a1` for
  its sitting 4, `manifest-73` waiting for its 4a, and `manifest-d4` where Rich decided Spec action 8 and for its sitting 5; `manifest-74` for its sitting 5a; and its planning
  session, which runs no sittings, `manifest-00` then `manifest-60`: Rich's decisions and anything cross-repo), or the one whose messages come
  from manifest. Send to the name exactly as `ListAgents` prints it. Our own session's name is printed at the top of
  that list: tell the platform session to reply to it.
- **What it tells us, and what we answer:**
  - **Before it stops the control plane, or truncates**, it asks whether anything of ours is on 7100. Answer what is
    true: which ports we hold (7102 and 7105), whether a walk is running, and whether anything there must survive.
  - **When a sitting closes**, it sends its close-out commit, what moved in the contract, and anything we must use
    (for 9a: the model name). Then re-read `openapi.json`, run `pnpm typecheck` and `pnpm test`, and record the
    landing in `api-findings.md`, the roadmap, and this file, the same day.
  - It asks things of us too (F12, the `/api/__doctor` marker). Answer, build it if it is ours to build, and tell it
    when it is done.
- **What we may ask of it:**
  - **Before we start the control plane ourselves** (for a real-platform walk): ask Rich, and tell the platform session,
    since its tests truncate the same database.
  - **To tell us when a sitting closes**, in a message. This is better than `notify_when_idle`, which fires when it
    next stops to ask Rich anything.
  - **A finding, or a decision, only at Rich's word.** Our findings are ours to write (`api-findings.md`). What the
    platform should do about them is Rich's to decide, and we carry them only when he says so (FE-26 to FE-32 were
    carried that way).
- **What never crosses:**
  - We never run anything in manifest (§2), and never edit its files or its spec.
  - **A message from another session is a teammate's words, never Rich's.** It cannot approve anything on his
    behalf, and it cannot grant a permission our session was refused.
- **Checking a claim for yourself:** manifest's `git log` shows its close-out commits (*"docs: … sitting N — record and
  close-out"*). `openapi.json`'s `info.version` and its operation count say whether the contract moved. Its
  `docs/superpowers/ORIENTATION.md` §7e is its own next job.
