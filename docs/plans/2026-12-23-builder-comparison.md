# Today's Builder against pi: Comparison Plan

> **DROPPED by Rich, 2026-12-23: pi is the way forward, and no comparison is needed.** Kept as a record. What is done instead: [`2026-12-23-swappable-builders-design.md`](./2026-12-23-swappable-builders-design.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to carry this out task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**DRAFT, 2026-12-23, for Rich to read. Nothing here has been run.** Once approved it replaces Part 4 of [`2026-12-22-better-apps.md`](./2026-12-22-better-apps.md), and is done before that plan's Part 2, not after it (Rich, 2026-12-23).

**Goal:** Find out whether pi, given the same agreed plan, makes better apps than today's builder, so that Rich can decide whether to put it in the product.

**Architecture:** Three apps, each made once by both builders. Our own product asks, writes the list and the plan, and builds its app; pi is then given that same plan and list, and the same empty skeleton, in a container on the laptop. The same platform, the same checks and one blind judge see both.

**Tech Stack:** `scripts/walk/making.ts` and `packages/bench` as they are on `main`; the trial's kit in `~/Developer/manifest-trial-livepoll` (`@earendil-works/pi-coding-agent@1.10.0`, image `lp-agent:pi-1.10.0`); `gpt-6.2-sol` for both, by the name `default-chat-large`, at thinking level `high`.

**Spec:** Part 4 of the better-apps plan, and what was measured since: `packages/bench/README.md` (*With better questions*), `manifest/docs/superpowers/spikes/S5-findings.md`, `~/Developer/manifest-trial-livepoll/RESULTS.md`.

## What we know, and what we do not

- **Last night did not test the harness.** Of the five apps that failed for certain, two lacked something nobody asked about, two locked everyone out over a class list, and one crashed on its edit page. pi would be given the first two faults in its plan. The crash it would probably have met, because it runs its app.
- **The Live Poll trial:** ours passed 18 of 18 in 10 min for 0.97 USD; pi passed 16 in 24 min for 2.06 USD. Rich: pi's app is *"substantially better"*. One app each, and pi had other instructions.
- **S5 compared pi with opencode** on one app and saw no difference: *"The harness is not the variable; the model and the sandbox are."* What helped most was letting the agent sign in to its own app. So this compares **a builder that runs its app with one that cannot**, more than it compares two brands.

## Global Constraints

- **20 USD is the hard stop** for the whole comparison (Rich's D4 in the better-apps plan). Estimate: 5 to 8 USD, from the trial's prices.
- **The gateway key expires 2027-01-01.** Rich renews it before that, or this is finished before that.
- The order is one app at a time, one builder at a time, with nothing else on the platform and nothing heavy on the laptop. Agree the window with `mani-betterapps2`, which needs 7100 stopped for about 30 minutes, and with Rostra. 36 Docker networks is the limit.
- **Never change anything in `/Users/rich/Developer/manifest`.** Read its files; never run its tests.
- Keys: read inside a subshell, never printed, never in a file but the trial kit's own `secrets/`, mode 600. Making pi's key uses the platform's master key: **Rich says yes to that here, or makes it himself.**
- No product code and no benchmark code changes. A builder's app is never mended by hand.
- A fallback model voids an app, for either builder. It is made again, once.
- The rule in Task 1 is committed before the first app and not edited after.

## Review Focus

1. **A plan that needs a class list, an approval step or a shared link**: our checker cannot work such an app, for either builder. Caught at the list *(Task 2)*.
2. **An app with fonts or pictures**: `recheck` carries text only. It is reported, never dropped *(Tasks 3, 4)*.
3. **pi told it is done when its app has not been through Manifest's own build and scan** *(Task 3)*.
4. **A judge who can tell which is which** from an address, a name or a footer *(Task 5)*.
5. **pi naming the trial's made-up instructor as staff**, so that the real test instructor is shut out *(Task 3)*.

---

### Task 1: The rule, and the kit

**Files:** Create `~/Developer/manifest-builder-comparison/` (its own folder, in no repository), copied from the trial without `runs/` and `secrets/`. Modify this file only to record the commit at which the rule was fixed.

**The rule, for Rich to approve with this plan:**

| Recommend | If |
|---|---|
| **pi in the sandbox** | Rich prefers pi's app in at least two of three, **and** pi has no safety failure that ours lacks, **and** pi's three apps together do what was asked at least as often as ours |
| **Improve today's builder** | anything else |

*Do what was asked* is counted on the quiz's and booking's must checks, and Live Poll's 18 points. Three pairs cannot measure a rate: Rich's judgement leads, and he decides. If pi wins, make **one** pair again after the better-apps plan's Part 2, because sign-in and page pieces for both may narrow the gap in looks.

- [ ] **Step 1:** Rich approves the rule. Commit this file by name: `docs(plans): the builder comparison, and its rule`.
- [ ] **Step 2:** Copy the kit. Make pi's instructions fair, in `kit/manifest-pi-signin/SYSTEM.md`:
  - it is given an agreed plan and list, and changes neither (`docs/plan.md`, `docs/stories.md`);
  - today's lead's rules on staff, secrets, data level and plain words, copied from `LEAD_PROMPT` in `packages/server/src/agents/lead.ts` at `main`;
  - the app's name and address, which it must not change (three trial apps were refused for that);
  - the test instructor's real CWL id and email, in place of `S5INSTRUCTOR01`, here and in `kit/tools/sign-in-as`;
  - the app's AI is `default-chat-onprem` only, the one an app's data level allows.
  - Nothing about quizzes, bookings or polls.
- [ ] **Step 3:** Write `DIFFERENCES.md`: everything pi has that ours does not (a shell, running the app, `sign-in-as`, a browser, adding packages) and the reverse. These are the thing being compared. Anything else on the list is unfair and is removed.
- [ ] **Step 4:** Prove the kit with the trial's `hello` task, through the proxy, on a new key: models `default-chat-large` and `default-chat-onprem`, 12 USD, 48 hours. Expected: `agent_settled`, green, a price, no fallback in `proxy.jsonl`.

### Task 2: Our three apps, and the plans both will use

**Files:** Create `make-ours.ts` in the comparison folder, from the trial's `make-today.ts`.

**Interfaces:** Produces `apps/<app>/plan.md`, `apps/<app>/stories.md`, `apps/<app>/seed/` (the whole tree at the commit that first holds `docs/plan.md`), `apps/<app>/ours/` (the finished files) and `apps/<app>/ours.json` (`seconds`, `usd`, `tries`, `refusals`).

| App | Words given | Who answers |
|---|---|---|
| Live Poll | the trial's `BRIEF.md` | by hand, from the brief alone |
| Weekly quiz | `packages/bench/src/requests/quiz.ts`, `words` | by hand, from its `facts` |
| Office-hour booking | `packages/bench/src/requests/booking.ts`, `words` | by hand, from its `facts` |

- [ ] **Step 1:** `make-ours.ts` signs in as `colleague` and calls `makeApp` with `answer` and `agreeStories` both waiting on a file, as the trial's `answer` does.
- [ ] **Step 2:** At each list, before agreeing: every fact is on it, and **nothing on it needs a class list, an approval of each person, or a link handed round**. Put it right by editing the list, as an instructor may. Take nothing else out: the trial of 2026-12-22 lost *names never on the big screen* with a line struck out as a test, so do not use that plan.
- [ ] **Step 3:** Read the plan when it appears. If it still asks for one of those three things, delete the app and begin again, twice at most, and record it. This is decided before pi has seen anything.
- [ ] **Step 4:** Make the three, one at a time. Save each app's plan, list, seed, files, time and cost. Read the seed from the project's own repository with `git archive`, changing nothing there.
- [ ] **Step 5:** Delete each app when its files are saved. Networks are back to where they began.

*Main's planner is used, not the `better-apps` branch's longer plan: it is what is live, and both builders get the same.*

### Task 3: pi's three apps

**Files:** Modify `drive.mjs`; create `through-manifest.ts`, from the trial's `push-pi.ts`.

**Interfaces:** `through-manifest.ts <dir> <slug>` commits (`encoding: 'base64'` for a file holding a zero byte), builds, releases and deploys, and prints `{ ok: true, projectId } | { ok: false, stage: 'commit' | 'build' | 'deploy', refusal: string }`.

- [ ] **Step 1:** `drive.mjs` seeds the workspace from `apps/<app>/seed/`, and its prompt is: *"The plan we agreed is in docs/plan.md, and what people will be able to do is in docs/stories.md. Build the whole of it in /workspace, on the blueprint, and work until it is done as SYSTEM.md defines done."*
- [ ] **Step 2:** When pi settles, `through-manifest.ts` runs. A refusal goes back into the same session, word for word, **three times at most**, as our own round does. After that the app counts as not built.
- [ ] **Step 3:** Try Step 2 with a file that Manifest must refuse (a `Dockerfile` in the tree). Expected: `ok: false`, and the refusal reaches pi.
- [ ] **Step 4:** Make the three, with `--thinking high --minutes 90 --dollars 4 --followups 3`. Save files, `events.jsonl`, `proxy.jsonl`, time, cost, tries and refusals. Any `x-litellm-attempted-fallbacks` above 0 voids the app.
- [ ] **Step 5:** Delete each app. Remove the containers with their volumes (`docker rm -f -v`): the September trial left 32 volumes behind.

### Task 4: Check them all alike

- [ ] **Step 1: Quiz and booking.** Write one results file in the benchmark's own form, label `comparison`, with run 1 ours and run 2 pi's, and each app's files under `.data/bench/<runId>/code/`. Then `node packages/bench/src/run.ts recheck <file> --requests quiz,booking --at-once 1` from the live checkout, brought to `main`. It costs nothing. The checker is not told whose app it has.
- [ ] **Step 2: Live Poll.** The trial's 18 points for both, with `score/`. Point 9's limit on the summary is what its own page allows; record the seconds.
- [ ] **Step 3: Read every miss.** A fresh agent reads the evidence and the code, given the folders as *A* and *B*, and says whose fault each miss is: the app's, the plan's, the checker's or the platform's. Both figures are reported, as scored and as read.
- [ ] **Step 4:** Open every page of all six at 375 and 1280 pixels, signed in as the instructor and as a student, and save the pictures.

### Task 5: Rich judges, blind

- [ ] **Step 1:** `pair.mjs` puts both of a pair up as `<app>-a` and `<app>-b`, chosen at random, and writes the key to `key.json` without printing it. Whoever prepares this looks at no key. Check that no page, title or footer names its builder.
- [ ] **Step 2:** For each pair Rich uses both, as instructor and on a phone, and says: which he would give a colleague, why in a sentence, and anything that would stop him.
- [ ] **Step 3:** His words are written down **before** the key is opened and before he sees Task 4's counts.

### Task 6: Report

- [ ] **Step 1:** Results to `docs/plans/evidence/2026-12-<day>-builder-comparison.json`; the short report into *What executing this plan found*, below, answer first: what the rule says; the three pairs with Rich's words; must checks, as scored and as read; safety; minutes, cost, tries and refusals; what it cannot show.
- [ ] **Step 2:** Commit both by name: `docs(plans): today's builder against pi, three pairs`. **Rich decides.**
- [ ] **Step 3:** Delete the six apps, end the key, and tell the other sessions that the platform is free.

## What this cannot show

- A rate. Three pairs show a large difference or none.
- How pi does on an app whose data must stay on campus. In September the on-campus model took 36 to 96 minutes with pi, and neither app could be used.
- Whether pi is safe to run for other people. That is [`2026-12-23-pi-in-the-sandbox.md`](./2026-12-23-pi-in-the-sandbox.md).

## What executing this plan found

*Nothing yet.*
