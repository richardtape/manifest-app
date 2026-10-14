# W8: a change that ends, a guard that waits for a model that pauses, plans on the capable model, and *Something else*

**Status:** WRITTEN 2026-10-14, ~13:33 PDT, by `manifest-app-w8`, job W8 of the second coordinated run (coordinator
`manifest-coord4`), **at its Step 0, before any code**. **EXECUTED 2026-10-14**: merged at `bee8c9e` (main `c92def2` → `bee8c9e`,
fast-forward); **proved on 7100** on luna and on sol (*The proof on 7100*, below); **luna or sol is Rich's to choose**. Built in the worktree `manifest-app-w8`, branch `w8-lead-loop`, from our
`c92def2`; contract 1.9.0 (adopted `299c4b0`). The code in mock mode; its proof on 7100 in edge mode, after the merge.

**Rich's words** (manifest's `docs/superpowers/2026-09-30-decisions.md`):
- `e2377ab` (~11:12–11:15 PDT, before his demo), on the lead's loop: *"We definitely need to make a note to fix this behaviour. This
  seems fundamental to the app working."* And his choice of plans on the capable model (*"Yes, plans on the capable model
  (Recommended)"*), run for the demo by `MANIFEST_APP_PLAN_MODEL=default-chat-large`.
- `72a5c3e` (~11:35): his test build on `gpt-6.1-sol` stopped `MODEL_STALLED` (`6AC4-EEB5`): *"the front end's stall guard is tuned to
  luna's steady stream; sol pauses mid-answer — a front-end finding, then sol retried."*
- `5fad350` (~13:25, his *"the demo's over, carry on with the queue"*): W8's four parts and its proof, decided by `manifest-coord4`
  under his delegation, for his review.

---

## What the trace shows (read before any code)

1. **The loop** (run `0d68add2`, *Office hour slots*, round 2, the change *"Adding times always says 'Times must be in the selected
   week…' even for Thursday 2–3pm this week. Fix it so I can post my times."*, 17:42–17:55Z, `default-chat-large` = `gpt-6-luna`).
   Move 1 read `server.js`, `public/app.js`, `public/index.html`; move 2 committed `server.js` (on `462713b`, making `467d4bc`: the fix,
   correct). Then **eighteen times: read `server.js`, commit `server.js` again**, each a new rewrite on the last; 40 moves, never
   *done*, never built; `ROUND_MOVES` (`7329-495E`). In our code:
   - `runtime/run.ts` keeps one move's report (`last`): the read after a commit leaves nothing in the view that says it happened;
   - `build/round.ts:846-849` (`wrote`) drops a committed file from the view (F3's: a file read before is never shown stale), and the
     lead's rule (`agents/lead.ts:127`) to read a file before rewriting it sends it to read it again;
   - `view()` (`round.ts:963-999`) says nothing of what this round committed, and the only end rule (`lead.ts:136`) is *"When the
     pages are written, answer done"*, which a change's words never meet;
   - so every read shows a file with the fix in it, the change still asked, and no memory of making it: it makes it again. ORIENTATION
     §7 has the trap (*"The lead sees only its last move's report"*, sitting 7's three loops); this is its fourth.
2. **The stall** (run `f32b258b`, *topic-choice*, Rich's build on `gpt-6.1-sol`, seq 24): the lead's call's first word at 20.0 s,
   1,535 characters, then nothing for 30 s: `"stalled":"quiet"` at 57.5 s. The sign-in specialist's call on sol just before it answered
   whole (57.0 s; first word 12.7 s; 3,634 tokens out). `ROUND_DEADLINES.quietMs` is 30 s, from S1's M2 on the gateway (the longest gap
   anywhere 667 ms, on luna and the on-campus model). **The trace keeps a call's first word and its whole, never the gaps between**, so
   it cannot say how long sol pauses: one call measures it (Decision 5), before a bound is chosen.
3. **The plan's model:** `config.ts:74` defaults to `default-chat`, the laptop's small local model.
4. ***Something else* stays selected** (W5's finding 3, `name-it.tsx:259-264`): in the render between the naming step's end and its
   names checked (the step *done*, the names not yet in the frame, or in it but not yet checked), nothing is on its way and nothing is
   offered, so `alone` chooses *Something else*; the names are offered a render later and the choice stays, with its empty field.
   `intake.test.tsx:746` walks through that render (*done*, then the names) and never asks what is chosen.

## Decisions (ours)

1. **The round remembers its commits.** `RunDetail.committed`: each landed commit of the lead's this round, in order — its short sha,
   its account, its files (written or deleted). Kept with the run, so a restart's *Carry on* still has them; a new round starts empty.
2. **The view says so, in a section of its own** (as the specialist's proposal and the questions asked have since F3 sitting 7):
   *"What you have committed this round (each is in the app now, as you wrote it):"*, one line a commit.
3. **A file the lead wrote stays in its view, as written**, newest first, as a read's does; a deleted one leaves. It is the file as it
   is now (F4 Decision 9: written this round is *known*), so nothing sends the lead to read it again. **Someone else's commit**
   (`SOURCE_CONFLICT`, or a tree read at another commit) now drops every file shown, as it already forgets them (`known.clear()`):
   none is as it is now. The files' heading says *read or written*.
4. **A change ends once what it asks is committed.** The end rule: *"When what we agreed is committed — the pages of a new app, or
   what a change or a fix asks for — answer done. A file you committed this round is in the app as you wrote it: never commit the
   same change again."* And `CHANGE_PARAGRAPH` (every change and fix) gains *"Once what it asks for is committed, answer done."*
   Whether a change is done is the model's to read; the 40 moves stay the bound. **Rejected:** a guard refusing a second commit of a
   file in a change (a change may take two steps on one file, and a failed build sends the lead back to the same file); a change ended
   at its first landed commit (a change may touch several files, each its own commit).
5. **The stall guard waits as long as the model pauses, measured.** The trace keeps each call's longest gap between chunks once words
   (or reasoning) began, `received.longestQuietMs`, so the next model's is read, never guessed. **Sol's gaps are measured by one call
   first** — a lead-shaped request (our prompt, our schema, a change that rewrites `server.js` whole) to `gpt-6.1-sol` through UBC's
   gateway, each chunk's arrival time and kind (words, reasoning, usage, a comment) recorded, never its content — a platform session's
   call, at `manifest-coord4`'s word, since only it holds the gateway's key. The bound is then chosen from the measurement and written
   here, with what it costs: a stream that dies silently mid-answer is said that much later. Nobody waits on the page for a round; a
   plan (Decision 6) does have someone waiting, so `ASKING_DEADLINES` is weighed beside it.

   **Measured** (2026-10-14 13:37–13:40 PDT, by `manifest-a1-s8` at `manifest-coord4`'s word, from inside `manifest-litellm` straight
   to UBC's gateway, our `gaps.py`, the key never printed). Two bodies: the first (~29k characters in) drew a 30-token *read*; the
   second (~55k in, every file of the app in view, *"all of it in `server.js`"*) drew from luna the whole file (5,944 tokens, 13,049
   characters) and from sol a short answer each time (282–334 tokens out, only 238–740 characters streamed). Seven calls:
   | | first line | longest quiet once words began | reasoning chunks | SSE comments |
   |---|---|---|---|---|
   | sol ×3, body 1 | 1.8–3.0 s | 113–126 ms | 0 | 0 |
   | luna ×1, body 1 | 2.4 s | 34 ms | 0 | 0 |
   | sol ×3, body 2 | 7.1–12.6 s | 163–333 ms | 0 | 0 |
   | luna ×1, body 2 | 23.2 s | 242 ms (103 ms between words) | 0 | 0 |

   So: **sol thinks unseen** — most of its tokens are never streamed, and nothing (no reasoning chunk, no comment) arrives while it
   thinks, before its first word (up to 20.0 s in `6AC4-EEB5`) or, once, after it; **its pause was not reproduced**, so it has no measured
   length. **Chosen: quiet between words as long as the wait for the first word** — `ROUND_DEADLINES.quietMs` 30 s → **120 s**,
   `ASKING_DEADLINES.quietMs` 30 s → **60 s** (the plan now runs on the capable model): a model that may think unseen for that long
   before its first word is given as long when it does so mid-answer. **What it costs:** a stream that dies silently mid-answer is said
   90 s later in a round (nobody waits on the page for it), 30 s later in the intake or a plan (someone does). The ceilings stay (15 min,
   3 min). **Rejected:** keeping 30 s (sol's build stops as it did); a bound for sol alone (the session names only the alias
   `default-chat-large`: we cannot tell which model answers); no quiet bound (a dead socket waits for the ceiling, 15 minutes in a
   round); a guessed number such as 60 s for a round (nothing measured says 60 rather than 90). **The proof's sol build reads
   `longestQuietMs` from the trace**: if sol pauses past 120 s there, this is revisited with that number. *(The proof measured it: one
   call's longest quiet 42,886 ms, inside the bound, and past the old 30 s: below.)*
6. **Plans on the capable model.** `planModel`'s default becomes `default-chat-large`: used when the session offers it, else
   `modelFor`'s order (`default-chat-large`, `default-chat`, `default-chat-onprem`), else our `PLAN_MODEL_NONE` — the floor unchanged.
   `MANIFEST_APP_PLAN_MODEL` still names another. The assessment's suggestions read the same setting, as at Rich's demo.
7. ***Something else* is chosen for them only when nothing is on its way and nothing will be offered.** The naming step *done* with
   its names not yet here, or not yet checked, is names on their way (our server sends the step's end, then the state that carries
   them: `api/work.ts`); a step that never ends (a restart) leaves nothing waiting, as Review Focus 3 asks. And *Something else*
   chosen by `alone`, not by them, gives way when names arrive after all (the stream reconnected while the work went on), unless
   they have typed a name. *(Corrected at the review: the first half was written so here and built only after its Minor 6.)*

**No new words for faculty.** The lead's prompt is the model's; nothing a person reads changes.

## The task (test-first: each test seen red, each control's break seen red, then restored)

1. **The loop** — `round.test.ts`, a change round, scripted: read `server.js`, commit it, read `routes/weeks.js`:
   - the next prompt still lists the commit (its sha, account and file) under *committed this round* (red now);
   - `server.js` is in the prompt as committed, not as it was, with no read after the commit (red now: dropped);
   - a restart mid-round: the new leg's first prompt still lists the commit (red now);
   - after `SOURCE_CONFLICT` no file is shown until read again (red now: shown stale);
   - a change's and a first round's prompts carry the end rule; a change's, *"Once what it asks for is committed, answer done."*
   Then `runs.ts` (`committed`), `round.ts` (`wrote`, `keep`, `readTree`, `view`), `lead.ts` (`LeadView.committed`, `brief`, the rules).
2. **The stall** — `client.test.ts`: a fake gateway that streams, pauses, streams: `received.longestQuietMs` is the pause (red now);
   the bound as Decision 5 chooses, a pause inside it answered whole and one past it `MODEL_STALLED` (each red on the old bound).
3. **The plan's model** — `config.ts`'s default; `plan.test.ts` / `app.test.ts`: a session listing both writes the plan on
   `default-chat-large` (red now); one listing `default-chat` alone, on it; none, `PLAN_MODEL_NONE`.
4. ***Something else*** — `intake.test.tsx`: names after the step's *done* (and with it): the names offered, none chosen, no name field
   (red now); a person who typed a name keeps *Something else*; the existing *alone* cases unchanged.
5. A fresh review of the branch; `minors.md` for what it defers; the gates (`pnpm test` twice under FREE, `typecheck`, `lint`,
   `format:check`); the acceptance scripts in mock mode only under a 7105 grant; *What was built*, below.

## The proof (after the merge, on 7100, before the platform's first suite empties it)

At `manifest-coord4`'s *"7100 and 7105 are yours"*: our server to edge mode from the main checkout (no `MANIFEST_APP_PLAN_MODEL`:
Decision 6 is the default now). As `instructor` on `app.manifest.internal`, **the same change on *Office hour slots*** reaches *done*,
builds, and is on the draft address; **Add times** then works (instructor; `student` in a private window; the laptop IdP's test
passwords, Rich's standing yes). The press is expected to meet the classifier (*[Production Deploy]*, as the walk's did): its command and
refusal go to `manifest-coord4`, and Rich types his allow in this tab. Then, with the capable model repointed to `gpt-6.1-sol` by a
platform session, **one build or change on sol**, read from the trace (`longestQuietMs`); Rich then chooses luna or sol to keep.

---

## What was built

*Written 2026-10-14 by `manifest-app-w8`, in the worktree, before the merge; the proof's record follows it.*

- **`3588d32` — part 1, a change ends** (Decisions 1–4): `RunDetail.committed` (each landed commit's sha, account and files, kept
  with the run); the lead's view draws it under *"What you have committed this round:"*; `wrote()` keeps each written file at the
  front of the view as written, and `readTree` drops every shown file when the tree moved under us; `LEAD_PROMPT`'s end rule
  (*"When what we agreed is committed (the pages of a new app, or what a change or a fix asks for), answer done: never commit the
  same change again."*), its read rule (*"A file you committed this round stays in your view as you wrote it: you need not read it
  again."*), and `CHANGE_PARAGRAPH`'s *"Once what it asks for is committed, answer done."*; `done`'s own line says *what we agreed
  is committed*. Five tests red first.
- **`6970e13` — part 2, the stall guard** (Decision 5): `Received.longestQuietMs` in every model row of the trace; quiet as long as
  the wait for the first word (rounds 120 s, asking 60 s). Red first.
- **`701fd8f` — part 3, plans on the capable model** (Decision 6): `Config.planModel` defaults to `default-chat-large`. Red first.
- **`3daa634` — part 4, *Something else*** (Decision 7's second half). Red first.
- **`03519e5` — the review's fixes** (below): `RunDetail.unfixed` and `NOTHING_SINCE` (I1); `docs/plan.md` dropped from the view
  after our own commit of their words (Minor 2); the claims softened (Minor 3); `COMMITTED_CAP` (Minor 4); `namesComing` (Minor 6,
  Decision 7's first half). Each red first.

### The review

A fresh read-only review of the branch (a subagent of this session; no tests run): **no Critical. One Important — I1:** after a
failed build (`backToPages(fix)`, or the tries' *Carry on*) the run kept `committed` but set `landed` false, and the failure lived only
in `last`: one read later the lead saw what it had committed and the rule to answer done, answered done, and was refused *"Nothing is
committed yet in this round"*, which its view contradicted — three such refusals end the round `ROUND_MOVES`. **Fixed:** what failed
is kept (`unfixed`) and said under what it committed, *"Since your last commit, this failed, and nothing is committed after it:"* …
*"Fix it with a commit, then answer done."*, until a commit lands; a done before then is told *"Nothing is committed since it failed:
fix it with a commit, then answer done."* **Minors:** 2 (`noteTheirWords` left a `docs/plan.md` the lead had read shown as it was)
fixed; 3 (*"in the app now, as you wrote it"* overclaims after someone else's commit or a restart) fixed by saying less; 4 (the
committed section unbounded in the view's head) fixed, 4,000 characters, the newest kept and the oldest counted; 5 (one of part 4's
tests passes without the fix) kept as the guard it is; 6 (Decision 7's first half unbuilt, a frame of *Something else* alone and its
field focused, then unmounted) fixed at the root; 7 (`client.ts`) none — two silences are not counted by design: the one before a
stream breaks mid-answer, and the one before its normal end; 8 (pre-existing, not W8's) recorded as **m204**. C3: nothing new reaches
a faculty member (`RunDetail.committed` and `unfixed` are not sent to the page: `api/round-state.ts` names its fields).

### Negative controls (each broken once, its test seen red, the file restored)

Part 1: the section never drawn (three tests red); the commits kept in memory only, never with the run (the restart's test alone red);
a written file dropped, as before (two red); files kept across someone else's commit (the conflict's red); the change paragraph's
end gone (red); the rules' *never again* gone (red). Part 2: a round's quiet back to 30 s (four red: the bound, sol's pause, the two
stalls past 120 s); asking's back to 30 s (the bound, and the plan's 45-s pause); the gaps never measured (four red); the silence it
was cut for left out (the two stalls red). Part 3: the default back to `default-chat` (its three tests, seen red first). Part 4 and
Minor 6: the step's end not names on their way (red); *Something else* never giving way (red); giving way over a typed name (red).
The review's: the failure not kept; the tries' *Carry on* not saying it; done told *"nothing is committed yet"*; a landed commit
leaving the failure said; `docs/plan.md` shown as it was; no room kept — each red.

### Gates

**`pnpm test` twice under FREE on `03519e5`'s tree: 3595 tests in 118 files, both clean** (14:00:57–14:01:24 PDT); `pnpm typecheck`
and `pnpm lint` clean; `prettier --check` clean on every file of ours. **The acceptance in mock mode**, at `manifest-coord4`'s
*"7105 AND 7102 ARE YOURS"* (7105 already down): `pnpm dev:mock` from the worktree at `03519e5` on a fresh `.data`, the mock as it was
(main checkout, default stage): **seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, together 10 + 13, keeping
8 + 12** (14:02:15–14:06:42 PDT); then the mock restarted from the main checkout at `drafted` with its request log, **`check-clocks.sh`
9/9** (14:07:26). Our server's log held no `FOREIGN KEY` or `INTERNAL`. The database kept as `app-w8-acceptance.sqlite` in the main
checkout's `.data`; the mock back at its default stage from the main checkout, left up; our mock-mode server stopped, 7105 left
down. Mock mode's model is the walk-through's, so the lead's new view is seen in its tests alone: the proof is 7100's.

## The proof on 7100

*After the merge (main `bee8c9e`, then `87f75e2` with F7 sitting 1 on top), at `manifest-coord4`'s *"7100 IS YOURS"* (real GitHub,
the capable model `gpt-6-luna`). Our server in edge mode from the main checkout on the demo's database (it holds the change), with no
`MANIFEST_APP_PLAN_MODEL`: its start line *"manifest-app (edge) on http://127.0.0.1:7105, asking http://127.0.0.1:7100, who at
https://app.manifest.internal"*, and `readConfig({}).planModel` is `default-chat-large`. Walks in this session's scratchpad (`proof/`),
headless Chrome with fresh profiles, the laptop IdP's test passwords under Rich's standing yes.*

**On luna — the same change, PASSED.** *Office hour slots* has one conversation, *Post Office Hours*; its round 2 is the change
(*"Adding times always says 'Times must be in the selected week…' even for Thursday 2–3pm this week. Fix it so I can post my
times."*, run `0d68add2`), left *Stopped* after its 40 moves. As `instructor`, its own **Carry on** (14:11:31 PDT; the classifier let
the press through): the lead read `server.js`; read `public/app.js` and `public/index.html`; read `server.js`; **committed
`server.js` once** (`f0acad4`, *"The date check now compares calendar days directly when validating available times."*); and
**answered done on its next move** — 5 moves, no second commit. Built (18 s), released, put on the draft address: *"It started and
answered. Ready on your draft address."* (14:12:51). The trace's `longestQuietMs`, call by call: 0, 27, 60, **798** (the commit's:
9,412 characters, its first word at 14.8 s), 69 ms. Then on `office-hour-slots.sandbox.manifest.internal` (14:14:27): as `instructor`,
Date Thursday 15 October, 14:00–15:00, **Add times → *"4 available times added."*** (never *"Times must be in the selected week…"*);
the instructor's *Show available times* and `student`'s, in a browser of its own, both list Thursday 2:00, 2:15, 2:30 and 2:45 PM
(the student's `403` on the instructor's schedule is the app's own staff rule).

**A classifier note:** at 14:10 a plain read of our own `round.ts` (its `carryOn`) was refused *"[Production Deploy]"*; per §7 it was
not routed around (the walk did not need it), and it was told to `manifest-coord4`.

**On sol — one new change, PASSED.** `manifest-a1-s8` repointed the capable model to `gpt-6.1-sol` (7100 restarted 14:15:18; one
call answered *"ready"*, no fallback). As `instructor`, *Ask for a change* on *Office hour slots*: *"Show each open time with its end
too, like 'Thursday, October 15, 2:00–2:15 PM', for students and for me."* (14:16:06). **The change's plan was written on
`default-chat-large` — sol — in 14 s** (Decision 6, on the real model), and agreed (*Yes, change it*, 14:16:22). The round (run
`dd5b17ae`): read; **committed once** (`51aa8c2`: `public/app.js`, `public/index.html`); **done on its next move** — 3 moves; built,
released, deployed, *"It started and answered. Ready on your draft address."* (14:18:00). Its calls: first word 2.3 s, 2.7 s in all,
longest quiet 104 ms; **first word 6.2 s, 57.9 s in all, 14,808 characters, longest quiet 42,886 ms**; 2.0 s, 2.7 s, 91 ms; no
fallback. **That 42.9-s silence mid-answer is sol's pause (`6AC4-EEB5`), measured at last**: the old 30-s guard would have stopped it
*"Our model stopped answering"*; the new 120-s bound (Decision 5) let it finish. On the draft, as `student`: *"Thursday, October 15,
2:00–2:15 PM … 2:45–3:00 PM"*.

**For Rich: luna or sol to keep.** Sol wrote the plan in 14 s and the change in 3 moves (about 2 minutes from *Yes* to the draft), but
thinks unseen for up to ~43 s mid-answer: inside our bounds now (120 s in a round), and a plan's pause past 60 s would still stop it
(`ASKING_DEADLINES`). Luna streams steadily (its longest quiet 798 ms) and took 5 moves (about 80 s) on the harder fix. Either now ends
a change once it is committed.
