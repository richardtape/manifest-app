# Saying When a Smaller Model Is Working — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **⚠ WRITTEN SPECULATIVELY, 2026-12-21, by `manifest-coord` with Rich. ✅ APPROVED BY RICH the same evening: *"sentences and plan approved"*.** **When it may land matters:** it changes the harness, so it goes in
> before the app benchmark's baseline (its Task 8) or after Luna against Sol is finished, never between.

**Goal:** When our usual model cannot be reached, the person knows from the first slow moment, the work suits the model doing it, and somebody who can fix it is told.

**Architecture:** The gateway already names a fallback in its answer's headers. We read it when the headers come rather than when the answer ends, carry it through planning as well as building, size what the smaller model is shown, and email the Manifest team once a day while it lasts.

**Tech Stack:** `packages/server`, `packages/web`; nothing new.

**Spec:** Rich's request of 2026-12-21, and F3's Decision 4 (his: *carry on, and say so*), which stands.

## What happens today (read and measured 2026-12-21)

**The building page already says it**, once a round: *"Our usual model can't be reached just now, so we're carrying on with a smaller one. It may take a few more tries."* A build that day, with
`gpt-6.1-sol` refusing every call, showed what is missing:

| | What happened | Why |
|---|---|---|
| **1** | The plan took 72 s on the smaller model. Nothing said so, and nothing recorded it | `planModel` is made with no `onAnswer` (`app.ts`), so planning neither traces nor says a fallback |
| **2** | In the build, the message came 61 s in, after the first slow answer had finished | `onAnswer` runs when an answer is whole |
| **3** | The build stopped at 4 minutes: *"Our model stopped answering before it finished. Nothing is lost."* Not a word that it was the smaller one | `stalled()` records `fallback: null` |
| **4** | The smaller model was sent as much as the usual one can read | The cap goes by the model asked for, not the one answering (`round.ts`, `view`) |
| **5** | Nobody who could fix it knew | Only `make doctor` says, since that day, if someone runs it |

## Global Constraints

- **We carry on.** Nothing here stops work or asks permission to go on.
- The person never sees a model's name, a provider, or a word from `machinery.ts`.
- Once for each piece of work: never one message a move.
- **The words below are Rich's, approved 2026-12-21. Build them word for word; anything else a person reads is asked of him.**
- A fallback is known only from `x-litellm-attempted-fallbacks` above 0. Never guess it from slowness.
- `[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ]` before any Vitest run; stage by name; commit on `main`.

## The words

| Where | Approved |
|---|---|
| Planning, while it is written | *"Our usual model can't be reached just now, so a smaller one is writing this. It may take a few minutes."* |
| The plan, once written by it | *"A smaller model wrote this plan, because our usual one couldn't be reached. Read it a little more closely than you would."* |
| Building | *(as today)* |
| A build that stopped on it | *"The smaller model we're using just now stopped before it finished. Nothing is lost. Carry on now, or come back later: our usual one may be back."* |
| A plan that stopped on it | The same, with *Try again* for *Carry on* |
| The team's email | Subject: *"Manifest is running on its smaller model"*. Body: *"Since 3:49pm, calls to our usual model have been answered by the smaller one. People can still make apps, more slowly and less well. `make doctor` says why. We'll write again tomorrow if it is still so."* |

## Review Focus

1. **One slow call in a good round**: a single fallback, then the usual model again. Said once; the next moves are shown everything again. *(Tasks 1, 3)*
2. **The first answer never finishes**: today nothing is said at all. *(Tasks 1, 2)*
3. **A person who left and came back**, or a second member reading: the words are there in the thread and on the plan, not only in the moment. *(Task 2)*
4. **An app at `high` or above that is on the on-campus model by choice**: that is not a fallback, and its own sentence already says why. *(Task 2)*
5. **Fifty people building while it is down**: one email a day, not fifty. *(Task 4)*

---

### Task 1: Know it as soon as the gateway says

**Files:** Modify `packages/server/src/model/client.ts`, `app.ts`, `build/round.ts`, `api/plan.ts`, `runtime/trace.ts`; Test `model/client.test.ts`, `build/round.test.ts`, `api/plan.test.ts`

**Interfaces — Produces:** `openAiCompatible` and `planModel` take `onHeaders?: (heard: { fallback: boolean }) => void`, called once an attempt, before the first word. `ModelError` gains `fallback: boolean | null`.

- [x] **Step 1: Measure first**, on 7100 with `manifest-coord`'s window, started with a capable model that fails (`gpt-6.1-sol` did on 2026-12-21; else the gateway's address black-holed): the seconds from asking to the headers, and to the first word, five times each. **If the headers come only with the first word**, the message comes that much later. Write down how long, and say so to Rich.
- [x] **Step 2: Tests**: `onHeaders` is called before the first chunk is read, with `true` for a header of `1` and `false` for `0` and for none; a call that stalls after its headers throws `ModelError` with `fallback: true`; one refused before any headers has `null`; a stalled call's trace entry says `fallback: true`; planning's calls, whole and stalled, are traced under the conversation.
- [x] **Step 3: Run** — FAIL. **Step 4: Implement. Step 5: Run** — PASS. **Step 6: Commit** — `feat(server): a fallback is known when the gateway answers, in planning too`

### Task 2: Say it

**Files:** Modify `build/round.ts`, `api/plan.ts`, `api/progress.ts`, `store` (the plan's row keeps `by: 'smaller' | null`), `packages/web/src/words.ts`, `screens/plan/plan.tsx`, `screens/building/{thread,needs}.tsx`; Tests beside each

- `Needs`'s `stalled` gains `smaller: boolean`; the plan view gains `smaller: boolean`, true while it is being written and after.
- `say(… 'fallback')` moves from `heard` to the headers.

- [x] **Step 1: Rich approves the words.** Done, 2026-12-21.
- [x] **Step 2: Tests**: the plan page shows the first sentence while writing, the second once written, neither on the usual model, and the second again after a reload and to another member; correcting the plan on the usual model takes it away; the building thread has the sentence before the first move ends; two fallbacks in a round say it once; both stalled cards; an on-campus app shows its own sentence and never this one; `machineryIn` finds nothing in any of them; each fits at 375 px.
- [x] **Step 3: Run** — FAIL. **Step 4: Implement**, with a migration for the plan's column. **Step 5: Run** — PASS, and the acceptance scripts in mock mode. **Step 6: Commit** — `feat: a smaller model's work says so, from the plan to a stop`

### Task 3: Give the smaller model what it can read

**Files:** Modify `build/round.ts` (`view`, and the cap's choice), `agents/lead.ts`; Test `build/round.test.ts`

- The cap follows **the last answer**: after one that fell back, `VIEW_CAP`; after one that did not, `CAPABLE_VIEW_CAP` again. A round's first move uses the usual cap, since nothing is known yet.
- **Known now, and left:** the move under way when it falls back was sent the larger view.

- [x] **Step 1: Tests**: usual, fallback, usual → caps 120,000, 120,000, 48,000, then 120,000; the plan and the last move are always whole; what gives way is the oldest file, named as left out.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [ ] **Step 5: Does it help?** On 7100 with the usual model failing, `reflections` twice before and twice after: how far each got, and the seconds a move. **If it changes nothing, take it out** and record that. *(Two runs show only a large difference.)*
- [x] **Step 6: Commit** — `feat(server): a smaller model is shown what it can read`

### Task 4: Tell somebody who can fix it

**Files:** Create `keeping/model-watch.ts`; Modify `config.ts` (`MANIFEST_APP_TEAM_EMAIL`, absent means no email), `keeping/emails.ts`, `main.ts`, `store`; Tests beside each

- It hears every call from Task 1. **It begins** at the third fallback in ten minutes with no usual answer between. **It ends** at the first usual answer after that.
- One email when it begins and one each 24 hours while it lasts, kept in the store, so a restart does not send another. One line to the operator's log at the start and at the end.

- [x] **Step 1: Tests**, with a clock: two fallbacks send nothing; a third sends one; fifty more send none; a day later, one; a usual answer ends it and three more begin another; a restart in between sends none; no address set, no email and still the line; the email holds no app's name, no person's and no key.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS. **Step 5: Commit** — `feat(server): the Manifest team hears, once a day, that the usual model is not answering`

### Task 5: Seen by a person

- [ ] **Step 1: On 7100 with the usual model failing**, make an app through the page, headless, at 1440 and 375, with a screenshot of each sentence. Then with the usual model back, one app: none of them appears.
- [ ] **Step 2: Rich reads the screenshots**, and the email in Mailpit.
- [ ] **Step 3: Stop the platform; close out** as this repository's ORIENTATION §5 says. Commit.

---

## My calls, for you to overrule

- **Still *carry on*, not *wait for the usual one*.** On 2026-12-21 the smaller model did not finish a build. If Task 3 does not change that, a choice to wait is the next thing to offer, and I would bring it to you.
- **We do not say when the usual model comes back.** The work simply speeds up.
- **The email goes from our server**, not the platform, because only our server sees these calls' headers today. A person's own agent falling back is not covered.

## What executing this plan found

**2026-12-21, evening, `manifest-coord`, on 7100's LiteLLM with `gpt-6.1-sol` refusing every call (Task 1 Step 1):**
- **A fallback's headers come only with its first word**: 44.4, 47.6 and 54.1 s for a plan-sized prompt. So the first person affected cannot be told before then. Added: our server remembers for ten minutes that the last answer fell back, and says so at the
  start of the next piece of work.
- **The laptop's stand-in is the slow part, and UBC has a faster one.** The same whole, structured plan: `gpt-6-luna` 4.4 and 5.4 s; the laptop's `qwen3.8:27b` 65.6 s; UBC's hosted `qwen3.8-27b` 71.3, 81.9 and 94.4 s as it is, because it thinks first, and **1.6, 1.6, 2.9 and
  15.4 s with thinking off** (`chat_template_kwargs: { enable_thinking: false }`). All were valid; how good the plans were was not judged. Making it the first stand-in, with the laptop's behind it, is a change to manifest, put to Rich.

*2026-12-21, Tasks 1 to 4, on the branch `slower-model`. Owed: Task 3 Step 5, Task 5, and the acceptance scripts in mock mode.*

- **The headers come only with the fallback's first word** (Task 1 Step 1, measured by the coordinator on 7100): 44.4, 47.6
  and 54.1 s for a plan-sized prompt, 1.6 and 2.2 s for a tiny one; the usual model's at about 2 s. So the first person
  affected cannot be told sooner. **Added:** our server remembers for ten minutes, in memory, that the last answer it heard
  of the usual model fell back (`model/last-heard.ts`), and a plan or a round that starts then says its sentence at once.
- **A stop before any headers is not said to be the smaller model's**, though it may be: only the header says.
- **The opening questions and the privacy answers** can fall back too. Both are counted for the team's email; neither says
  anything to the person, since the approved words cover the plan and the building alone.
- **A model that went on past its ceiling** on the smaller one uses the approved *stopped before it finished* card too.
- **An on-campus app's answers never end an outage**: each model is watched by the name asked for.
- **The email's time is a clock alone**, as approved. In the second day's email, *Since 3:49pm* is a time on the day before.
- **Two migrations**: 12, `plans.written_by`; 13, `model_outage`.

**2026-12-21, later: Rich set the capable model to `gpt-6.2-sol`, with one fallback, `gpt-6.1-terra`.**

- **Task 3 is taken out.** The fallback now reads as much as the usual model, so a smaller view after it would only cost it
  the app's files. `VIEW_CAP` stays for an app on the on-campus model.
- **When neither answers, we pause and carry on by ourselves**, in his words: *"Our models can't be reached just now, so we've
  paused. Nothing is lost, and we'll carry on when they're back."* A round and the plan each try again after 1, 2 and 5
  minutes, then every 10, for a day (`model/again.ts`); then today's words and Carry on. A try is the work itself, and says
  nothing until a model answers. There is no Carry on while it waits: a press that failed would seem to do nothing.
- **What our server gets when both fail** is the first provider's own failure, passed on by LiteLLM. A provider's expired
  credential is a 401, which we read as our session key's; it is told apart by the error's `type`, never its message. So are
  a 403, a 404 and a 408.
- **A restart forgets the wait**, since our tokens are in memory. A page that saw it hands a token over and carries on with
  no press; one opened later shows Carry on, and no promise.
- **The first plan has no Stop while it waits**, as it has none today: it has nothing to go back to. A change has.
- **The team's email is never sent for this case**: it says a smaller model is answering. The operator's line is written. Its
  words are Rich's to give. Version 14: `model_outage.smaller_since`.
