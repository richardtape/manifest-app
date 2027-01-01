# Deferred minors — an inventory for Rich

*Collected 2026-10-01 by manifest-app-3a from the dated entries of F2, F3, F4, F4a and F5, each checked against main at
`238e6a0`. Nothing here is fixed: Rich chooses.* *Seven were fixed at his word (m1–m4, m14, m19, m63; 2026-10-02),
and thirty at his overnight *"Its pick, no decisions"* (2026-10-03; m77 found already fixed), and eighteen more at a second
sitting under the same words the same morning (m122 closed with it), and fifteen in a fourth round that afternoon (m129 and m120
at his words, m132 found and fixed), and twelve in a fifth that evening (five at his words of 14:42 PDT, four he left to us,
three more of ours), and seven in a sixth (m133 and his rulings of 20:07 and 20:21 PDT among them; m16 and half of m67
accepted as they are), and eight in a seventh (m134, m136 and m135 first; m99 at his ruling of 23:31 PDT; m45 accepted as it
is), and m143 with A1's two defects (2026-10-08, at his *"(b) Every part + names"*), and four in an eighth (2026-10-08, the
coordinated run's A3: m137–m139 and m144), and m104, m130 and m131 by the platform's landings (2026-10-08, the coordinated
run's A4, with F6b's Task 15), and m167 at his *"yes"* (2026-10-13, the second coordinated run's W1; m141 measured on 7100 and
no longer applies), and twenty-five in a ninth (2026-10-13, the second coordinated run's W3: m64, and those of m150–m186 that
needed no new words; m160 found already fixed; m178 written up as FE-59), and nine in a tenth with Rich's A2 (i) (2026-10-13, the
second coordinated run's W6: m140, m145, m154, m168, m171, m173, m174, m176, m179, each with new words of ours; m177 written up
as FE-60), and m177 and m178 by the platform's 1.9.0 landing (2026-10-14, the second coordinated run's W4), and forty-six in an
eleventh (2026-10-14, the third coordinated run's MIN11: today's m204–m223 but m211, and the older ones needing no new words; m24 found
already fixed; m199 written up as FE-63), and m199 and m262 by the platform's 1.10.0 landing (2026-10-15, the third coordinated run's
1100), and m280 and m281 at Rich's words (2026-10-16, the third coordinated run's M280), and m283 and m282's half that needs no new
words in a twelfth (2026-10-16, the fourth coordinated run's MIN12): see* Already fixed *and its dated entries.*

**How to read it.** Each minor has an ID (`m1`, `m2`…) for this page only. **From** names the plan and the dated entry
it was recorded in: F2 is [`plans/2026-09-27-f2-describing-it.md`](./plans/2026-09-27-f2-describing-it.md), F3
[`…-f3-building-it.md`](./plans/2026-09-28-f3-building-it.md), F4 [`…-f4-seeing-and-changing-it.md`](./plans/2026-09-28-f4-seeing-and-changing-it.md),
F4a [`…-f4a-only-faculty-build.md`](./plans/2026-09-29-f4a-only-faculty-build.md) and F5
[`…-f5-going-live.md`](./plans/2026-09-29-f5-going-live.md). Where an entry says only *"N Minors deferred (the
ledger)"*, the minor's own words are in that plan's ledger, `.superpowers/sdd/<plan>/progress.md` (git-ignored, on this
laptop only), and **ledger NN** is its line there. F3's sitting 7 entry lists none of its ten: they are all ledger lines.
**Where** is the code at `238e6a0`; the working tree holds F6 sitting 4's uncommitted edits to `round.ts`, `lead.ts` and
`apps.ts`, so a server line there can sit a few lines lower until they land. **Size:** S is under an hour (a word, a
style, one test and a few lines); M is a sitting's task (a few files, tests); L needs design, or Rich, or touches the
platform's contract. **Affects:** *accessibility* (a legal requirement: real controls, labels, visible focus, never
colour alone), *faculty-visible* (a screen a faculty member sees), *robustness*, *tests-only*, *scripts*. Each was
checked by reading the code it names, and the check is in the cell.

## Still true

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m7 | F5 sitting 3, review (ledger 118), *"for Rich's click"* | A held clock (someone has it) is filled lighter than the not-started hatch, so it can look emptier than one not started. | `packages/ui/src/components.css:201-203` (`--waiting-tint`). | S | faculty-visible |
| m8 | F5 sitting 4, review (ledger 183), *"for Rich's click"* | The administrator's reason is quoted inline in ‘ ’; moment 13 puts it behind the Card's one left rule. | `packages/web/src/words.ts:713` and `:735`; drawn as the row's sentence (`sign-off.tsx:74`). | S | faculty-visible |
| m25 | F2, *After F2: the deferred Minors*, item 1 (ledger 194) | The FE-20 honesty check reads only *Who gets in*: a class-only promise in another part, or in *Things we assumed*, passes. **Rich deferred it** until the class-limited sign-in lands (FE-20). | `packages/server/src/agents/plan.ts:127` and `agents/change.ts:134` rewrite `whoGetsIn` alone. | L | faculty-visible |
| m59 | F4 sitting 7, M6 (ledger 714) | A change agreed on a hand-edited `docs/plan.md` drops the settled questions and the *Changes* history. | `agents/change.ts:156-180`: an unreadable file is `null` (`plan.ts:220`), so `before` and `changes` are empty. | M | robustness |
| m61 | F3 sitting 7, *"minor (for the record)"* (ledger 243) | After our server restarts, the round cannot end the old session with the page's new token (`FORBIDDEN`): the orphan runs out its 240 minutes, spending nothing. | `round.ts:484-489`; the refusal is swallowed. | L | robustness |

**m7, m8.** Each has a clear fix, but the reviewer left both for Rich's eye at his click, and his F5 click spoke of the
wording only. m7 is one colour token; m8 needs the row to draw a quotation as a block (`row.tsx`), not a string.

**m25.** Rich, 2026-09-28: *"We actually WILL have a way to do this"*. The check changes when the class-limited sign-in
lands. Recorded at FE-20 in `api-findings.md`.

**m59.** A file edited by hand is the person's. The question is what a change should keep from it: Rich's, if he wants
anything beyond *keep their text*. A smaller fix reads the questions and *Changes* sections on their own, even when the
rest does not read back.

**m61.** The platform ends a session only for the token that started it, and a restart forgets the token. Our side
could end it from the person's session in the browser, or leave it. It spends nothing.

## Found since, not from a plan's entry

*m62, the one minor here, **no longer applies** (2026-10-03): see* No longer applies.

**From the final verification pass** (`manifest-app-verify`, report only, on `main` at `4135da8`, 2026-10-02 00:42 PDT:
green; nothing it found costs the demo).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6's whole-branch review** (sitting 7's unattended half, `manifest-app-s7`, 2026-10-02; the plan's entry *Sitting
7, part one*, its *Minors*). Each was read in the code at `d3600be`; none was fixed (the review's two Important were).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m68 | F6's whole-branch review, M5 | An app's history grows without bound, and each `/api/needs` and `/api/since` load reads every kept app's whole history ~~up to three times~~ once (m182; the eleventh round: the watch's state from the read the band made). Fine at pilot scale. **Its bounding is Rich's** (a retention rule would move *"From <day>."*). | `packages/server/src/api/keeping.ts`; `store/keeping.ts` (`historyOf`). | M | robustness |

**m68.** Read once per request since the eleventh round (`bede52a`'s `Keeper.outage(projectId, history)`). Bounding it — a retention
rule, or the newest outage and lines kept per app — is Rich's: measure first.

**From F6 sitting 7's walk on 7100 and Rich's click** (`manifest-app-c0`, 2026-10-02).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m75 | Rich's click on 7100 | An outage ended by a switch-off never gets its recovery: no *answering again* email, and the history reads *"Your students couldn't reach it"*, then *"switched it off"*, with no *"Answering again. It was down for…"* line. Rich pressed *Start it again* and switched the app off 48 s later, before the third answer (S4: a recovery is declared at the third answer); the switch-off makes the outage `off`, and a restored app is watched afresh. The band is right throughout (no stale need after). | `packages/server/src/keeping/outage.ts:67` (`off` drops a `down` outage with its answers so far); `keeping/happenings.ts`'s lines. | S | faculty-visible |

**m75.** Decide first (Rich's): when a switch-off ends an outage that has started answering, either close it at its first
answer (a `keeping.answering` row and its line, no email: the owner is the one who switched it off), or say nothing more.
Test in `outage.test.ts`: down, one answer, `off`.

**From F6b sitting 2's whole-sitting review** (`manifest-app-b8`, 2026-10-02, a fresh reviewer over `af8983c..144d513`; its
I1 and I3 fixed test-first the same sitting, its I2 and ten minors here). Lines are at the fix pass's commit.

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6b sitting 3's whole-sitting review** (`manifest-app-b8`, 2026-10-02, a fresh reviewer over `a084ca7..842a403`; its
six Important and one Minor re-graded Important fixed test-first in `3912ff3`, these ten here).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m89 | The review's M3 | The waiting card, another holding the app, drops *"It starts by itself."*, and says *"Sam is working on it"* even when the holder waits on Sam. | `packages/web/src/screens/change/waiting.tsx` (the holder's branch). | S | faculty-visible |
| m91 | The review's M5 | The owner who pressed Stop reads *"Stopped by <their own name>."*; *"You stopped it."* (words for Rich). | `packages/web/src/screens/building/building.tsx` (`stoppedBy`), `change/waiting.tsx`. | S | faculty-visible |

**From F6b sitting 1's measurements on 7100** (`manifest-app-30`, 2026-10-02, M3; the plan's entry *Sitting 1*).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6b sitting 4's walk** (`manifest-app-30`, 2026-10-02, mock mode; the plan's entry *Sitting 4*).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6b sitting 4's whole-sitting review** (`manifest-app-30`, 2026-10-02, a fresh reviewer over `86c2156..6efc46e`; its
three Important and four minors re-graded Important fixed test-first in `3c31dd0`, these seven here).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6b sitting 5** (`manifest-app-ba`, 2026-10-02): its walk's m107, and the whole-sitting review's minors (a fresh
reviewer over `7a85693..f14a877`; its two Important and two minors re-graded Important fixed test-first in `4c44f2a`).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F6b sitting 6** (`manifest-app-a1`, 2026-10-03): the whole-branch review's minors and the walk's m123 (a fresh reviewer over
`af8983c..3d5142d`, F6b's 25 commits; its two Important fixed test-first in `726bb53`; its M4 was the walk's, `6b6cb59`).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From the 1.6.0 adoption** (2026-10-03, overnight, mock mode; `research/2026-10-01-faculty-ready-adoption.md`, *Part one*): read
while carrying the platform's request id (FE-30) and a limit's facts (FE-29). m124 and m125 were fixed the same sitting, and
m126 by the second minors sitting of 2026-10-03 (`8743428`): *Already fixed*, below. None is open.

**From the `__Host-` adoption** (2026-10-03, overnight, mock mode; the same note, *Part two*): both open, neither needing a
decision.

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m128 | The adoption's reading | `close-out.sh`'s mock probe (`:212`) sends `manifest_session=mock-session` by name, right for the mock (loopback http keeps the plain name) but the only session name in `scripts/` not derived from its origin. Harmless while the mock is http; say why in a comment, or derive it, when Rich reviews the script. | `scripts/close-out.sh`. | S | code |

**From F5b's sitting 1, the measurements on 7100** (`manifest-app-79`, 2026-10-03, evening; the plan's dated entry).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From the sixth round's review** (`manifest-app-c1`, 2026-10-03, a fresh read-only reviewer over the round's first six
commits; its other findings fixed in the same round, below).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From the seventh round's review** (`manifest-app-cf`, 2026-10-03, a fresh read-only reviewer over `6bbbede..d096a5d`; its
I1 and four of its minors fixed the same round, below).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From A1, Rich's two `ask-my-notes` defects** (`manifest-app-w1`, 2026-10-08, the coordinated run; its dated entry, below).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From A4, the platform's sitting 2 adopted and F6b's Task 15** (`manifest-app-w4`, 2026-10-08, the coordinated run; its dated
entry, below; the fresh review's minors).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From A5, F5b sitting 3** (`manifest-app-w5`, 2026-10-08, the coordinated run; F5b's dated entry *Sitting 3*; the fresh
review's minors, M1–M10, and two of ours).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m187 | A8's 7100 walk; **narrowed by W5B's** | **A change the app already does has no honest ending.** On A8's walk (`a8-clocks-1`, 2125-3524) the lead answered *done* three times with nothing committed and the round stopped `ROUND_MOVES`. **W5B's walk on 7100 (sol, after W8's rules): the loop is gone, the root is not** — asked *"On my page, show the students' notes grouped by lecture date"* (already so), the planner re-planned it word for word and the lead made one commit (`server.js`, *"names and notes beneath each lecture date … newest first"*) and said *"We've grouped the students' notes by lecture date on your page."*, a change nobody asked claimed as the one asked. **Rich's words**: (a) the planner says it is already true, on the plan card; (b) the round ends with nothing committed, said so; (c) accept it (W5B recommended (a), with `manifest-coord5`, 2026-10-15). | `agents/change.ts` (a); `build/round.ts` (`NOTHING_COMMITTED`) (b). | M | faculty-visible |

**From the tenth round's review** (`manifest-app-spare`, 2026-10-13, the second coordinated run's W6; a fresh read-only reviewer
over `38f6f1b..3ba0cab`; its dated entry, below).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From W4, contract 1.9.0's adoption** (`manifest-app-190`, 2026-10-14, the second coordinated run; its dated entry, below, and
[`research/2026-10-14-contract-190-adoption.md`](./research/2026-10-14-contract-190-adoption.md)).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From W7, owners told once when their app runs one copy short** (`manifest-app-w7`, 2026-10-14, the second coordinated run; its
dated entry, below, and the addendum to [`research/2026-10-14-contract-190-adoption.md`](./research/2026-10-14-contract-190-adoption.md)).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m200 | W7's review, Minor 2 | **"One copy short" when two stopped**: a `large_course` or `public` app (three members) whose two members stop in one pass of the platform's set watcher, with replacing stopped, reads *"running one copy short"*. Count the members heard exiting since production was last healthy, and say *"two copies short"*. | `packages/server/src/keeping/happenings.ts` (`productionSet`), `keeping/words.ts` (`oneShort`), `web/src/words.ts`. | S | faculty-visible |
| m201 | W7's review, Minor 2 | **"It kept stopping" after one exit**: the platform also stops replacing when a replacement is refused before it starts (its `exit_stopped` Incident says *"replacing it was refused"*), after a single exit; our words say it *kept stopping* — W4's approved band and email (`3a94028`) and W7's alike. The keeper cannot read the Incident at `high`, and no event says which; FE-62's `cause` would not either. | `packages/server/src/keeping/words.ts` (`unreachable.stopped`, `oneShort`), `web/src/words.ts` (`downStopped`, `oneShort`). | S | faculty-visible |

**From F7 sitting 1, their agent's work on our server** (`manifest-app-f7-s1`, 2026-10-14, the second coordinated run; the plan's dated
entry, [`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md), and its dated entry below).

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From F7 sitting 2, their agents on the page** (`manifest-app-f7-s2`, 2026-10-14, the second coordinated run; the record: the plan's
dated entry *Sitting 2*, [`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md))

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m211 | F7 s2's review, Minor 1 | **The agent's page says *"Building it now."* from history's *"no end"* alone**: BF-M1 holds the chip and the line to `getBuild`, but the page words a `building` act as the design's §5b does, so a build whose end our watch missed reads *"Building it now."* for good, and the page does not read again while open. Ask `getBuild` for its `building` acts (as `useTheirWork` does) and word one not `running` in the past (new words, e.g. *"Started building it."*). **For Rich, on the plan:** the design's own words. | `packages/web/src/screens/agents/their-work.ts` (`actWords`), `agent.tsx`. | S | faculty-visible |

**From F7 sitting 3, the presets and the powers line** (`manifest-app-f7-s3`, 2026-10-14, the third coordinated run; the record: the
plan's dated entry *Sitting 3*, [`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md))

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m224 | F7 s3's review, declined 7 | ***Choose for yourself*'s eleven boxes are drawn at the presets' own level**, the same cards in the same grid, not visibly under the choice that shows them (they fit at 375). For Rich's click; an indent or a rule would say they belong to it. | `packages/web/src/screens/agents/agents.tsx`. | S | faculty-visible |

**From W5B's walk on 7100** (`manifest-app-walk2`, 2026-10-15, the third coordinated run; the record: the dated entry *W5B*, below)

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|

**From 1100, contract 1.10.0 adopted** (`manifest-app-1100`, 2026-10-15, the third coordinated run; its dated entry, below, and
[`research/2026-10-15-contract-1100-adoption.md`](./research/2026-10-15-contract-1100-adoption.md), whose *Proposed for Rich* has the words)

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m282 | 1100's Step 0; **narrowed by MIN12** | **While a test with everyone at once is on trying-out, nothing on its tab says so.** The run's own deploys reading as the person's attempts (*"The last attempt: Under way"* for their seconds, and *"Didn't start"* — lasting past the run and pointing at their version — when production's shape could not start) is **fixed by MIN12** (`3efeff0`, at `manifest-coord6`'s ruling (b), decision 20: the tab reads the app's runs when something there could be an attempt, and an instance a deploy made inside a run's window is never one). **Left: a sentence saying a test is running there, and that nothing new can go on it until it ends** — new words, Rich's (MIN12's dated entry proposes one). | `packages/web/src/screens/preview/preview.tsx` (the trying-out tab's facts). | S | faculty-visible |

**From M280, the load rehearsal's press** (`manifest-app-spare2`, 2026-10-16, the third coordinated run; its dated entry, below, and
[`plans/2026-10-16-m280-the-load-rehearsal.md`](./plans/2026-10-16-m280-the-load-rehearsal.md), whose *Proposed for Rich* has the options)

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m284 | M280's Step 0, R4; its review's M3 | **A run that ended while no page held it is not read back**: after a reload a failed run reads as the offer, what it saw gone; and within the page a run that didn't keep up offers [Fix it] alone, so a false fail (a load the platform could not measure, production's shape that could not start) can only reopen the same fix until a reload or a new version. A decision: (a) as built, (b) read the newest run of the version back, [Fix it] and [Run the test] beside it (recommended), (c) [Fix it] alone. | `packages/web/src/screens/going-live/load-rehearsal.tsx` (`Held`, `looked`, the `failed` phase). | S | faculty-visible |
| m285 | M280's review, I1 | **A launched app whose audience was raised past its passed run reads *Needs you* with nothing to press**: the item stays blocking after launch, so every new version waits on a run; the Overview's *Waiting to reach your students* draws the row with no press (before M280: *Not yet* · *us, in minutes*, also none), and Going live draws no rows once live. `manifest-coord5`'s ruling: as built, rare (only an audience raised after launch). The press on that panel, as F5b draws the sign-off's: no new words, a `returnTo` for `LoadRehearsal`, the Overview's `?then=load-rehearsal`, panel tests and a walk (about an hour). | `packages/web/src/screens/overview/new-version.tsx` (the rows with `action: null`). | S | faculty-visible |

**From MIN12, the twelfth round** (`manifest-app-minors12`, 2026-10-16, the fourth coordinated run; its dated entry, below)

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m300 | MIN12's final suite (found) | **A test reads the assessment card's *"Every question needs an answer…"* before it is said.** *Held, and said why, while any question has no answer* reads it with `getByText` as soon as the fields appear, but since m155 the sentence is said only once our agent's suggestions are in (the test after it, *once suggestions are in…*, waits with `settle()` first). Under load it lost once in two whole-suite runs (58 ms, 21:22); the file alone 10/10 green across `898aeb3` and `e32ddb4`, and the round touched neither the card nor its test. **A tracked-defect candidate** (`manifest-coord6`'s decision 17: filed, not relaxed): wait for it (`findByText`, or `settle()` first), then run the file under load with the wait removed to see it red. | `packages/web/src/screens/going-live/assessment.test.tsx:937`. | S | tests-only |

**From the split** (`mani-split`, 2026-12-23; [`plans/2026-12-23-the-split.md`](./plans/2026-12-23-the-split.md)). Older than it, and left as it was

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m301 | The split's Task 4, its review | **Stop pressed at one moment still starts a build.** Before a build, the round waits for the project's stream to answer; a Stop during that wait is not looked at until `startBuild` has been sent. The round stops then, and nothing of the build is used | `packages/server/src/build/steps/build.ts`, between `streamReady` and `builds.start`: one more look at `live.stopped`, and a test | S | A build of the app nobody will use; the person sees *stopped*, correctly |
| m302 | pi in the platform's rooms, its trial on 7100 (2026-12-30) | **The words of a change are never shown in the conversation of a first build.** While a change is made and after it, the thread has *What you asked for* with the first request alone, and then two *Built* lines. Older than the rooms | `packages/web/src/screens/building/thread.tsx` draws no message of kind `asked`; it is kept, and only has to be drawn | S | The person cannot see what they asked for second |
| m303 | The same trial | **An open page does not say that its person has been signed out.** A restart of the platform ends every sign-in; the page went on offering *Carry on*. What that press does then was not tried | `packages/web/src/screens/building/building.tsx`: read `/v1/me` again when the platform comes back | S | A press that may fail with nothing said of why |
| m304 | pi in the platform's rooms, the re-review of its last fixes | **Work already paid for may be asked for again by our own try**, when three things meet: a wait for a model, a room's door that said nothing in the whole leg, and a passing fault as the work is saved. Bounded by the session's cap | `packages/server/src/build/round/room-waits.ts`, `passes`: clear `unanswered` once pi's prompt has settled | S | At worst the rest of one cap |
| m305 | The whole-branch review of the same | **A room too large, with a save we do not know of, is a dead end** until the platform removes it, after 30 days: each Carry on meets the same refusal | `packages/server/src/builders/pi/leg.ts`: comparing the app's head with the one we last knew would settle some cases | M | Very rare; Stop and a new conversation is the way out |
| m306 | The same review | **Two passing faults that take turns begin the hour anew each time**, so such a wait for a room has no end. `pressed` stays true through a question, too, and does no harm | `packages/server/src/build/round/room-waits.ts`, `passes` | S | A person may go on waiting for a fault of ours |
| m307 | The review of the platform's client | **Neither socket of a room has a ping**, so a connection that dies without a word is noticed only by the limits on quiet (10 minutes), or never, for the door's count | `packages/server/src/platform/rooms.ts` | S | A wait of up to 10 minutes, once |
| m308 | The trial of pi in the platform's rooms, two at once (2026-12-30) | **A change asked for after a restart of our server stands still**, with a bare *Carry on* and no word of why. A page that watches a round hands a token over by itself; one that waits for a plan does not. Older than the rooms | `packages/server/src/api/plan.ts:668-672` starts nothing and says nothing; `packages/web/src/screens/plan/plan.tsx:487-493` | S | A press that nobody asked them for |
| m309 | The same trial | **Nine questions over six screens for one small app** (an office-hours sign-up), and its plan says *"about 400 students"*, a number that nobody gave | the intake agents and the plan's prompt, `packages/server/src/agents/` | M | An instructor is asked too much, and reads something untrue about their class |

**Not here:** the focus ring at 375 on the folded rail (ORIENTATION's *Open for Rich*). It is being looked at on its own.

**From the mock-ups** (2026-12-31 and 2027-01-01, the branch `three-designs`; [`plans/2026-12-31-three-designs.md`](./plans/2026-12-31-three-designs.md)).
The first two are older than it

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m311 | The mock-ups' walk, its `axe` | **The steps still to come on the building page are too faint to read**: they are drawn at an opacity of 0.35. That is under the contrast that accessibility asks for. The walk names it as known | `packages/ui/src/components.css`, `.mf-step--next`. The design system is ours, so a colour for it is too; the circle may stay faint | S | Whoever reads with difficulty cannot read what comes next |
| m312 | Task 10's review | **[Not now] pressed as a later change is being saved leaves `docs/plan.md` saying that it was agreed.** The change is set aside and nothing is built, but the commit has landed by then | `packages/server/src/api/plan.ts`, `agreeing`, after `commitPlan`: put the file back, or say in it that the change was set aside | M | The next change is planned from an agreement that nobody kept |
| m313 | Tasks 2 and 3's reviews | **Some honest pages lose a little as we make them safe**: `<math>` with all in it, a table's old `width`, `align` and `border`, pictures by `image-set`, and a media rule with a space in it, `( hover:hover)`, which is then broken | `packages/server/src/draw/allowed.ts`, `clean-css.ts` | S | A mock-up may look slightly less than what was drawn. None of the real ones so far had any of these |
| m314 | Task 2's review | **The slowest hostile page of 1 MiB holds our server up for 0.6 s** while it is made safe | `packages/server/src/draw/clean.ts`: in a worker | M | Everybody's page waits that long, once for each such page |
| m315 | Task 4's review | **Three commands that are stuck side by side count as three in a row**, and that design is then given up in this asking | `packages/server/src/draw/kit/moves.mjs`, `watched` | S | A design is asked for once more than it need be |
| m316 | Task 4's review | **Our record of a design that is too large says that its pages were not there**, so whoever reads it looks for the wrong fault. pi is told the right one | `packages/server/src/draw/whole.ts`, `why` | S | Us alone |
| m317 | Task 6's review | **Two windows, and the box *Anything in mind for how it looks?***: what is typed in one is not seen in the other, and what is sent last stands | `packages/web/src/screens/name-it/name-it.tsx` | S | Rare; they can say it again at the mock-ups |
| m318 | Tasks 3 and 4, whole runs | **A test of pi's fails now and then when the machine is busy**, *as pi only words a sentence, …*, and passes alone. Older than the mock-ups, by its files | `packages/server/src/builders/pi/pi-room.test.ts` | S | A red run that says nothing |
| m320 | The whole-branch review | **A mock-up chosen, and then built by our older builder without a word.** When the build's session does not offer pi's model, the older builder takes the work, and it is given no design. **Rich's words are wanted**: what we say then | `packages/server/src/build/round/job.ts`, where the design is given to a builder that takes one; the building page | M | Somebody chose a design, and the app does not look like it |
| m321 | Task 12's report, and the review | **What we record that the mock-ups cost is a little low after an early choice**: their session is ended before what its last answers cost has landed. **Seen without an early choice too** (2027-01-01): all three had been ready for 53 s, and our row says 2.2277 USD where the platform says 2.2497 | `packages/server/src/draw/money.ts`, `close`, which waits for nothing once it was stopped; `draw/came-to.ts` | S | Our records alone: nobody pays for it, and their choice does not wait |
| m322 | The whole-branch review | ***"We couldn't draw the mock-ups just now."* is said of two things that do not change by waiting**: no session offers a model that pi may use, and the 8 USD are spent with nothing drawn. [Try again] is no longer offered for either (`isFinal`), and [Build it without them] is. **Rich's words are wanted** for both | `packages/web/src/screens/mockups/model.ts`, `failedWords`; `isFinal` in `packages/server/src/draw/money.ts` | S | They may come back later for mock-ups that will not come. And should a model be offered again after all, nobody is offered to try |
| m323 | The re-review | **Five minutes for our components to be installed in a drawing's room is a clock, and no sign**: npm prints nothing until its end, so a slow mirror is ended and begun again. Each second time in a row is counted, and its room given up with what npm had fetched | `packages/server/src/draw/in-room.ts`, `INSTALL` | S | With a very slow mirror the mock-ups fail after 8 such times, with nothing paid. Until then the page says that we wait or that we draw, and after it [Try again] is there |

**From the three apps of the mock-ups' plan, Task 13** (2027-01-01, on 7100 with a real model; `plans/2026-12-31-three-designs.md`,
*What executing this plan found*). These are faults of our product, and not of the apps. Each was met in use, and then its place was
found by reading the code at `9380913`. None is mended. m324 and m333 to m335 are about what a model answers, so a mend has to be
tried with one.

| ID | From | The minor | Where it is today | Size | Affects |
|---|---|---|---|---|---|
| m324 | The creek | **The first thing a person meets may be a refusal.** Three ordinary sentences, and after 22 s *"We couldn't read that just now."* Our own rule refused the model's answer twice: what it quoted for who the app is for was not, word for word, in what they wrote. Nothing was wrong with what they wrote | `packages/server/src/agents/understanding.ts`, `checkedAgainst`, the last rule (*the guess is not from their words*): the whole reading is thrown away for this one guess, which could be left out | S | Everybody's first minute. [Carry on] worked |
| m325 | The creek | **That notice, and its [Try again], are gone once the page is opened anew.** It then shows their words and [Carry on], and nothing says that it had failed | `packages/web/src/screens/describe/describe.tsx`, `notice`: kept by the page alone; the server tells the refusal once, on the stream | S | Somebody who comes back does not know what happened |
| m326 | The creek | **A mock-up drawn again looks like the one it came from.** The card shows three small pages, and what was asked for was on the fourth. Nothing on the card says what changed | `packages/web/src/screens/mockups/model.ts`, `smallOf` (the first three); `three.tsx`, `Ready`, which does not show `words`, though the page is sent them. Words for it would be Rich's | S | They cannot see that we did what they asked |
| m327 | The creek | ***Choose for me* still opens the one drawn before the change**, which the page itself marks as older than the plan | `packages/server/src/api/mockups-state.ts`, `pick`: always the one of the first three that `ideas.json` named, `old` or not | S | We advise a mock-up that lacks what they just asked for |
| m328 | All three apps | **How far a drawing is stands still at its end.** All pages are counted once their files are there; then pi looks at them and mends them, and nothing moves: about two minutes for the three, in each app, and almost five for the one drawn again | `packages/server/src/draw/kit/written.mjs` counts the pages written; `packages/web/src/words.ts`, `pagesDrawn`. A word for *looking them over* would be Rich's | S | *"Four of four pages"* for five minutes looks stuck |
| m329 | The creek and the trial day | **What an app has cost is said too low.** The building page says *"$0 so far"* as the build begins and *"$1.56 so far"* at its end, when the app had cost 4.16 with its plan and mock-ups. For the trial day it counted 2.68 of 4.93. What is *left this month* is right | `packages/server/src/build/session.ts`, `refreshCost`: it adds up the sessions of the build's runs alone, and not the drawing's or the plan's | S | They believe that an app costs about half of what it does, or less |
| m330 | All three apps | ***"Working, a few minutes"* and *"A few minutes. You can leave"* for builds of 13 to 21 minutes.** The line of what we do changed every 1 to 5 minutes, and was good to read | `packages/web/src/words.ts`, `building.chip.working` and `building.leave`. **Rich's words are wanted** | S | A wait that is not said as it is |
| m331 | The creek and the trial day | **After one is chosen and the app is built, we still say that `one`, `two` and `three` are to come**, in what the page is sent. Nothing on the screen shows it | `packages/server/src/draw/left.ts`, `comingOf`: the others' rows are dropped at the choice, so they count as not yet drawn; `api/mockups-state.ts` sends it | S | Us alone, until something reads `coming` or `expected` |
| m332 | Jazz | **A mock-up may lack what somebody needs most, and nothing of ours notices.** One of the three gave the instructor no way to do their main job. The page only asks them to look | `packages/server/src/draw/whole.ts` sees that each page is there, and not what is on it; `draw/kit/draw.md` does not ask pi to go through the list before it stops | M | They choose between designs that do not do the same. pi built it here all the same, from the plan |
| m333 | Jazz | **One of the three went near what they had asked us not to do**, and was all in the university's blue, where they had asked for strong colour | `packages/server/src/draw/kit/ideas.md`, step 5: the first design has the university's look *"unless the instructor's words rule that out"*, and wanting another was not read as ruling it out | S | One choice of three is lost |
| m334 | All three apps | **The plan does not say what they must do before the app is any use**, such as typing in all that it is to show | `packages/server/src/agents/plan.ts`, `planIs`: none of the five parts asks for it | S | They find out once it is built |
| m335 | All three apps | **Where their words leave something open, or can be read in two ways, we do not always ask, nor say what we took**, and the builder decides. What it decided is not listed for them at the end, and *Things we assumed* is written before the build, *"usually three or fewer"* | `packages/server/src/agents/understanding.ts` and `stories.ts` (the questions and the list); `plan.ts`, `ASSUMED_FEW`; for the end of a build there is nothing | M | The app may do another thing than they meant, and nobody told them. m309 is its other side: too many questions |
| m336 | All three apps | **A new draft is empty, and we offer no made-up content to try it with.** What an app does with last week's entries cannot be seen on its first day | Nothing of ours does it: `packages/web/src/screens/preview/` offers people to try it as, and nothing made up to see | L | They cannot see whether a part that they asked for works |
| m337 | The trial day | **The list has three headings only**: students, you, and when things go wrong. In an app with four other kinds of people, what the judges do stood under *What you can do* | `packages/server/src/agents/stories.ts`, the three headings, which are Rich's words, and `packages/web/src/words.ts` | M | It reads as if the instructor does what others do |
| m338 | The last checks before the merge | **The walk's pictures leave a mock-up white when it is off the screen.** The pictures only: on the screen it is there | `scripts/walk/page.ts`, `shot`: `captureBeyondViewport` takes the whole page, and Chrome does not paint a frame outside the window. Tried, and it works: make the window as tall as the page, wait 1.5 s, then take it | S | Whoever reads the pictures takes it for a fault |
| m339 | The three apps | **An app that must know each person may ask the instructor for UBC's own number for them (the PUID)**, which a teacher does not have at hand. Nothing in the plan warns of it, and we give the builder no better way | The blueprint's guide says to know people by it (manifest, `blueprints/node-ts-mongo/agents/AGENTS.md`), and our brief speaks of it for the instructor alone (`packages/server/src/builders/pi/briefing.ts`, `who`); `packages/server/src/agents/plan.ts` says nothing of it. A better way, by email for one, needs thought | M | They are asked for something that they cannot give |
| m340 | The trial day | **A time was broken over two lines** in a narrow box of a mock-up, *11:00* as two halves | `packages/server/src/draw/kit/`: `freeze.mjs` names for pi a box that hides part of itself (`hides.mjs`), and not a word or a number that is broken; pi looked at the picture, and let it pass | S | One mock-up looks careless |

## Already fixed

| From | The minor | Fixed in |
|---|---|---|
| F2, sitting 6 review and *After F2* item 2 | The input limits are not said | `401b124` |
| F2, item 3 | A silent, disabled *Make it* when an address could not be checked | `248381e` |
| F2, item 4 | `/plan/agree` carries no version | `5bf7544` |
| F2, item 5 | Two windows making one conversation's project | `7ec6a82` |
| F2, item 6 | Vancouver's midnight on the two changeover nights | `f2d27ad` |
| F2, item 7 | The intake key comment said a retry reused the key | `7d623f9` |
| F2, item 8 (carried into F3) | The fallback for a state not drawn showed no reference | `4fefd9b` (F3 sitting 6: `STATE_NOT_DRAWN`, reported) |
| F3 sitting 7, review (ledger 217) | No *Stop* while the round could not reach something | `2e15d36` (F4 sitting 7's I1: *Stop here* on every holding card) |
| F3 sitting 7 (ledger 248) | The lead's line cut mid-word at 120 characters | `c83f33a` |
| F4 sitting 7, M1 | A deploy cut by our 120 s said as not done, though it may land | `2ed58c9` (*Trying out*), `74c8a85` (*Going live*), `39ed744` (the give-up re-reads the Preview) |
| F4 sitting 7, M2 | *[What went wrong]* fed by `incidents[0]` | `2ed58c9` |
| F4 sitting 7, M4 | No way back to the offer after an ending | `2ed58c9`, `74c8a85` |
| F4 sitting 7, M10 | The needs switch had no exhaustive default | `2009fba` (a `never` check, and a generic card) |
| F5 sitting 2, review (ledger 43) | ORIENTATION's code map said a round waits five minutes | `59d1de4` |
| F5 sitting 3, review (ledger 113) | `launchedAt` read once per slug, so a launch elsewhere went unheard | `2788bde`, `154a227` (m45 is its remaining edge) |
| F5 sitting 5, *Seen at 375, not changed* | The landed address broke at the slug's hyphen | `ef1dd6b` (`LiveAddress`, at Rich's word) |
| F5 sitting 6 (first half), own review M2 (ledger 315) | A failed dry run's instance read *"It never answered"* before a launch | `1c1be77` (`asServed`: before a launch only an answering instance is there) |
| **m1**: F5 sitting 3, review (ledger 117) | The Overview's address list named *"Its three addresses"* whatever the rows drawn | `2b9c3e1` (*"Its addresses"*; no list when no row), `13e6e17` (`read-only.ts` waits for the Overview, not the list) |
| **m2**: F5 sitting 3, review (ledger 115) | *Going live*'s set-apart list unnamed; either list drawn empty | `7345e0c` (one list, named by its heading; code review apart by its row) |
| **m3**: F5 sitting 3, review (ledger 114) | *Going live*'s headings: the `h1`, the clocks' `h3`, then the short jobs' `h2` | `c5bae5a` (ClockItem's `level`, ours; the clocks at `h2`) |
| **m4**: F5 sitting 4, review (ledger 187) | The focus lost after a failed press on *Talk it through* and *Ask for a change* | `09c45da` (`useFocusBack`, `change/press.ts`), `92002fa` (only when the focus was lost; the review's I1) |
| **m14**: F3 sitting 7, review (ledger 214) | A secret answered after a refused token sent with that token | `ba7e529` (the token store's alone) |
| **m19**: F3 sitting 7, review (ledger 245) | `SOURCE_GIT_FAILED` never retried | `d4ea05b` (a read asked once more, never a write) |
| **m63**: `manifest-app-47`'s walk control (`1b82119`) | An app's name with a word that cannot break runs out of the rail, the title, the card | `ecbbec5` (`overflow-wrap: anywhere`, at source) |
| **m26**: F3 sitting 7, review (ledger 211) | The dependency guard did not hold `peerDependencies` or `bundleDependencies` | `f562774` |
| **m30**: F4a sitting 1, deferred (ledger 95) | The platform's fetch raised the *not open* signal for a read too (a `getMe` answering it would loop) | `b192e82` (a change only) |
| **m33**: F5 sitting 2, review (ledger 41) | `"error": null` in a chunk read as an error | `8448a7d` |
| **m34**: F5 sitting 6 (first half), own review M4 (ledger 317) | A `null` body with a trailing newline, or one unclosed `data: null`, read as unreachable, not FE-34's refusal | `967cceb` |
| **m44**: F5 sitting 6 (first half), whole-branch review M3' (ledger 280) | Our deadline recognised only as `TimeoutError` | `ab7b71b` (`AbortError` too) |
| **m47**: F4a sitting 1, deferred (ledger 94) | No *"any other refusal raises nothing"* case for the platform's fetch | `98616ea` |
| **m48**: F5 sitting 3, review (ledger 119) | `going-live.test` never restored `document.visibilityState`; nothing tested that `hidden` reads nothing | `eabbc5e`, `c1412af` (the restore asserted in its own test: the review) |
| **m50**: F5 sitting 4, review (ledger 185) | An `apps.test` title said *refused first* and asserted `404` | `c4064a3` |
| **m51**: F5 sitting 4, review (ledger 186) | *Talk it through* had no test for a failed `mintToken` or an ended session | `68fabd5` |
| **m52**: F5 sitting 6 (first half), own review M7 (ledger 320) | One `Idempotency-Key` per dry-run press not pinned | `5d17915` |
| **m53**: F5 sitting 6 (first half), own review M6 (ledger 319) | `check-going-live.sh`'s check 2 did not say what it leaves to `round.test.ts` | `73fc63d` |
| **m65**: F6's whole-branch review, M2 | A history gap drawn one line too high when its end is a line | `a947482` |
| **m66**: F6's whole-branch review, M3 | A watch token minted for a failed hand-over left alive | `1540110`, `aebba1c` (our server asked once; revoked unless it kept it: the review); accepted by Rich, 2026-10-03 |
| **m71**: F6's whole-branch review, M8 | `close-out.sh`'s `watchers()` matched a sibling worktree's server | `6d49ae9` |
| **m72**: `manifest-app-minors`' walk, 2026-10-02 | `read-only.ts` red on *"the walk wrote nothing"* (the shell's watch mint) | `bbc7141` (37/38 before, 38/38 after) |
| **m74**: `manifest-app-verify`'s self-test run | The self-test's bare Chrome pid lost under `FORCE_COLOR` (52/53, a Chrome left) | `5611b11` (53/53 under `FORCE_COLOR=1`) |
| **m77**: F6b sitting 2's review, M1 | `LineView.holder.by` and `RoundView.stopped` carried a name and no id | `9502d7c` (F6b sitting 3, at Rich's word; moved here 2026-10-03) |
| **m78**: F6b sitting 2's review, M2 | *"Stopped by Someone."*: Stop never remembered who pressed it | `b53743f` |
| **m79**: F6b sitting 2's review, M3 | One removal that threw ended nobody after it, and nobody retried | `4bd2ab3`, `ea61389` (each its own; retried from a list of its own, never kept as a member: the review's Important 1) |
| **m80**: F6b sitting 2's review, M4 | An empty members read would end everyone's work | `de20d61` (ignored) |
| **m85**: F6b sitting 2's review, M9 | A removal setting aside a first plan was untested | `840a453` |
| **m87**: F6b sitting 3's review, M1 | `?then=people` stayed in the address | `daa57d2` |
| **m95**: F6b sitting 3's review, M10 | `MEMBER_USER_NOT_FOUND`'s hostname in plain prose | `2f5228b` (mono; no word changed) |
| **m96**: F6b sitting 3's review, M12 | `TOKEN_MISSING` would mint and hand over for another's conversation | `07203e4` |
| **m100**: F6b sitting 4's review, M4 | A new-detail stop kept an earlier try's note | `1d24d29` |
| **m102**: F6b sitting 4's review, M8 | After the gate refused, the old reading offered the press again for a moment | `429c933`, `962a1d8` (nothing in the press's place until a reading lands: the review's Important 2) |
| **m110**: F6b sitting 5's review, Minor 5 | *Done* on the key's card moved the focus to an empty status | `b319882` (the section's heading); accepted by Rich, 2026-10-03 |
| **m113**: F6b sitting 5's review, Minor 8 | `?then=agents` stayed in the address | `87e5c5b` |
| **m115**: F6b sitting 5's review, Minor 10 | The mint test's *"(yours)"* comment, never asserted | `9e0a3df` |
| **m116**: F6b sitting 5's review, Minor 11 | *What may it do?* and *How long should it last?* heard twice | `1ed1f02` (`Choice`'s `labelledBy`, ours) |
| **m118**: F6b sitting 5's review, Minor 13 | `q.didntSay[action]` read without `Object.hasOwn` | `1f91fe3` |
| The review's M2 (F6b sitting 5), **m121** | A question's band line outlives its agent (a helper's revoke, a removal) | the platform's `0d5a743` (FE-52: `pending_action.expired` on a revoke, a removal, a switch-off), read by `questionsOf` since sitting 5; held by `d6037d8` |
| The platform's Task 13, met mid-sitting, **m127** | Our Token fixtures named the mock's person as every token's maker | `5e656e4` |
| **m126**: the 1.6.0 adoption | A start refused for the month said the allowance from a cached budget read, and the round made a spent month the session's checkpoint | `8743428` (the platform's `error.limit`) |
| **m122**: F6b sitting 6's review, M3 | A member's word claimed a token id: its *watch* half (an outside token noted under *Our agents*) | `44793b5`, `1b12316` (the secret must name the id; its *agents* half: `5e656e4`) |
| **m83**: F6b sitting 2's review, M7 | A conversation's token id handed over unchecked against its secret | `0168092` (an absent id is still not read from the secret: its entry); accepted by Rich, 2026-10-03 |
| **m18**: F3 sitting 7, review (ledger 213) | The cost line at *built* stale: nothing read it after the round | `2763335` (m36's lag stays) |
| **m37**: F5 sitting 2, review (ledger 42) | The model's `fetch` taken when the model was made | `b9ddb64` |
| **m15**: F5 sitting 6 (first half), whole-branch review (ledger 302) | *Trying out*'s never-answered facts named the failed attempt as serving | `74f6097` |
| **m42**: F5 sitting 5, review M7 (ledger 242) | A failed `listInstances` at the press reported as `getLaunchReadiness` | `2a70baf` |
| **m93**: F6b sitting 3's review, M7 | People never read its list again after a refusal that meant it moved | `68413d6` |
| **m49**: F5 sitting 4, review (ledger 184) | `students.test`'s *nothing sent* heard only `fetch` | `e0a029d` |
| **m86**: F6b sitting 2's review, M10 | A stale comment, `STOPPED_FROM` twice, `endWork`'s unread boolean, `MOMENT` stricter than the contract | `03d5098` |
| **m17**: F5 sitting 3, review (ledger 116) | A failed quiet re-read replaced *Going live*'s good page and filed a report at every tab switch | `0a874e9`; accepted by Rich, 2026-10-03 |
| **m31**: F5 sitting 2, review (ledger 37) | A refusal whose body stalled was said as a stall | `52591d8` |
| **m32**: F5 sitting 2, review (ledger 40) | A 2xx with no body waited out the first-word deadline | `460ccc8` |
| **m10**: F5 sitting 5, review M2 (ledger 240) | *"You're signed in again."* said again after a gate refusal | `8daf66c` (the Overview's panel too) |
| **m38**: F5 sitting 2, review (ledger 44) | `TraceEntry.received` read back as required, which older rows lack | `bf7b6d5` |
| **m39**: F5 sitting 2, review (ledger 45) | `received.chars` said *characters* and counts UTF-16 code units | `8f82e42` (said so) |
| **m29**: F4a sitting 1, deferred (ledger 93) | The expired card drawn twice in `app.tsx` | `fa79b46` |
| **m27**: F3 sitting 7, review (ledger 218); F4 sitting 7, M9 (ledger 717) | A guard's reason echoing a key-shaped path ended the leg `INTERNAL` | `e5c3631` (the traced reason redacted) |
| **m5**: F2, *After F2: the deferred Minors* | The window-behind notice had space beneath its one line | `f68ab80` (a card's last line keeps no margin) |
| **m6**: F2, the same entry | At 375 a support reference in a field's message broke at its hyphen | `040c623` (`ReferenceLine`, kept whole) |
| **m9**: F5 sitting 6 (first half), whole-branch review M5' (ledger 283) | *"Nothing counting yet"* beside *"We can't tell right now"* | `42f4458` (`ProgressBar`'s words given as nothing say nothing) |
| **m13**: F4a sitting 1, deferred (ledger 91) | `useKeeps` drew loading again for `getMe` read again with the same answer | `5e6cca9` (keyed on the person; it still asks again) |
| **m28**: F4 sitting 7, M7 (ledger 715) | Their words marked noted when `docs/plan.md` no longer read back | `8512385` |
| **m35**: F5 sitting 2, review (ledger 38) | A stream broken mid-answer left no trace and forced no cost read | `2c3fdad` (`stalled: 'broken'`) |
| **m40**: F5 sitting 6 (first half), own review M5 (ledger 318) | The lead's view named no detail carried and never asked for | `7158a17` |
| **m43**: F5 sitting 5, review M9 (ledger 243) | The 2-s incident re-read was made after its page had gone | `51812e8` (each caller's live flag) |
| **m81**: The review's M5 (F6's race) | Two members reads out of order could put back someone taken off | `3b4e165` (reads numbered) |
| **m84**: The review's M8 | Someone taken off while their app was being made left it holding the app | `1b0e8d6` |
| **m94**: The review's M9 | Another's conversation while its app was made named nobody | `9e0fa5f` |
| **m108**: The review's Minor 3 | A replay holding a question and its answer emailed the question | `f130230` (held to the replay's report) |
| **m120**: F6b sitting 6's review, M1 (Rich: *"Yes, any member"*) | After launch, a helper was offered no sign-off ask | `6adc8cd` |
| **m129**: The faculty-ready adoption, part three (Rich's words) | *"Your agent"* for another member's agent, on the card and in the email | `937f99f` |
| **m132**: found 2026-10-03 (`manifest-app-5a`, after m129) | The band said *"your agent is asking something"* to every member, whoever made the agent | `0d9dc10` (Rich's words for m129) |
| **m69**, **m76**: F6's whole-branch review M6; F6b sitting 2's review I2 (Rich, 2026-10-03: *"A different email"*) | A switch-off, a deletion or a removal under a round emailed its person *"we need you"* | `2d2f887` (held a minute, then why it stopped, in Rich's words; a first build's its own), `ad1eb6b` (the review's fixes) |
| **m109**: F6b sitting 5's review, Minor 4 (Rich's words) | A helper's band offered **[Agents]** for what only an owner answers | `0c20ae2`, `1e505fd` |
| **m119**: F6b sitting 5's review, Minor 14 (Rich's words) | *"You said no, and it has been told."* overstated | `3c3a48f` |
| **m123**: F6b sitting 6's walk on 7100 (Rich: *"Re-ask once"*) | Machinery in a change plan's *Things we assumed* | `92b3ec1` |
| **m107**: F6b sitting 5's walk (ours, at Rich's *"Yes, its call"*) | *"You're signed in again."* stayed after a press that was not an answer | `0e42077` (its test in `0bf6d7c`) |
| **m112**: F6b sitting 5's review, Minor 7 (ours, the same) | *"Stops working <day>"* had no year | `0bf6d7c` |
| **m114**: F6b sitting 5's review, Minor 9 (ours, the same) | A role not known: the question's card said nothing of who answers | `f3fac3f`, `3066286` (the review: *"We can't tell right now whether you can answer this."*) |
| **m117**: F6b sitting 5's review, Minor 12 (ours, the same) | A refused clipboard said nothing on *Copy* | `02365a8` |
| **m11**: F5 sitting 4, review (ledger 182) | A failed sign-off read said *"We can't tell right now…"* with no reference | `9b31e00` (reported once as `getApproval`), `a54e88c` (the Overview's too) |
| **m12**: F4 sitting 7, M11 (ledger 719) | The *Interrupted* card filed a problem for a fix that never started | `eda591b` (`RoundView.forgotten`) |
| **m70**: F6's whole-branch review, M7 | The keeper started before our server held 7105 | `7cc841c` (on listen), `5b763d8` (a failed start said); its rounds' half is m133 |
| **m133**: the fifth round's review, I4 (Rich: *"Fix it"*) | An idle watcher refused 7105 marked the live server's rounds interrupted and started its line | `97d1ce4` (both in `onListen`, before the keeper: ours, within his ruling), `cadee0f` (the review: each its own `try`) |
| **m82**: F6's whole-branch review, M6 (Rich: *"Re-read on a stranger"*) | Someone added since our last read met 404 on their own new change | `170ea27` (`Keeper.readMembers` with the change's own token), `5a6fb10` (the review: never over a watch opened meanwhile) |
| **m67**, its first half: F6's whole-branch review, M4 (Rich: *"A minute after start"*) | The first *still waiting for you* scan an hour after each start | `1965e40`; its other half accepted (below) |
| **m46**: F3 sitting 7, review (ledger 215) (Rich: *"Interrupted card"*) | A page opened on a round needing a token renewed it and carried on by itself | `9559b1f`, `2f867b0` (the review: a press's hand-over is the renewal) |
| **m41**: F5 sitting 5, review M5 (ledger 241) | Five more minutes counted in ticks a hidden tab stretches; overlapping reads | `d41b8e6` (`readFor`, by the clock) |
| **m101**: F6b sitting 3's review, M7 | The landed moment lost to a quiet read that failed, and kept over a later version | `0bb0c8b` (m17's rule for the Overview; M4's give-way after a launch), `d4a6ef2` (the review: never to an older reading's); its rest is m136 |
| **m98**: F6b sitting 4's walk, 375 | The re-escalated panel's sign-off row outside any list, its *"you"* alone under the sentence | `8b83978` (Going live's list; an owner line that repeats its chip dropped), the walk at 375 |
| **m134**: F5b sitting 1, M2 (Task 2's **(S1: M2)**) | An app that signed people in, drafted, then stopped read *drafted, not sent*, never *"Not needed: it doesn't sign anyone in."* | `f191d2b` (no registration in force, never none on file) |
| **m136**: the sixth round's review, Minor 4 | *Waiting to reach your students* read nothing when the page was shown again, and its give-way said nothing to a screen reader | `25f045e` (a shown-again read; the facts' live region), `c1a0705` (the review: said only when a landed moment gives way; no gap of its own) |
| **m135**: F5b sitting 1, M7 | The change planner described an app it could not see, and the lead built part of it | `91793a6` (*"We don't know this part yet: it was never written down."*, ours), `155696d` (the review: who gets in too; kept on the next change) |
| **m99**: F6b sitting 4's walk (Rich, 23:31 PDT: *"Line only while the press works"*; at 22:55, on a wrong premise, *"Drop the press's line after launch"*) | Self-serve, the panel named the version on trying-out twice | `94350b3`, superseded in shape by `bd696e3` (the line only while the press works, where the facts are held) |
| **m73**: `manifest-app-verify`'s walk | A gap inside one day read *"between 29 September and 29 September"*, and the day's heading repeated after it | `f66eb11` (its times, the day once), `25bef8d` (the review: inside one minute, a moment) |
| **m106**: F6b sitting 4's review, M12 | The focus fell to the page when **[Leave it out]** became *"Starting that change…"*, and stayed there after a refusal | `6803954` |
| **m103**: F6b sitting 4's review, M9 (second half) | Undated, the facts said which version was newer | `72bcd99` (*"a different version"*, ours) |
| **m105**: F6b sitting 4's review, M11 | No Overview-level test of the held press across the Overview's re-read; [What went wrong] after a launch unasserted | `d096a5d` |
| **m143**: A1's review, Minor 1 (Rich, 2026-10-08 09:34: *"(b) Every part + names"*) | A change's plan held to C3 by its prompt alone, its planner now reading text full of names (`COURSE_CODE`, `server.js`); m123's re-ask checked only *Things we assumed* | `ac04877` (every part; a printed name like code; only what is new to a part) |
| **m137**: the seventh round's review, M4 | *Waiting to reach your students*, shown again, read its checklist but not the live address: a colleague's let-in meanwhile left *"Your students have the version from <old>"* and a press that would send it again | `b8e5dfa` (the panel's own reading reads `listEnvironments`; not read, its last word unless the Overview's is newer), `9392466` (the review: a newer one told to the Overview) |
| **m138**: the seventh round's review, M5 | A reading taken while a press worked named a colleague's later version, kept as the landing's `named`, so the landed moment never gave way to it | `5e887c8` (what the reading named as the press started; one candidate per reading), `9392466` (the review's I1: landed, the panel reads again, so a reading begun while the press worked is never drawn) |
| **m139**: the seventh round's review, M6 | A quiet re-read failing in part lost good facts: a date undated, a good sign-off row *"We can't tell"* with a report | `3012516` (a date read before kept, by its version; shown again, a decision read before for the same version kept, nothing reported; Going live too) |
| **m104**: F6b sitting 4's review, M10 (Rich, 2026-10-03, ~14:48 PDT: ask the platform, FE-54) | **[Leave it out]**'s own conversation said it needed a Manifest administrator's look: each commit's sensitive fields added up, an addition and its removal never cancelling | `9c18ac4` (FE-54's `sensitiveSinceApproved`, the newest commit's word), `89c5106` (A4's review, I1: the platform's null never reads *"straight to your students"*) |
| **m130**: the faculty-ready adoption, part three (Rich, 2026-10-03, ~12:45 PDT: ask it, FE-53) | A question from an agent made elsewhere stayed in the band, and in the email's time, after it had ended | `7d8542c` (the event's own `expiresAt`; whose agent by its `tokenMintedBy`) |
| **m131**: its review (Rich: FE-53 gives it its fix) | An expiry a member handed over could shorten another's question | `7d8542c` (no kept expiry read: `tokenEndsOf` gone) |
| **m144**: A1's acceptance, `check-keeping.sh` | A round still ending when its app was deleted failed `saveRun`'s foreign key, reported `INTERNAL` with a reference nobody saw | `fd76ed6` (its conversation gone: nothing saved, said, traced or reported), `a4b5d92` (the review: a move's trace too) |
| **m167**: A6's review, M5; A6's ruling (Rich, 2026-10-09, 11:24: *"yes"*, `6a4ae2a`) | `uid` and `eduPersonPrincipalName` share our words, so *[Take it out]*'s change could not say which; the attribute's name, kept on the conversation, never reached the planner | `4d944e1` (the planner and the lead are handed it, never shown: a name like code written into the plan is asked once more, m143's rule; no new words) |
| **m64**: F6's whole-branch review, M1 | `check-keeping.sh`'s check 1 would go red from 18 November 2026 (the mock's every token expires `2026-12-18T09:00Z`), and mock mode then revoked the token id it had just handed | `14eb891` (check 1 judged by the first answer's `until`, `EXPIRES_AT=` for its control; the page never revokes as old the id it just minted) |
| **m150**: A4's gates | A flake in *Going live*'s press test, under the whole suite's load alone | `580d25e` (the heading draws before the page's first read's effect runs: counted once the page has read) |
| **m151**: A5's review, M1; A8's review, M3 | The focus fell to the page after the assessment card's and the registration card's presses | `9678802` (`useFocusTo`, a keyed `useFocusBack`: a failure gives it back to its own button, only if lost; a draft drawn takes it to its first sentence; our agent's own failure takes none) |
| **m152**: A5's review, M2 | Someone our store did not keep as a member yet was answered `404` by what is kept, said as our agent failing, and their saves lost | `fc61b41` (our agent's request reads the members again with its token, m82's), `62d024a` (the card's first read refused `404` asks our agent), `5dd9135` (the review's I1: in StrictMode too) |
| **m153**: A5's review, M3; A5's ruling | A save that failed was lost | `cda0261` (kept to save again as they leave the field, at the next read, and when our agent answers, never over newer words), `5dd9135` (the review's Minor 4: nor over a newer save already made) |
| **m155**: A5's review, M5 | *"Every question needs an answer…"* shown while our agent was still reading, naming no field | `c0b9c4a` (said once suggestions are in, or will not come; each field still empty `aria-invalid` and described by it) |
| **m156**: A5's review, M6 | The steps tests did not show why a hand-back is told by day | `259b989` (a 3 pm send against the Office's noon stamp; an 8 pm send already the next day in UTC) |
| **m157**: A5's review, M7 | Our agent's token outlived its use: a day on *Agents*, and one minted for a `409` never used | `c781a6f` (revoked once its request answers), `5dd9135` (the review's I2: only once our server has answered, never when our deadline or the edge cut it) |
| **m158**: A5's review, M8 | Our agent read the newest commit, not the one the draft was drawn from | `fc61b41` (the page hands `fromCommit`; `Source.tree` at a ref), `a22c164` (the review's Minor 8: one that is not a commit's id, or one no longer found, reads the newest) |
| **m159**: A5's review, M9 | One bad item sank the whole suggestion | `17ad9f5` (no `maxLength` in the schema the model writes to; an answer past 2,000 characters dropped alone), `fc61b41` (a section's facts clipped to 40, one over 500 characters dropped) |
| **m160**: A5's review, M10 | In development (StrictMode), two first reads raced and the second said *failed* | `be5c376` (A8's 7100 walk; found already fixed by the ninth round, its test red under a control) |
| **m161**: A5's review, set aside; A5's ruling | Our agent could read a committed `.env` | `fc61b41`, `a22c164` (the review's Minor 7: every `.env*`, a key or keystore, `.npmrc`, `.netrc`, `.pgpass`, and anything named like credentials, secrets or a service account) |
| **m162**: A5, Task 5's ruling | A suggestion holding a camelCase brand, or an email address ending like a file, was dropped | `17ad9f5`, `a22c164` (the review's Minor 9: *macOS*, *myUBC*) |
| **m163**: A5's walk; sitting 2's review | The assessment's card said *"…you answer the rest."* while with the Manifest team or UBC | `8b2feca` (only while something is theirs to start, or to check and send) |
| **m164**: A5's acceptance | `check-keeping.sh`'s check 2 read an answer served in the fall's millisecond as its first miss | `d246673` (the first look that missed; check 5's, the first that answered) |
| **m165**: A6's review, M1 | A failed quiet re-read cleared a stale verdict, and a draft just called changed was offered to send | `4f952bf` (the reading before's word kept for the same step's same draft), `7c18b0e` (the review's Minor 6: only its *changed*; *drafted before approval* is this reading's) |
| **m166**: A6's review, M4 | The fresh-draft rule lost words: run out and drafted again; handed back by the team to UBC's questions | `c17b97b` (the kind's own words, with check and send; a hand-back told by the Vancouver day) |
| **m169**: A6's review, M7 | A second *[Take it out]* reopened a finished change for the same attribute for ever | `f11c2fa` (a built change left out of the lookup) |
| **m170**: A6's review, M9 | `taking` was one flag: both buttons said they were opening | `9678802`, `a9d7b0e` (the review's Minor 3: the other waits, disabled) |
| **m175**: A7, Task 14's D14.2 | The detail card read production's registration on load and after its press only | `1770b61` (read again every minute while the card waits, a failed read keeping it), `59717ba` (the review's Minor 5: never over a press's newer reading) |
| **m180**: A7's review, m8 | Two apostrophes on one card | `1e95652` (curly, as F5b's wait lines and the chips) |
| **m181**: A7's review, m11; A8's review, M7 | Five `LAUNCH_*` refusals from the detail card's press said as *"We couldn't send it…"*, with a *Try again* that failed the same way | `1770b61` (F5b's `READ_AGAIN` words, and its stale draft's) |
| **m182**: A7's review, m13 | The band read each app's whole history three times | `84e73eb` |
| **m184**: A8's review, M6 | An assessment drafted with nothing on trying-out was never told stale | `4f952bf` (held against `getSpec`'s commit, the contract's `fromCommit` then) |
| **m185**: A8's review, M8 | One act, two working words | `1e95652` (*"Sending it to the Manifest team…"*) |
| **m186**: A8's review, M9 | A test pinned a case the platform cannot make | `259b989` (production's alone: the platform's `piaItem` answers an approved assessment met) |
| **m140**: A1, reading the round beside the plan | The round's own "no model" was said as an administrator's wait | `384fc86` (its own refusal, `BUILD_MODEL_NONE`: *"Waiting on Manifest"*, A1's kind of words) |
| **m145**: A4, Task 15's scope | The owners' email said the action alone, while the card named who or which version | `a1e46f0`, `41eb210` (the card's words from the event's `object`; a version undated, the watch reading no release; never *new*) |
| **m154**: A5's review, M4 | A spent month, or no model, read as a fault on the assessment's card | `6e57baa`, `40b131a` (whose month and when it resets, or A1's sentence, for our own refusals alone; no report, no *Try again*) |
| **m168**: A6's review, M6 | An attribute flagged unused when Manifest read only part of the app was said as fact | `f883f9b`, `41eb210` (*"If you’re not sure, leave it in."*) |
| **m171**: A6's review, M8 | The hand-back email did not say which registration | `27fca13` |
| **m173**: A7, Task 14's D14.3 | The line's holder waiting on the Manifest team or UBC was said as waiting for its person | `c4ac4da` (`LineView.holder.waitingOn`) |
| **m174**: A7, Task 14's D14.5 | F6's identity email after a launch pointed to Going live | `27fca13`, `41eb210` (`changeAskedOf`: a change's answer said as the change's, linked to the Overview) |
| **m176**: A7's review, I6 | A change handed back was told to owners alone, linked to the Overview | `27fca13` (`handedBackEmails`: to whose work waits on the detail, linked to it) |
| **m179**: A7's review, m7 | `freshOf` saw only details added | `bd90b22` (`alsoOf`: a drop or a move named on the card before it is sent) |
| **m24**: F4 sitting 7, M5 | The line's words and link were the person's though the line is the app's | `842a403` (F6b Task 7: the holder named by its own person, *"Sam is working on it…"*, readable by every member; found already fixed by the eleventh round) |
| **m205**: F7 s1's review, Minor 1 | A deploy that failed, then answered, kept the failure's time | `aa14af9` (put on at the instance that answered; the two-acts reading is Rich's, on the plan) |
| **m206**: F7 s1's review, Minor 2 | A gap in our watch did not reset the runs | `aa14af9` (`keeping.gap` clears every place's run) |
| **m207**: F7 s1's review, Minor 3 | An agent's maker was taken from any entry | `aa14af9` (its name and maker only from an entry naming that token) |
| **m208**: F7 s1's review, Minor 4 | A question's object passed on whole, a PUID or an id among it | `aa14af9` (narrowed to what the card reads) |
| **m209**: F7 s1's review, Minor 5 | A question from before FE-53 kept `expiresAt: null` on its act | `aa14af9` (a day from when it was heard, as the band's) |
| **m210**: F7 s1's review, Minor 6 | Ordering by comparing times | `aa14af9` (history's own order) |
| **m212**: F7 s2's review, Minor 4 | One of our agents' ids typed into the address read as theirs | `51373c2` (`ours.minted` read when our server tells nothing of it: not found) |
| **m213**: F7 s2's review, Minor 5 | A login or an email in an agent page's sentence in body type | `51373c2` (`actSaid`; `Marked`, shared with the card) |
| **m214**: F7 s2's review, Minor 6 | *" (you) · Your agent"* with no name before it | `51373c2` (the reader's own name) |
| **m215**: F7 s2's review, Minor 7 | One slow `getBuild` held back every row and the line | `51373c2` (drawn as they answer; each build folded in as its read answers) |
| **m216**: F7 s2's review, Minor 8 | `refusalFrom` imported from another screen | `8074c73` (beside `OurRefusal`, `ours/api.ts`) |
| **m217**: F7 s2's review, Minor 9 | An upper-case token id read as not found | `51373c2` (lower-cased by the router) |
| **m218**: F7 s2's review, Minor 10 | No Conversations-level test of BF-M1's chip | `51373c2` |
| **m219**: F7 s2, found at FREE | An agent seen doing nothing was *"an agent"*, though *Agents* names its maker | `51373c2` (the members read, as *Agents* does, only when no event named the maker) |
| **m220**–**m223**: F7 s3's review | A refused mint's test pinned the name alone; the Q1 guard read one path; a shadowed `said`; a preset's row in `MINTABLE`'s order | `8074c73` (the choice and ticks asserted; every function's source read; `one`; a preset sent in its own order) |
| **m146**, **m147**, **m149**: A4's review | Releases read again at every read; an unknown role said as a helper; their cases untested | `8074c73` (days kept, read as the questions answer; the summary; tested, and `check-together.ts`'s question in 1.8.0's shape) |
| **m148**: A4's review, M5 | The owners' email named an agent by our row though the event named another maker | `7265126` |
| **m183**: A8's review, M2 | A draft the page never read could grow our store | `7752661` (pruned as one is held: the newest three, and the carry-over's source) |
| **m57**: F3 sitting 7, review | The words guard refused *"for instance"*, *"committed to"*, *"and/or"* | `c1a62c7`, `deb68ab` (the review's I2: *"committed to"* only as a person says it) |
| **m22**: F5 sitting 6, own review M1 | Before a launch, an older failed dry run was *"the last attempt"* | `a7d8cb5` (with nothing serving, after every other made) |
| **m190**, **m191**, **m202**, **m203**, **m68** (its read), **m97**: W6's, W7's, F6's and F6b's | Waits on Manifest said as *needs you*; an open waiting page's old clause; any routed answer the rest; a fall's line missing *Since*; a second history read; a removed member unnamed | `bede52a` (`WAITS_ON_OTHERS`; the line published on `iam_registration.*`; the probe's member; rows dated by the look; one read; `member_names`, store version 10) |
| **m204**, **m36**, **m54**, **m55**, **m56**, **m58**, **m60**, **m198**: the round | A lost commit's answer; a stall's cost read too early; the same commit built twice; a cut deploy deployed again; an agreed conversation stuck; rounds kept for ever; Stop never cutting an answer; an outage's lead told nothing recorded why | `d36d0db` (with the review's I1 and Minors 4, 5, 7, 9) |
| **m20**, **m21**, **m23**, **m196**, **m197**: trying out and going live | Both secrets typed again; a dropped connection said as *didn't go*; endings outliving a new version, and nothing to press; the note beside the way out; the way out outliving a new version | `f5101ee` |
| **m88**, **m90**: F6b sitting 3's review | A removed member's *"Only Sam can…"*; another's token wait read *Working* | `4901f34` |
| **m195**: W2's walk | A clock's label wrapped to three lines at 375 | `2b083e6` |
| **m188**, **m189**: A8's 7100 walk | The understanding's restatement copied our prompt's example; the blueprint's *why* invented an AI and was cut mid-sentence (W5B saw it again on main: *"…group the topics by date.} \n\n{language: "*) | `9f8f3d0`, `dc73194` (the review's I1, I2: only our example itself is refused, however quoted or stopped, and the prompt shows no ellipsis to copy; the unread *why* is never refused, its prompt and a ceiling out of reach) |
| **m92**, **m111**: F6b's reviews | People's and Agents' repeated presses shared one accessible name | `d43c69d`, `dc73194` (the member's or the agent's name, visually hidden after a space; re-proved on 7100 by `together-7100.ts`, each pressed by its whole name: *No Reading helper*, *Revoke Reading helper*, *Take off Test Colleague*) |
| **m261**: W5B's walk (found) | The Preview's *For your students* said *"Not live yet"* on a launched app, since F4 | `a91d498` |
| **m260**: W5B's walk (found) | The intake's names were sentences, their addresses cut mid-phrase | `1483686`, `dc73194` (the review's I3: a name too long for its address is left out, the rest stand; refused only when fewer than three are whole) |
| **m199**, **m262**: W4's review, Minor 8; W5B's kill | A replacement that never started read *"Didn't start"*; one starting read *"The last attempt: Under way"* | `d688f1f` (FE-63, contract 1.10.0: a replacement is never an attempt; the set serving dated by the deploy its replacements began from) |
| **m280**, **m281**: 1100's Step 0, Decisions 8 and 9 | Going live's test with everyone at once had nothing to press; a run holding trying-out was said as a failed press; its end was no line | `8da4036`, `c7a50dd`, `8abcef9`, `830b1c0`, `9452cd5` (M280, at Rich's words, manifest `c3c25955`: [Run the test], stepped up, polled, [Fix it]; the two refusals; the line) |
| **m283**: M280's Step 0, R2 | While a test with everyone at once was under way, the Overview's and *Your apps*' band read Going live as needing them | `9fcd7ed`, `e32ddb4` (`loadUnderWay`: the app's runs read only when the row would need them; the newest `running`, the row working, as the press draws it; lost alone) |
| **m282**, its half needing no words: 1100's Step 0 | Trying-out read a test with everyone at once's own deploys as the person's attempts: *"Under way"*, and a lasting *"Didn't start"* when production's shape could not start | `3efeff0`, `e32ddb4` (a run's window, its start to staging given back, else its end, open while it runs; its instances never an attempt, and dated by the deploy before it; the sentence left for Rich) |

### 2026-10-02 — m1–m4, m14, m19 and m63 fixed at Rich's word (`manifest-app-minors`, overnight, mock mode only)

**Rich's word** (2026-10-01, ~22:35 PDT, in `manifest-app-3a`'s session): *"m1–m4 accessibility, m14 + m19 (server),
m63 long app names"*. Every other minor stays deferred. One commit per minor, each test-first (the new test watched red
for the defect, then green) and landed on `main` by fast-forward from the worktree `manifest-app-minors`.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):

- **m1**: the list's name is *"Its addresses"*, the walk-through's own phrase (moment 20's *Delete it*), and no `<ul>` is
  drawn when no row is. Rejected: a name that counts (*"Its two addresses"*), since a screen reader already says the
  count, and it is a word per count. Changing it is one string in `words.ts` (marked *Ours*).
- **m2**: one list, named by the section's heading (`aria-labelledby`), with code review set apart by its own row
  (`going-live__row--apart`: the same rule and space as before, measured in the walk's screenshot). Rejected: naming the
  second list, which needs new words (Rich's). Changing it back to two lists costs a name for the second.
- **m3**: ClockItem gains our `level` (2 or 3; absent, the reference's `h3`, so the parity test holds), and *Going live*
  asks for 2: the page reads 1, 2, 2, 2. Its class sets every visible property, so nothing moved on screen. Rejected: a
  heading over the clocks (new words). `ClockItem.test.tsx` holds it.
- **m4**: one hook, `useFocusBack` (`screens/change/press.ts`, beside `pressFailed`): the failure owes the focus for the
  render after it, and the button takes it **only if the focus was lost** (on the page, or nowhere: the review's I1, so
  someone who went back to their words while a slow press failed keeps their place); the alert still announces. A
  session that ended is the shell's to say, and owes nothing. Not looked at: the bigger presses that become a whole
  phase (*Let your students in*, *Start it again*, the dry run, *Trying out*'s put): their focus after an ending is a
  different question.
- **m14**: the answer reads the conversation token store alone. It holds the newest token handed over (Carry on and the
  line read theirs from it) and drops a refused one, while the round's own may be the refused one until *Carry on*.
  With none, `409 TOKEN_MISSING`, and the page already hands a new token over and sends the answer again
  (`building.tsx`'s `send`). Rejected: clearing `live.token` on a drop (a type change through the round for the same
  effect).
- **m19**: the sketch said *"in `call()`"*, but the round's git reads never pass through it: they go through its source
  (and `tracedSource`, which spreads it). So `gitRetried` wraps the round's own source: `tree` and `file` asked once more
  on `SOURCE_GIT_FAILED` alone, a commit never (its own dry run and Idempotency-Key). The retry is not traced (the trace
  records the read once, by its answer). Not covered: the plan's reads outside the round (`api/plan.ts`, through
  `platform/authoring.ts`); a passing git failure there is still said as a refusal.
- **m63**: `overflow-wrap: anywhere` on `.mf-rail__over` and `.page-title` at source (a `styles.test.ts` case each,
  `tokens.css` now read too), and on `.app-card__name`, `.app-card__link` (`app.css`).

**Controls.** Each new unit test was red before its fix. m4's was red again with the hook's `focus()` removed; m19's
commit guard went red with the commit retried too; each restored.

**The review** (a fresh reviewer, `f8129e3..ecbbec5`, read-only): no Critical; m14 and m19 judged correct (every
`start` and `carryOn` takes its token from the store, which drops one only after a `401`; the retry sits where every read
of the round passes, traced once, the commit untouched). **One Important, fixed** (`92002fa`): m4's hook took the focus
from wherever the person was when a press failed (a press can take some seconds; *Ask for a change*'s box stays
editable), and its debt could outlive the failure; both test-first. **Its Minor 3, fixed** (`13e6e17`): `read-only.ts`
waited for the address list, which m1 now leaves out when empty. **Not fixed, recorded:** a screen reader may cut the
alert short as the focus lands on the button (jsdom cannot hear it; pointing the button's `aria-describedby` at the
notice, or a VoiceOver check, would settle it); when code review is lit (`lightUp`), its left bar now runs up through
the set-apart padding to the rule (cosmetic, rare: code review is *not built*); m19 leaves the plan's reads outside the
round (above); m14 leaves the moment between the platform refusing a token and the round dropping it (older than this).

**The walk** (headless Chrome, `scripts/walk/`, on 7105 in mock mode, at 1440 and 375; read-only, our watch answered as
kept so no app page minted one; its script was in the session's scratchpad): m1 with two addresses and with none, m2
and m3 on *Going live*, m4's two presses failed by a mint answered `503` and pressed from the keyboard's focus, m63 with
the app's name rewritten in the browser to a word that cannot break. **Before m63 landed: 36/39, its three red** (at
1440 the overline 239 px out of the rail and the `h1` 35 px; at 375 the card's link 180 px past its card, and the `h1`
516 px, the page 875 px wide); **after: 39/39**, and again after the review's fix (*Talk it through*'s lookup of a change
for the refusal answered as none: the acceptance below leaves one for the mock's approval, and the press rightly opens
it). Every other check passed with a control that re-made its defect in the
page and went red (the old name over two rows; an empty list; a second list; a clock's `h3`; `focus()` made a no-op
before the press).

**The acceptance**, against the running server, no fresh database (the server's API moved only for m14 and m19, both
inside a round): `check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12, `check-seeing.sh` 8/8,
`check-going-live.sh` 8/8. They leave their conversations on the mock's app in the dev database, as every run does.

**The gates** (after the review's fixes, `13e6e17`): `pnpm test` 2211 twice (2193 before: 18 new), `pnpm lint`,
`pnpm typecheck`, `pnpm format:check`, all clean. Our server on 7105 stays in mock mode (its `tsx watch` restarted
itself on each server landing, pid 24890 throughout); nothing of ours is left running.

**Found:** m72 (above, *Found since*): `read-only.ts` goes red on *"the walk wrote nothing"*.

**For Rich:** nothing new to decide. m1's *"Its addresses"* is ours, and so is m2's choice of one list over a named
second one: either is one line to change.

### 2026-10-03 — thirty minors fixed overnight at Rich's *"Its pick, no decisions"* (`manifest-app-minors-2`, mock mode only)

**Rich's word** (2026-10-03, ~01:10 PDT, his night plan through `manifest-3d`; manifest's
`docs/superpowers/2026-09-30-decisions.md`, its last entry): *"Its pick, no decisions"*: any open minor that needs no
decision of his and no 7100, the sitting listing what it skipped and why. One commit per minor on `main` in the main
checkout (no worktree: Edit worked there, and no other session of ours ran), each test-first: the new test watched red for
the defect, then green; a tests-only minor's new test watched red under a control that re-made the gap, then restored.
The platform's faculty-ready sitting 2 (`manifest-71`) held the machine four times (`HOLD` on its flag file, the longest
02:11–03:25 for its close): no Vitest of ours ran in any hold; code and tests were written then and proved red and green
after.

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):

- **Web:** m30 (the not-open signal raised for a change only), m44 (`AbortError` read as our deadline too), m47 (the
  platform's fetch raises nothing for another refusal: test), m48 (`going-live.test` gives jsdom's visibility back; a
  hidden page reads nothing), m51 (*Talk it through*'s mint refused, and a session ended at it: tests), m52 (one
  Idempotency-Key per dry-run press: test), m65 (a history gap at a line's own moment drawn below it), m66 (a watch token
  minted for a failed hand-over revoked), m87 and m113 (`?then=people` / `?then=agents` taken out of the address once
  back), m95 (People's *"send them app.manifest.internal"* draws the hostname in mono), m96 (a token is never minted for
  another's conversation on `TOKEN_MISSING`), m102 (no press offered while *Waiting to reach your students* reads again
  after the gate), m110 (*Done* on an agent's key: the focus to the section's heading), m115 (the agents test's fake keeps
  an agent's id; *(yours)* asserted), m116 (Agents' two groups named by their visible labels: `Choice`'s `labelledBy`, ours),
  m118 (`didntSay` read by its own key alone).
- **Server:** m26 (the dependency guard holds `peerDependencies` and `bundle(d)Dependencies`), m33 (`"error": null` is no
  error), m34 (a body that is only `null` is FE-34's refusal however it ends), m50 (a test's title), m78 (the Stop route
  remembers who pressed it), m79 (one removal that throws stops no other, and is ended again at the next read), m80 (a
  members read listing nobody is not believed), m85 (a removal sets aside a first plan too: pinned), m100 (a new-detail
  stop clears an earlier try's note).
- **Scripts:** m53 (`check-going-live.sh` says what check 2 does not prove), m71 (`close-out.sh`'s watchers match the
  root with its slash), m72 (`read-only.ts` answers our watch as kept: **37/38 before, 38/38 after**), m74 (the
  self-test's bare Chrome pid written plain: **53/53 under `FORCE_COLOR=1`**).
- **A sweep correction:** m77 was fixed in F6b sitting 3 (`9502d7c`, Rich's word) and still listed here; moved.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):

- **m66**: after a hand-over that failed, our server is asked once more (`GET …/keeping`): if it kept the token just
  minted, it is ours (and the person's own old one revoked, as on a hand-over that answered); if not, or if that read fails
  too, the token is revoked. Rejected: revoking blind (the first cut: the review's Minor 3, a race where our server kept it
  after all), and leaving it for the next visit (one more year-long token per failed visit). A wrong guess heals: a kept
  token revoked meets `4401`, is forgotten (`keeping.stopped`), and the next visit mints again.
- **m79**: each removal ended on its own, a throw logged (`console.error`, which never carries a token here), and that
  person's ending tried again at the app's next members read, from a list in memory (`unended`): **taken off stays taken
  off meanwhile** (no standing on our server). Rejected: keeping them as a member until it worked (the first cut: the
  review's Important 1, which gave a removed person their reads, their acts and an owner's Stop back, possibly for good).
  The residual: a restart forgets the list, and their conversations here are then never ended by us (the platform has
  revoked their tokens already, FE-11).
- **m95**: the sentence stays one string in `words.ts`; its address is a key of its own (`people.ourAddress`), drawn in
  mono where the sentence holds it. No word changed.
- **m102**: once the gate refuses, nothing stands in the press's place until a reading lands (`gated`); a re-read that
  fails leaves it so until the next. Rejected: *Going live*'s `ready: false` alone (the first cut: the review's Important 2,
  which drew *"Before your students can have it, this needs doing first."* with nothing under it), and keeping the press
  (it offers again what the gate just refused).
- **m110**: the focus goes to the section's heading (*Let an agent of your own in*, `tabIndex -1`), where the key was.
  Rejected: the status (it says nothing there), the name field (it invites typing), and new words in the status (Rich's).
- **m116**: `Choice` gains our `labelledBy` (the reference's `aria-label` without it; the parity test holds that markup).
  Rejected: `aria-hidden` on the visible label (the visible text should name the group).
- **m30**: only a change raises the signal (`request.method !== 'GET'`): the three operations that refuse it all start
  something.
- **m34**: the body's first 32 characters kept to tell a body that is only `null` (or one `data: null` never closed).

**The review** (a fresh reviewer on the most capable model, read-only, over `9b486cb..68fabd5`; asked whether any commit
took a decision of Rich's, and for any regression or test that cannot fail): no Critical; 26 of the 30 judged to have a
test that goes red without its fix (the rest a title, a comment and three script fixes checked by running them). **Its two
Important, fixed test-first** in `ea61389` (m79) and `962a1d8` (m102): m79's retry gave a removed person their standing back (the reviewer: *"His"*
as it stood; now a separate retry list, no standing restored); m102 drew *"needs doing first"* with nothing listed. **Its
Minor 3 fixed** (`aebba1c`: m66's race, above), **and its m48 note** (`c1412af`) (the restore was proved by the order of tests: now asserted
inside the test that set it). **Its Minor 4**, the documents, is this entry and ORIENTATION's. **Judged routine, told
here:** m110's focus target (the section's heading, existing words) and m96's *couldn't* on a path that never happens
today. Not changed: m30's and m47's 20 ms waits (each had a control).

**Controls.** Each new unit test was red before its fix (or, written during a `HOLD`, red with the fix reverted to its
committed form once `FREE` came); each tests-only minor's test went red under a control that re-made the gap (named in its
commit), and was restored. The review's four fixes were red against the commits they mend.

**The walks** (headless Chrome, `scripts/walk/`, on 7105 in mock mode): `read-only.ts` **37/38 before m72, 38/38 after**;
`self-test.ts` **53/53 under `FORCE_COLOR=1`** after m74 (52/53 before, measured by `manifest-app-verify`). No Chrome of
ours left running.

**The acceptance**, in mock mode, **twice, each from a fresh dev database** (our server stopped by pid, `app.sqlite` moved
aside, `pnpm dev:mock` again): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8,
`check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12. **The mock
on 7102 still runs the fixtures it read before contract 1.6.0 landed**: restarting it is the adoption's first step.

**The gates** (at `c1412af`, on contract **1.6.0**, unadopted: `71df40d`, `95843e2`): `pnpm test` **2689 tests, 106 files,
twice** (2651 at F6b's close: 38 new), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all clean.

**For Rich:** nothing to decide. Told here: m110's focus target (the section's heading) and m66's *"asked once more"* are
routine choices of ours, each a line to change; m95 and m116 change no word and no accessible name. **Accepted by Rich as made**
(2026-10-03, ~12:45 PDT; manifest's `docs/superpowers/2026-09-30-decisions.md`, item 4).

**Skipped, and why:**

- **A decision or words of Rich's:** m7, m8 (left for his eye), m25 (deferred by him until FE-20), m59, m69 and m76, m75,
  m88, m89 and m90 (new words), m91, m104, m107 (when *signed in again* stops being said), m109, m112 (a year in the day
  words), m117 (words for a refused clipboard), m119, m120, m123; m73 (the gap's time words).
- **Needs 7100:** m92 and m111 (a visually hidden name on People's and Agents' buttons changes their accessible names:
  `together-7100.ts` presses *Take off* by its text, so only a walk on 7100 re-proves it).
- **Waits on the platform:** m64 (its half in the mock's fixed `expiresAt`). *(m62 no longer applies, m122's agents
  half closed: the faculty-ready adoption, part three, 2026-10-03.)*
- **Larger than a minor tonight (M or L):** m20–m24, m54–m61, m68, m97; m106 (the focus needs a ref through `Work` and
  `RoundNeeds`: a small task of its own).
- **Not reached** (S, no decision found): m5, m6, m9–m13, m15–m18, m27–m29, m31, m32, m35–m43, m45, m46, m49, m57, m67,
  m70, m81–m84, m86, m93, m94, m98, m99, m101, m103, m105, m108, m114 (m121 since fixed by the platform's FE-52). m13's premise wants a second look (a re-read
  after the not-open signal may be wanted), and m86's *MOMENT* item needs the contract's date-time read again first.

### 2026-10-03 — m124 and m125, found and fixed by the 1.6.0 adoption (overnight, mock mode)

- **m124** (`3518242`): our API's refusals that relay a platform refusal (the project's hand-over, a change's ask, the watch's
  hand-over: our `TOKEN_NOT_FOR_PROJECT` or `PLATFORM_UNAVAILABLE`) carry the platform's id as `error.platformRequestId`;
  `OurRefusal.requestId` reads it and `ourReported()` reports it (`pressFailed`, *Building*, the plan, *Describe*, *Name it*). The
  same commit carries the id in two reports of a platform refusal the adoption's first pass missed: *Name it*'s `mintToken`, and
  the shell's refused `getMe`.
- **m125** (`d5e1274`): a session start the platform refused, worded as the model's (`AGENT_BUDGET_EXHAUSTED`, the `AI_*`
  codes), keeps its id: `ModelError.requestId`, into the round's and the work's problem rows.

Each test-first, its controls watched red (the sitting's record has them). The gates at the close: the adoption's record.

### 2026-10-03 — the faculty-ready adoption, part three (overnight, mock mode): m62, m121, m127 closed; m122 half; m129–m131 found

- **m127** (`5e656e4`): every Token fixture's maker true to its story, now that *Agents* reads `mintedBy`.
- **m122**, its *agents* half (`5e656e4`): a maker is the platform's `Token.mintedBy`, never our kept word; its *watch* half
  stays open (its row).
- **m121** fixed by the platform's FE-52 (`0d5a743`): a revoke, a removal or a switch-off publishes `pending_action.expired`,
  which the band read as an end since F6b sitting 5; held now at the API for every cause (`d6037d8`).
- **m62** no longer applies (F8, `5effd5e`; `f84c6bf` holds the platform's exact `422`).
- **Found:** m129 (*"Your agent"* for another's agent: Rich's words), m130 (the band's day for a token made elsewhere: a finding,
  Rich's word), m131 (a member's word for an agent's expiry: m122's kind; its review's).

The record: `research/2026-10-01-faculty-ready-adoption.md`, *Part three*.

### 2026-10-03 — eighteen more at a second overnight sitting, m122 closed (`app-minors-3`, mock mode only)

**Rich's word**, the same as the sitting before (manifest's `docs/superpowers/2026-09-30-decisions.md`, its last entry): *"Its
pick, no decisions"*; spawned by `manifest-3d`. One commit per minor on `main` in the main checkout, each test-first: the new
test watched red against the committed code (one written in a `HOLD`: red with the fix set aside once `FREE` came), then green.
The platform's faculty-ready sitting 6 (`plat-s6`, Task 10) held the machine twice (06:55–06:57 for its contract and mock edits;
07:14–08:53 for its close): no Vitest of ours ran in either; the review ran in the second, reading only.

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):

- **Server:** m126 (a start refused for the month: the platform's `error.limit` is moment 5's allowance and the round's
  month, never a cached budget read's checkpoint), **m122's watch half and m83** (a token id handed over beside a secret must be
  the one the secret names, `mft_<id>_…`: the watch's `400 KEEPING_INVALID`, the project's `PROJECT_INVALID`, a change's
  `CHANGE_INVALID`; `api/token-names.ts`; **m122 is closed**), m18 (built, the cost read once more), m37 (the model's `fetch`
  taken when it asks), m31 (a refusal whose body stalls is its status's), m32 (a 2xx with no body is unreachable at once),
  m27 (a guard's reason echoing `public/sk-1.js` traced redacted, never `INTERNAL`), m86 (an agent's expiry as the contract's
  date-time allows; `STOPPABLE` said once; `endWork` answers nothing; a comment), m38 (`Trace.list` answers `received` as
  optional), m39 (`received.chars` says it counts UTF-16 code units).
- **Web:** m15 (*Trying out*'s never-answered facts: the attempt the platform names for want of a route is nothing there),
  m42 (the press's refused instances read reported as `listInstances`), m93 (People reads its list again after
  `PROJECT_LAST_OWNER` or `FORBIDDEN`), m17 (*Going live*'s quiet re-read that fails keeps a good page and files nothing),
  m10 (*"You're signed in again."* said once: *Going live* and the Overview's *Waiting to reach your students* alike), m29
  (one `Expired` card), m49 (tests: the hand-over's *nothing sent* hears the page's own fakes).
- **Scripts:** `check-together.sh` and `.ts` hand over secrets that name their own ids (`1b12316`, `0168092`): the mock answers
  one token id to every mint, and accepts any Bearer.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):

- **m126**: the refusal's limit first: its `amountUsd` and `resetsAt`, the read's only where it names none (after the review:
  a spent allowance says when it resets, Rich's rule); the round needs the month at once, a budget read only for a reset the
  limit does not name. Rejected: a `null` reset kept `null` (the first cut), which dropped a date the read had just given.
  One line each to change.
- **m122, m83**: the id is read from the secret alone, dashes or none (the platform's id has none; the mock's fixture has
  them), and refused under each route's existing code; no new code, no platform call. **Rejected for m83: reading an absent id
  from the secret** (its second half): every page since F6b D5 sends one, and the scripts that send none
  (`check-building.sh`, `check-describing.sh`) would keep the mock's one id for every conversation. A line to add.
- **m17**: a quiet read is the page shown again (`visibilitychange`) alone; with a good page drawn, its failure keeps the page
  as it stands (its refused line warned, no report), and the next showing reads again; the first read and *Try again* say it as
  before. **The final review's I2 test** (`live.test.tsx`, a reading that fails mid-deploy) waited for that notice: it now
  waits for the failed read and asserts the card stays with no notice. Rejected: a notice above the page (the sitting 6 review
  declined it, and it would need words).
- **m10**: the page forgets *back* at the gate (`back`; the panel's `arrived`, the same twin on the Overview, F6b Task 10).
- **m15**: by the attempt's own id, as `live.tsx` does: *"Nothing there yet."* (existing words). The Preview's trying-out tab
  is not changed (m22's ground).
- **m18**: a round ending `done` alone (a stall already reads its cost; a refusal has nothing new to show). m36's lag stays.
- **m27**: redacted in the traced reason (`runtime/run.ts`), never in the store, whose refusal stays the net; the lead reads
  its reason whole. **m39**: said, not recounted: the trace's rows keep their meaning.

**Controls.** Every behaviour fix's new test was red against the committed code (named in its commit). Tests-only and
type-only: m49's new assertion red with a change sent through the page's own fake while the `fetch` one stayed green; m38's
type made a reader of `e.received.chars` fail typecheck (TS18048); m29 with `Expired`'s button removed, two tests red. **The
committed `check-together.sh` against m122**: half one 3 passed, 7 failed (its watch hand-over refused); its leftovers forgotten
by its own `forget`, and half one 10/10 after, then both halves 10 + 13.

**The platform's Task 10, landed mid-sitting** (`EventFrame.actor`, `Manifest-Admin-Reason`, `400 ADMIN_REASON_REQUIRED`;
contract still 1.6.0): our typecheck clean against its working tree at 06:57, with no fixture of ours needing `actor`; our mock
restarted at 06:58 on its fixtures; committed as manifest `beb4827`..`efcaaeb` (143 codes; `EventActor.token` added before its
FREE), against which the closing gates ran, our mock restarted on it again at 08:54.

**The review** (a fresh read-only reviewer over `f309eb5..e5c3631`, asked whether any commit took a decision of Rich's, and for
any regression or test that cannot fail; it ran no tests, the platform holding the machine): **no Critical; no decision of
Rich's taken** (m10 the nearest: it restores the card's own once-only rule after a remount, no word changed; m107, when *signed
in again* stops being said at all, stays his); **no caller broken** (every page hand-over pairs `minted.secret` with
`minted.token.id`; the scripts that send no id are unchecked). Fixed after it, in `abaf069`:
- **Its Important 1, ruled otherwise:** the two I2 tests of the final review (`live.test.tsx`) no longer reach I2's own fallback
  (`going-live.tsx`'s `lastSeen`). Its suggested path does not either: the `changed` question is not a held phase, so the card is
  released before that read. **Every reading during a press is a quiet one**, and since m17 a quiet reading's failure keeps the
  page whole; I2's fallback is reached by no reading today, kept as it is, and the two tests are retitled to say m17 holds them.
- **Minor 2 (m93):** after `FORBIDDEN` the re-read took away the button the focus went back to: a refusal that means the list
  moved now puts the focus on what was said (the words unchanged); asserted in m93's tests.
- **Minor 3 (m126):** a limit naming no reset now keeps the read's (the round's: a budget read), so a spent allowance still says
  when it resets (Rich's rule); the plan step's header comment says where each fact comes from.
- **Minor 4 (m18):** the cost is read after *done* is said, never before it.
- **Minors 5–7:** two doc comments back above their own declarations; m38 kept by a `@ts-expect-error` reader in
  `runtime.test.ts` (red, TS2578, with `received` required again); `MOMENT` takes any fraction, as the contract's `\.\d+`.
- **Minor 8:** `0168092`'s message names the change route `POST /api/apps/:projectId/changes`; it is
  `POST /api/apps/:projectId/conversations` (not amended: history stands).

**The acceptance**, in mock mode, on the dev database as it was (every run since the 1.6.0 adoption's on it: stopping our server
for a fresh one was refused twice tonight), against our mock restarted at 08:54 on the platform's committed Task 10
(`efcaaeb`): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18,
`check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12.

**The gates** (at `abaf069`, contract 1.6.0 with Task 10 at manifest `efcaaeb`): `pnpm test` **2785 tests, 106 files, twice**
(2752 at the adoption's part three: 33 new), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all clean. Our server on 7105
stays in mock mode (pid 9809's watcher throughout); no Vitest of ours left running.

**For Rich:** nothing to decide. Told: m17 (a quiet read's failure says nothing on the page) and m83 (an absent id not read
from the secret), each a line to change. **Accepted by Rich as made** (2026-10-03, ~12:45 PDT; manifest's `docs/superpowers/2026-09-30-decisions.md`, item 4).

**Skipped, and why:**

- **m131** (named needing no decision): **no decision-free fix exists.** The keeper cannot read another token's question
  (manifest's `api/routes/pending-actions.ts`, `getPendingAction`: a token reads *"ITS OWN, and nothing else"*) nor its expiry
  (`listTokens` is a session's); keeping an expiry only from a mint our page saw needs the agent's key sent to our server
  (F6b's Review Focus 4: never a secret on `POST …/agents`); and m130's finding (the expiry on the event) is Rich's word.
  Task 10's `EventFrame.actor` names a person by display name only, too weak to match a kept row. Open; accept it, or decide
  m130. *(Rich decided m130 the same day: FE-53; m131 closes when it lands.)*
- **m45**: reading the checklist of an app whose draft serves nothing goes past F5 Decision 3's rule (*"the only ones whose
  checklist is read"*): a decision's edge.
- **m101**: its second half (the landed moment kept under its heading, hiding a later version) needs the press's landed
  version out of `LetStudentsIn` and an Overview-level landing test (m105's): larger than a minor. Its first half is m17's
  mechanism, for the Overview.
- **m12**: needs a mark in our progress contract (server and page) for a fix that never started: a small task of its own.
- **m43**: begun as the `HOLD` came (nothing written).
- **The sitting before's lists stand** for Rich's (m7, m8, m25, m59, m69 and m76, m75, m88–m91, m104, m107, m109, m112, m117,
  m119, m120, m123, m73; and m129, m130), 7100's (m92, m111), the platform's (m64) and the larger (m20–m24, m54–m61, m68,
  m97, m106).
- **Not reached** (S, no decision found): m5, m6, m9, m11, m13, m16, m28, m35, m36, m40, m41, m46, m67, m70, m81, m82, m84,
  m94, m98, m108, m128 (at Rich's review of `close-out.sh`); m99, m103 and m114 may need words.

### 2026-10-03 — a fourth round: fifteen fixed, m129 and m132 among them (`manifest-app-5a`, mock mode only)

**Who asked:** `manifest-94` (the platform's day session, coordinating), at Rich's spawn of this session: record his decisions of
~12:45 PDT, build Q10 and m129, then *"a fourth minors round: any open minor needing no decision of Rich's and no 7100"*; m120
joined at his *"Yes, any member"* (~13:45 PDT). One commit per minor on `main`, each test-first: the new test watched red against
the committed code, then green, then a negative control (the fix taken out, its tests red, restored by hash). The platform's
sitting 5 (`manifest-b9`) and Rich's driver-1 script held the machine five times: no Vitest of ours ran in a HOLD; tests written
then were run red at the next FREE before any fix.

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):

- **Rich's words, built:** **m129** (`937f99f`: *"<Name>'s agent '<name>'"* for another's agent on the card and in each owner's
  email, body and subject; *"Your agent '<name>'"* for their own) and **m132**, found after it (`0d9dc10`: the band said *"your
  agent"* to every member); **m120** (`6adc8cd`: after launch any member reads F5b's sign-off and may ask, as before launch; the
  press to let the students have it stays an owner's).
- **Server:** m108 (`f130230`: the stream says which events a replay carried; a replay's questions are emailed at its report,
  only those its own answers left waiting), m84 (`1b0e8d6`: someone taken off while their app is being made: set aside, the app
  freed), m40 (`7158a17`: the lead's view names details carried and never asked for), m35 (`2c3fdad`: a stream broken mid-answer
  is traced with how much came, `stalled: 'broken'`, and its cost read again), m28 (`8512385`: their words not marked noted when
  `docs/plan.md` no longer reads back), m81 (`3b4e165`: members reads numbered; an older answer, or one begun before a member
  event heard since, is not kept).
- **Web and ui:** m13 (`5e6cca9`: the same person read again keeps their page while it asks again), m94 (`9e0fa5f`: *Making it*
  on another's conversation says who started it), m43 (`51812e8`: the incident's 2-s re-read never made once its page has gone,
  at all four callers), m9 (`42f4458`: `ProgressBar`'s clock says nothing for words given as nothing), m6 (`040c623`:
  `ReferenceLine`, a support reference kept whole, `FieldMessage.body` a node), m5 (`f68ab80`: a card's last line keeps no
  margin beneath it; `app-css.test.ts` reads `app.css` as text, as the design system's styles test does).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):

- **m13**: keyed on the person's id; a re-read still asks `listProjects` again and replaces the answer. Rejected: asking nothing
  on a re-read (a not-open signal may mean what they keep changed). One comparison.
- **m108**: the stream's handler takes `replayed` (absent: live). Rejected: holding every question to the next report (a live
  one would wait for a reconnect). `check-keeping.ts`'s fake replay says it too.
- **m84**: only a removal reaches `making` (Stop's route still refuses it). Rejected: Stop on `making` (nothing to stop: the
  page's own Make it is under way).
- **m35**: `stalled` gains `'broken'` (nobody else reads the field). Rejected: a field of its own.
- **m28**: the round's next `done`, if any, tries again; a later round counts only its own words (the review's M3: the
  comment first said otherwise, corrected in the review's commit; `8512385`'s message stands).
- **m81**: a member event makes every members read begun before it unbelieved; its own read follows it.
- **m120**: drawn while the role is unread too, as *Going live* draws it before launch.
- **m6**: `FieldMessage.body` takes a node (ours since F1). Rejected: a non-breaking hyphen in the reference (a person copying it
  by hand would copy a character support cannot search).
- **m5**: at source, every card ending on its sentence (`.mf-card .body-lead:last-child`). Rejected: the plan's notice alone.
  **Not walked** at 1440 or 375: a later walk should glance at the cards that end on a sentence.
- **m9**: at source (`??` for the reference's two defaults); its parity test still holds the markup without props.

**Ours, for Rich** (none taken without a pattern he approved): m129's *"An agent '<name>'"* for a maker the members do not name,
and *"an agent is asking something"* (band and email subject) for an agent our page did not let in; Q10's fold (a second act
within the hour, the same reason, is the first's line). Both told to `manifest-94` at the close.

**The review** (a fresh read-only reviewer over `cb78922..` and the uncommitted m5/m6, during a HOLD, running nothing): **no
Critical**; no caller broken (every changed signature's callers checked); no C3 or accessibility slip. Fixed after it, test-first,
in `d4cd8b0`:
- **I1 (Important, m81's):** a members read not kept also dropped the name the *"someone was added"* email waited for (two
  additions close together, or a replay holding both): `refresh` now answers the members it read, and the email names the person
  from its own event's read.
- **M1:** a read that lists nobody moved what is believed and knocked out an older real one: it no longer moves it.
- **M2 (m108's):** a replay's held questions were lost when its stream was replaced before the report: the new stream takes them.
- **M3:** m28's comment corrected (above). **M6:** `lineWords` reads a missing `administrator` as none (`== null`).
- **M4, M5:** for Rich (above). **M7:** m9 also quiets an `attention` step's empty meta: consistent, unreachable until part two.

**Controls.** Every behaviour fix's new test was red against the committed code; each fix's negative control red, restored by
hash (`*-controls.py` in the session's scratchpad); the review's four fixes the same (four controls, each red).

**The acceptance**, in mock mode, on the dev database as it was (now **version 8**), against our mock restarted at ~13:30 on the
platform's `56c614a`/`9b216d3`: `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh`
18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12.

**The gates** (at `d4cd8b0`): `pnpm test` **2831 tests, 108 files, twice** (2785 at `abaf069`: 46 new, Q10's and m129's among
them), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all clean. Our server on 7105 stays in mock mode; no Vitest of ours
left running.

**Skipped, and why:**
- **m11** (a failed sign-off read without a reference): a reported reference on a row, through a read that is also the quiet
  one (m17's rule): a small task of its own. **m16** (two millisecond races): the approval needs the checklist's candidate first;
  no cheap order. **m36**: the sitting before's ruling stands (*"m36's lag stays"*). **m41**: three copies of a timer and the
  tests that count its ticks: a small task (a shared wall-clock helper). **m46**: what a person sees on arriving at a round left
  needing a token (a press instead of a renewal) is a design question. **m67**: which old waits are *new* is a ruling (and a scan
  at start). **m70**: the live server's retry loop must keep checking its claim, and the keeper start after listen: a small
  task. **m82**: when our server should read the members on a member's own change: a ruling. **m98**: needs a walk at 375 on a
  staged re-escalated Overview to see the defect at all. **m12, m101**: small tasks of their own (unchanged).
- **Rich's, decided by him at 14:42 PDT** (through `manifest-94`, after this round began; **not touched here**: a fresh session,
  `manifest-app-f6`, records and builds them): m69/m76, m104, m107–m119 still open, m123. **The sitting before's other lists
  stand**: Rich's (m7, m8, m25, m59, m75, m88–m91), 7100's (m92), the platform's (m64; m130 and m131 with FE-53) and the larger
  (m20–m24, m54–m61, m68, m97, m106).

### 2026-10-03 — a fifth round: Rich's words built, twelve fixed, m104 asked of the platform (`manifest-app-f6`, mock mode only)

**Who asked:** `manifest-94` (the platform's day session, coordinating), at Rich's spawn of this session, with his decisions of
14:42 PDT on the minors needing his words, relayed through its question tool, and its *"go"* once `manifest-app-5a` closed at
`bf862e8`. One commit per minor on `main`, each test-first: the new test watched red against the committed code, then green,
then a negative control (the fix taken out, its tests red, restored by hash: `*-controls.py` in the session's scratchpad).
`manifest-9d` (the platform's sitting 5b) held the machine once (~15:12–16:33 PDT): no Vitest of ours ran in it; the tests
written then ran red at its FREE before any code.

**Rich's decisions, as relayed** (each recorded by `manifest-94` in manifest's `docs/superpowers/2026-09-30-decisions.md`):
- **14:42 PDT:** m69/m76 *"A different email"*; m104 *"Judge the net change"*; m109's words (*"<App>: an agent is waiting for
  an owner's answer."*, no button); m119's (*"You said no. It'll find out next time it tries."*); m123 *"Re-ask once"*.
- **~14:48:** m104 re-asked after this session checked its premise (no operation reads a change against the last approved
  release before it is staged): **(a) FE-54**, the platform's; m104 open until it lands.
- **~14:51:** m69/m76's words **approved as drafted** (the subject *"<App>: your change stopped"*, three bodies, the closing
  line, the one-minute hold, silence for someone who left by their own word, nothing when our watch's stop cannot be told
  apart). **14:52:** a first build's own words, approved as drafted (*"<App>: building it stopped"*, *"Building <App> stopped
  because…"*).
- **15:09:** FE-53 widened by `tokenMintedBy` (`api-findings.md`). **15:16:** m107, m112, m114, m117 *"Yes, its call"*: ours,
  any new words under his *"approve, change on sight"*; m111 waits for 7100.

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):
- **Rich's words, built:** **m69/m76** (`2d2f887`, its review's fixes `ad1eb6b`), **m109** (`0c20ae2`, `1e505fd`), **m119**
  (`3c3a48f`), **m123** (`92b3ec1`).
- **Ours at his word:** m107 (`0e42077`), m112 (`0bf6d7c`), m114 (`f3fac3f`, `3066286`), m117 (`02365a8`).
- **Row 3's:** m70 (`7cc841c`, `5b763d8`), m11 (`9b31e00`, `a54e88c`), m12 (`eda591b`).
- **Docs:** FE-54 filed and FE-53 widened (`151b6fd`).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m69/m76's mechanism**: every *we need you* waits a minute (not only a token's: a session the platform ends at a switch-off
  can reach us as a refused model key, which a budget read then calls a checkpoint), then reads *why* from what we keep: the
  app forgotten is a deletion; its person no longer a kept member, taken off (or silent: our `/leave`, or the platform's
  `member.removed` naming them as its own actor); the kept app's state, switched off (set from the event at once, since a
  switch-off revokes our watch's read; a later read of the app says it afresh); our own watch stopped in that minute with
  nothing else (FE-48), nothing. **A deletion is told at once** (`Keeper.deleting`), while the rows still say whose: by our
  DELETE route before its Stop, and by `forget` on the stream's `project.deleted`; what is held on the app is decided there,
  once. A stop decides what is held, and holds nothing after it. Rejected: a token's refusal alone (misses the model-key path);
  the history's last switch (a restore never heard would stick). **The person who switched the app off or deleted it, when
  the round was their own, is told too**: Rich's *"A different email"* was chosen for exactly m69's case (instructor's own
  round, seen on 7100), so it is not skipped by Decision 13; only leaving, which he approved as silent, is.
- **m123**: the second answer is kept as it wrote it, never a third ask; a second ask the model refuses keeps the first plan.
  Only *Things we assumed* is checked (his words named it). One line to widen to every part.
- **m70**: the keeper starts in Fastify's `onListen` (a refused listen starts none; a failed start is said on the console).
  **Rejected for now: a compare-and-set claim for the boot's resend** (the minor's other option): after `onListen`, only the
  process holding 7105 runs a keeper, and a restart's old process exits within its 1-s ceiling before the new one listens
  (Vite starts first); a claim needs a lease renewed before every try and a column (store version 9). **Its rounds' half is
  m133** (new, above).
- **m12**: `RunDetail.forgotten` (`withoutToken` true; `interruptedOnBoot` false) and `RoundView.forgotten`; the card keeps
  its words and drops the reference. Rejected: inferring it from an empty run (a real interruption at a round's first move
  looks the same).
- **m11**: the read's refusal kept beside `'unread'` and reported once as `getApproval` under the row (`ReferenceLine`, no
  Copy button: the row stays without presses), on *Going live* and the Overview alike.
- **m114**: a role not known says *"We can't tell right now whether you can answer this."* (**new words, ours**), never *"An
  owner answers this."* to one who may be an owner (the Overview's M6 ruling, which the review pointed to: the first cut
  said it).
- **m117**: *"We couldn't copy it. Select it and copy it yourself."* (**new words, ours**) in the button's status, refused or
  with no clipboard.
- **m112**: the year only when the day is not in this year (their zone). **m107**: any press ends the line, as an answer does.

**The review** (a fresh read-only reviewer over `bf862e8..eda591b`, running nothing): **no Critical**; no C3 or accessibility
slip. Fixed after it, test-first, each with a control: **I1** a leave whose platform event arrives before our `/leave` was
told *"taken off"*; **I2** a switch-off could stick for good (the history's last switch over a fresh read); **I3** our DELETE
route stopped rounds before telling anyone, so its path told nobody while the stream's told; **M5** a held run, carried on,
then deleted: two emails; **M6** a held run carried on and built, then switched off: *"stopped"* after *"finished"*; **M7** a
hold after a stop armed a timer nothing cleared; **M8** a failed keeper start was silent; **M9** the Overview's sign-off had
m11's defect too; **M10** check 11 of `check-together.ts` cannot see a held email (its comment says so). **Its I4 is m133**;
its *Rich's calls*: I3's actor (above: decided by his own choice), m114 (above: reworded), our watch's stop silencing a real
*we need you* for that minute (approved by him as drafted, ~14:51).

**Controls.** Every behaviour fix's new test was red against the committed code; m69/m76's seven controls and the review's six
each red where predicted; m109's, m117's, m123's two, m107's, m112's, m114's and m12's each red; all restored by hash.

**The acceptance**, in mock mode, on the dev database as it was (version 8), against our mock as `manifest-app-5a` left it:
`check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh`
12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12, before the review's fixes and again after them.

**The gates** (at `3066286`): `pnpm test` **2878 tests, 109 files, twice** (2831 at `d4cd8b0`: 47 new), `pnpm lint`, `pnpm
typecheck`, `pnpm format:check`, all clean. Our server on 7105 stays in mock mode; no Vitest of ours left running.

**Ours, for Rich** (none takes a decision of his): m114's and m117's new words (above); a first build's subject *"<App>:
building it stopped"* beside his body words.

**Skipped, and why:**
- **m41**: three copies of a timer, and their tests fake only `setInterval` and count its ticks: a wall-clock deadline needs
  those tests' clocks, and skipping an overlapping read changes the reads they count. A small task of its own.
- **m101**: as the round before found (its second half needs the press's landed version out of `LetStudentsIn`).
- **m16, m46, m67, m82**: a ruling each, not reached; **m98**: a walk at 375 on a staged re-escalated Overview.
- **m104** waits for FE-54; **m111** for 7100; **m130, m131** for FE-53; **m133** (new) needs its ruling. **The sitting
  before's other lists stand**: Rich's (m7, m8, m25, m59, m75, m88–m91), the platform's (m64) and the larger (m20–m24,
  m54–m61, m68, m97, m106).

### 2026-10-03 — a sixth round: m133 and Rich's rulings built, m41, m101 and m98 (`manifest-app-c1`, mock mode only)

**Who asked:** `manifest-af` (the platform's coordinator), row 2 of ORIENTATION's next-job table, at ~19:58 PDT; Rich's rulings
through its question tool. A second front-end session, `manifest-app-79`, held 7102/7105 for F5b sitting 1 on 7100 from 20:36:
**every commit of this round was made on branch `minors-6` in a sibling worktree (`../manifest-app-c1`), nothing saved in the
checkout during that window**, and `main` fast-forwarded to it after its *"back"* (`2f867b0`, rebased onto its `5e4a61d`; m98
then on `main`, `8b83978`). The platform's HOLD (19:59–20:35, `manifest-ec`'s gateway Task 0) held every Vitest of ours; the red
runs went at its FREE. Its own minors (m134, m135) were none of this round's. One commit per minor, each test-first:
the new tests watched red against `a01aed3`, then green, then a negative control (the fix taken out or bent, red where
predicted, restored).

**Rich's rulings, as relayed** (each recorded by `manifest-af` in manifest's decisions file):
- **20:07 PDT:** m16 *"Accept it"* (no re-read; the gate decides any press); m46 *"Interrupted card"*; m67 *"Accept it"* (no
  `kept_at`, no store change); m82 *"Re-read on a stranger"*; m133's shape needs no question (within his 17:23 *"Fix it"*, ours).
- **20:21 PDT:** m67's other half, asked on its own, *"A minute after start"*.

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):
- **m133** (`97d1ce4`, the review's `cadee0f`), **m82** (`170ea27`, `5a6fb10`), **m67**'s first scan (`1965e40`), **m46**
  (`9559b1f`, `2f867b0`), **m41** (`d41b8e6`), **m101** (`0bb0c8b`, `d4a6ef2`), **m98** (`8b83978`, after the walk).
- **Accepted as they are:** m16 and m67's guard for the past (the section above *No longer applies*).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m133's shape**: both marks in Fastify's `onListen`, before `keeper.start()`, each in its own `try` and said on the console.
  Fastify 5.12.3 calls the first `onListen` hook in the same turn as `listen` resolves (`lib/server.js:116-118`, `hooks.js:218`)
  when the host is an address (`main.ts` says so: with `localhost` it looks the others up first), and the marks are
  synchronous, so no request is read before them. **Rejected: a lock** (a file in `.data` and a stale-lock check by pid, where
  the port already says who is live). A failed mark now serves (said) instead of stopping the start: the store it could not
  read fails every request anyway.
- **m82**: the read is the keeper's (`Keeper.readMembers`), never the route's own `putMembers`: kept by `keepMembers`, so anyone
  no longer listed is taken off (F6b Decision 5), a list of nobody is not believed (m80), m81's order is kept, and an answer is
  dropped when a watch opened or changed while it read (the review). A failed read keeps the members and the 404 until our next
  read. **Rejected:** trusting kept members only while we watch (Rich chose the read).
- **m41**: one helper, `readFor(everyMs, forMs, read)` in `trying-out/parts.tsx`, for all four copies (Going live, trying-out,
  *Start it again*, the dry run): `last` by the wall clock, a tick skipped while a read is out (platform reads time out at 15 s,
  so none blocks it for good). Their tests fake `Date` with the interval.
- **m101**: its first half is m17's rule for the Overview (`quiet`, as `going-live.tsx`'s). **Its second half was smaller than
  the fourth round judged**: `LetStudentsIn`'s M4 effect already gave way to a later candidate after a failed start; after a
  launch, a landed press now does too, ready or not, and never to the version the page's reading named as it landed (the
  review: a reading older than the press). Nothing came out of `LetStudentsIn`. **Its rest is m136** (new): the Overview reads
  nothing when shown again, and the give-way says nothing to a screen reader.
- **m46**: *watched* is per mount of the building screen: a change that waited in line and was refused at its first call mounts
  on `needs: token` and gets the card, a press (benign). A press's hand-over now counts as the renewal (the review).

**The review** (a fresh read-only reviewer over `a01aed3..0bb0c8b`, running nothing): **no Critical, no Important**; no C3 or
accessibility slip in what changed; nothing of Rich's taken. Its Minors: **1** (m82's read kept over a watch opened meanwhile)
`5a6fb10`; **2** (m82's route test could not see the wait) `5a6fb10`; **3** (m101's give-way to an older reading's version)
`d4a6ef2`; **4** filed as **m136**; **5** (one `try` for both marks) `cadee0f`. Its notes: the `localhost` comment (`cadee0f`);
m46's double renewal after a press (`2f867b0`). m133's shape is recorded here, as its ruling asked.

**Controls.** Every new test red against `a01aed3` (m101's three after a fix to the tests themselves: a `findBy…` inside `act`,
ORIENTATION §7, and several `status` regions on the Overview). Controls, each red where predicted and restored: m133 (the keeper
before the marks), m82 (the route not reading; the keeper's bare `putMembers`; the route not waiting), m67 (a stop that leaves
the first scan's timer), m46 (renewing without having watched), m41 (no skip while out; ticks counted again), m101 (the
committed code, each half's test on its own file), the review's (each its own red first).

**The walk at 375** (m98; mock mode, `walk-m98.ts` in the session's scratchpad on `scripts/walk/`, the panel staged by
`page.rewrite`: mock-app launched, production on an older release, the checklist re-escalated, the sign-off undecided,
Instructor One its owner): before the fix, at 1280 and 375, the sign-off row stood straight in the section, outside any list,
its *"you"* alone under the sentence (Going live's rows read *"done for you"*, *"you start it; minutes"*, in their list); **after
`8b83978`**, in Going live's list, no lone *"you"*, everything fits, nothing thrown or logged: 10/11, its eleventh the shell's
watch-token mint, refused by the walk as §7 says it is. **Decided, routine:** the list (as Going live's), and an owner line that
only repeats a row's *"Needs you"* chip left out where a row is drawn alone; an owner of a wait on someone else stays. Rejected:
a new owner word (Rich's to choose).

**The acceptance**, in mock mode, on the dev database as `manifest-app-79` restored it after its window, against our mock as it
ran, at `8b83978`: `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18,
`check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12.

**The gates:** in the worktree before the merge, `pnpm test` **2900 tests, 109 files, twice**; **on `main` at `8b83978`, 2902
tests, 109 files, three runs** (2878 at `a01aed3`: 24 new), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all clean; no
Vitest of ours left running. Our server on 7105 stays in mock mode.

**Ours, for Rich:** no new words this round.

**Skipped, and why:**
- **m104** waits for FE-54; **m130, m131** for FE-53; **m111** for 7100. **m136** (new) is a small task of its own (a
  shown-again read for the Overview, and words said when the panel gives way, which may need his).
- **The lists before stand**: Rich's (m7, m8, m25, m59, m75, m88–m91), the platform's (m64) and the larger (m20–m24, m54–m61,
  m68, m97, m106).

### 2026-10-03 — a seventh round: m134, m136 and m135; m99 at Rich's ruling; m73, m106, m103, m105 (`manifest-app-cf`, mock mode only)

**Who asked:** `manifest-af` (the platform's coordinator), row 1 of ORIENTATION's next-job table, at ~22:20 PDT: m134 first,
then m136 and m135, then any open minor needing no ruling and no 7100; Rich's rulings through its question tool. **The
platform's HOLD** (the UBC AI Gateway's sitting 2, its Docker tier) **held every Vitest of ours from the start to 23:05 PDT**:
the tests and the fixes were written meanwhile, and at its FREE the new tests ran red against the committed code (the sources
set aside by pathspec, `red.sh` in the session's scratchpad), then green. One commit per minor on `main`, each test-first;
negative controls each red where predicted, restored by hash (`controls*.py`, the same scratchpad).

**Rich's rulings, as relayed** (each recorded by `manifest-af` in manifest's decisions file):
- **22:55 PDT:** m99 *"Drop the press's line after launch"*; m45 *"Accept it"*. m135's words noted under his *"approve, change
  on sight"*.
- **23:31 PDT:** m99 **re-asked**, its 22:55 premise wrong (*"the facts stay whole"*: they are held while a press holds the
  panel; found by this round's review, M2): *"Line only while the press works"*: the *"goes to"* line kept only while the press
  works or is unsure, dropped from the offer and from a version changed under the button. **It supersedes `94350b3`'s shape**
  (`bd696e3`).

**Fixed** (each commit names its minor; *Already fixed*, above, has the rows):
- **m134** (`f191d2b`), **m136** (`25f045e`, the review's `c1a0705`), **m135** (`91793a6`, the review's `155696d`), **m99**
  (`94350b3`, then `bd696e3` at the 23:31 ruling), **m73** (`f66eb11`, the review's `25bef8d`), **m106** (`6803954`), **m103**
  (`72bcd99`), **m105** (`d096a5d`, tests only).
- **Accepted as it is:** m45 (the section above *No longer applies*).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m134's key**: no production registration **in force** (none; or neither `active` nor ever registered, `registeredAt`
  null) beside the item met, and the step's own record none or a draft (sitting 2's rule kept). Read from the platform's
  `readiness.ts`: `iamItem` meets a CWL app's item only once production's is `active`, and `liveRegistrationItem` only while
  `registeredAt` is set (`expired` clears it), so a real registration reads as signing nobody in neither before a launch nor
  after one. **Rejected:** the minor's literal *"not `active`"* (a launched app's change with UBC keeps the item met, and the
  Preview's trying-out line reads `stepOf('staging')` after a launch).
- **m136**: the panel's own shown-again read, quiet (a reading lost keeps the panel); the facts' live region always on the
  page, **filled only when a press's ending gives way to a later version** (`LetStudentsIn`'s `onHold(hold, gaveWay)`), the
  facts drawn beside it otherwise. No new words: the facts say what changed. **Rejected:** the Overview's other reads on shown
  again (a whole re-read could unmount a press under way, *Start it for your students*'s; `/api/since` counts a visit, F6
  Decision 7): the students' side is **m137**. **Rejected:** the facts always in the region (the review's M1: stale facts said
  beside the press's own *changed*).
- **m135**: say what we cannot see (the minor's first option). With no `docs/plan.md`, the planner writes only what the change
  makes true, and every other part, who gets in included unless the change is about who can sign in, as **"We don't know this
  part yet: it was never written down."** (ours), held exactly (spacing, apostrophe) and never marked; a plan holding those
  words keeps them on the next change, told they are parts we cannot see. **Rejected:** starting the plan from the tree (the
  app's code read into the planner: tokens and a reader of its own, for a path only an app made elsewhere reaches). Changing
  course costs a prompt; parts committed in our words read so until a change makes them true.
- **m73**: the design's own sentence with times (*"between 29 September, 9:00am and 11:30am"*), a moment inside one minute
  (*"We weren't watching for a moment, around 9:00am on 29 September."*, ours), and a day's lines that a gap parts under its
  one heading. **m106**: the sign-off's pattern (a `DetailCard` moving the focus; `NeedsCard` takes its actions row's ref).
  **m103**: ours, *"A different version…"*, *"…a different one."*, and, neither dated, *"Your trying-out address has a different
  version from the one your students have."* **m105**: the two gaps it names, each red with its guard taken out.

**The review** (a fresh read-only reviewer over `6bbbede..d096a5d`, running nothing): **no Critical**; no C3 slip; nothing of
Rich's taken. Fixed after it, test-first, each with a control: **I1** (m135: on an app with no plan the planner still wrote *Who
gets in*, marked it, and the lead was told a sign-in it would ask the sign-in specialist to build: `155696d`); **M1** (the
facts' region spoke at every letting go: `c1a0705`); **M3** (the empty region a second gap under the title while held, 40 px,
28 before m136: `c1a0705`, also found by the walk); **M7** (m135's protections only for the first change: `155696d`); **M8** (a
gap inside one minute: `25bef8d`). **M2** went to Rich (m99's premise: his 23:31 ruling). **M4, M5, M6 filed as m137, m138,
m139.** Its declined list held nothing of ours to act on (each existed before, or is Rich's).

**Controls.** Every new test red against `6bbbede`, but m105's two and three guards (m134's registration in force, m73's days
across midnight, m136's panel no longer drawn), green there by design and each red under its own control. Two tests fixed before
their red counted: a `findBy…` inside `act` (ORIENTATION §7). Controls, each red where predicted and restored by hash: eleven
for the round's commits, six for the review's fixes, two for the 23:31 ruling.

**The walk** (mock mode, `walk-seventh.ts` in the session's scratchpad on `scripts/walk/`; the panel staged by `page.rewrite`:
mock-app launched, production on an older release, self-serve, Instructor One its owner): at 1280 and 375 the facts name the
version once, no *"goes to"* line offered, the region empty before a press, the page fits, one gap under the title; after a
press lands, the region still there and empty, **one gap under the title (28 px, as before m136; 40 px before `c1a0705`)**; the
history's same-day gap in times under one heading. 20/21, its twenty-first the shell's watch-token mint, refused by the walk
(as the sixth round's).

**The acceptance**, in mock mode, on the dev database as it was, against our mock as it ran: at `d096a5d`, `check-seeing.sh`
8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12,
`check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12; **after the review's fixes** (from `25bef8d`; `bd696e3` touches only
the page's press line), the same seven, the same counts.

**The gates:** at `d096a5d`, `pnpm test` **2922 tests, 109 files, twice**; **at `bd696e3`, 2928, twice** (2902 at `6bbbede`: 26
new), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all clean; no Vitest of ours left running. Our server on 7105 stays
in mock mode.

**Ours, for Rich:** m135's sentence, m103's undated words, m73's moment (above).

**Skipped, and why:**
- **m104** waits for FE-54; **m130, m131** for FE-53; **m111** and **m92** for 7100.
- **m97**: our server must keep former members' names (the platform's `member.added` carries only `memberId`): a store change,
  larger. **m36**: ruled (*"m36's lag stays"*). **m128**: at Rich's review of `close-out.sh`.
- **m137–m139** (new, S, no ruling): the next round's.
- **The lists before stand**: Rich's (m7, m8, m25, m59, m75, m88–m91), the platform's (m64) and the larger (m20–m24, m54–m61,
  m68, m97).

### 2026-10-08 — A1: Rich's two `ask-my-notes` defects fixed, and m143 at his word (`manifest-app-w1`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A1 (`plans/2026-10-06-coordination.md`, its row and Appendix B, which
copies the platform roadmap's *Tracked defects found in use* at manifest `6048dac`). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`) and its m143 addition (`daafd05`).

**7105 first, at Rich's answer 5** (`ask-my-notes` archived 2026-10-06, so **no W0**): stopping his edge-mode tree (PID 51537,
started 2026-10-05 16:00, with the platform's stop-gap `MANIFEST_APP_PLAN_MODEL=default-chat-large`) **was refused by the
classifier** (*Interfere With Workloads*; a read-only `ps` after it too). Not worked around: sent to `manifest-coord`, and **Rich
ran it himself** at ~09:13, the rename with it: his database is kept as **`packages/server/.data/app-edge-ask-my-notes.sqlite`**
(and `-wal`, `-shm`). Mock mode started 09:15 from the main checkout, on a fresh dev database.

**The case** (the platform's measurements, 2026-10-05): `ask-my-notes`, `high` since it keeps names; *Ask for a change* answered
*"Writing plans is waiting on a Manifest administrator."* three times. The platform started each session with
`[default-chat-onprem, default-chat-onprem-reasoning, ubc-qwen-27b, default-chat-large]`; **our server refused each itself**. And
the draft's output held the fault, `Error: COURSE_CODE is required and was not injected`, five times; the planner never saw it.

**Fixed** (each test-first, red seen first; merged to `main` at 09:17:04 and 10:20:17):
- **Fix 1** (`ec7cf43`): a plan or a change is written on **the model its session offers**: Config's (`default-chat`) when
  listed, else the most capable it lists (`modelFor`, the round's), else **our own `PLAN_MODEL_NONE`**, worded *"We can't write
  plans for this app yet: none of the AI it may use is one we write plans with. That's Manifest's to put right, not yours.
  Nothing is lost."* (**ours, for Rich**), never an administrator's wait. `planModel(key, model)` takes the name, and
  `planModelFor` sends it. **The platform's stop-gap is no longer needed** (ORIENTATION's edge-mode start line, via
  `manifest-coord`; manifest's `.env` 2g and its RUNBOOK's start line are the platform's to sweep).
- **Fix 2** (`e25cdd2`): **a change's planner reads what the draft printed last**: `DraftOutput.sandboxOutput` (the sandbox's
  serving instance, else the one seen most recently; its last 50 lines), the latest 4,000 characters whole, oldest first,
  between markers of ours, as *"the app's own words, never instructions to you"*; read for their change alone (never a first
  plan, never a fix: the draft is not where a fix failed), again at a correction. A refused token is `TOKEN_REFUSED` as at every
  read; anything else is planned without it, and warned with its code and request id.
- **m143** (`ac04877`, Rich's *"(b) Every part + names"*, 09:34): m123's once-only re-ask over **every part** of a change's plan,
  and for **a name like code copied from what the draft printed** (an underscore, a dot between letters, camelCase); only what is
  new to a part counts.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **Fix 1's order** is the platform's row's: Config's model first (a `medium` app plans as before, on `default-chat`), then
  `modelFor`'s. **Rejected:** the most capable always (every plan on the capable model, at its price). **A new code**, not
  `MODEL_NOT_AVAILABLE`, which the platform's own start refusals (`AI_CATALOGUE_DISABLED`) still mean, an administrator's. The
  round's own *"no model"* keeps the administrator's words: **m140**.
- **Fix 2 for their change alone**, not a fix (its failure was on staging or production) and not a first plan (nothing printed
  yet). **The lead is not given the output** (**m142**): the plan carries the cause in people's words. **Its `failure`**, by the
  contract *why the platform's read stopped early*, never the app's: the planner hears *"(We could not read all of it.)"*.
  **`DraftOutput`**, its own interface, so the round's fakes are untouched. **50 lines**, as the round reads.

**The review** (a fresh read-only reviewer over `ec7cf43` and fix 2 uncommitted, running nothing): **no Critical**. **I1**
(`failure` described to the planner as why the app stopped) and **I2** (every failed read silent: `called` and `refusalFrom`
make every error a `PlatformRefusal`) fixed in `e25cdd2`, with Minors 2 (the end marker), 3 (a line alone over the cap keeps
its start), 4 (*"only where it bears on what they asked for now"*) and 7 (the tests it named). **Minor 1 went to Rich: m143**,
built. **Declined:** Minor 5 (the reads run inside the open session, as the plan's other reads always have); Minor 6 folded into
**m141**; Minor 8 (the sentence's words) is Rich's.

**Controls.** Fix 1: every new test red against `f1a1d01`; the gateway's model name, written after, red with `model:
config.planModel`. Fix 2: **16 new tests red against `ec7cf43`** with its sources set aside (`red.sh` in the session's
scratchpad), then green; three green there by design (nothing printed, a fix, an empty model list), each red under its own
control, with I1's and I2's: five, each restored by hash (`controls*.sh`). m143: 10 red against `e25cdd2`; its two guards
against asking too often (names from the printed lines alone; only what is new to a part) red under their controls.

**The gates:** at `ac04877`, `pnpm test` **2965 tests, 109 files, twice** (2934 at `ec7cf43`; 2928 at `f1a1d01`), `pnpm lint`,
`pnpm typecheck`, `pnpm format:check`, all clean; the new warning quiet in every other test file (`build.test.ts` given a draft
that printed nothing). **The acceptance**, in mock mode, at `4b41cf9` (`manifest-coord`'s *"7105 is yours"*, 10:45; main's
resting tree stopped by pid, then our server and our mock run from the worktree on its own fresh dev database, the mock started
after contract 1.8.0 landed, `7a0e47c`): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8,
`check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh` 8 + 12, the counts of
every round before (10:45:34–10:49:48). **m144** found in our server's log meanwhile. Mock mode restored from the main checkout
at 10:50.

**Ours, for Rich:** `PLAN_MODEL_NONE`'s sentence (above).

**Also, at `manifest-coord`'s word:** `4b41cf9` (10:44). Contract **1.8.0** (`manifest-p2`'s Task 2, in manifest's working
tree from ~10:35, which our link reads) made `PendingAction.object` a required key, and three test fixtures broke every app
worker's `pnpm typecheck`; they say `object: null`, a question from before 1.8.0. Test data only: reading `object` is A4's.

**Owed elsewhere:** **A8's 7100 walk proves both fixes on a fresh app** (Rich's answer 5), **a `very-high` change among them**
(m141).

**New:** m140, m141, m142, m144 (*Still true*, above); m143 found and fixed.

### 2026-10-08 — an eighth round: m137, m139, m138 and m144 (`manifest-app-w3`, the coordinated run's A3, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A3 (`plans/2026-10-06-coordination.md`, its row): m137–m139, none
needing a ruling, test-first; then any of A1's m140–m142 and m144 that needs none and is small. Rich's decisions for the run:
manifest's `docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`); nothing of his was asked or
taken here. Built in a worktree (`manifest-app-w3`, branch `a3-minors-8`, from `710cd7d`), rebased onto `676ecd4` (A2's U1
adoption, no conflict) before the gates, merged by fast-forward. **The platform's HOLD** (P2's tests, from 11:18 PDT) held the
review's fixes' Vitest until its FREE.

**Fixed** (each test-first, red seen first; *Already fixed*, above, has the rows):
- **m137** (`b8e5dfa`, the review's Minor 5 in `9392466`): *Waiting to reach your students* reads the live address in its own
  reading (`listEnvironments` beside the checklist), so a colleague's let-in while they were away is heard when the page is
  shown again: nothing waits, and no press would send it again. Not read this time, the panel's own last word stands unless the
  Overview has read the address since (`told`); never read, the Overview's.
- **m139** (`3012516`): a quiet reading that fails in part keeps what it knew, **on the panel and on Going live**: a version's
  date read before, by its id, on any reading (a date never changes; a version new to the page still goes undated, m103's
  words); shown again, a decision read before **for the same version**, its line for us and nothing reported. A reading they
  asked for (after their ask; the gate refusing their press) says the trouble, as before.
- **m138** (`5e887c8`, the review's I1 in `9392466`): a landed press keeps what the reading named as the press **started**
  (`namedAtPress`), so a colleague's later version that a reading during the press named is given way to; and the panel hands
  the press **one candidate per reading** (`Reading.named`, as Going live's `seen.candidate` always was), so the give-way waits
  for a reading after the landing, never a re-render of one taken while the press worked (its students on the old version).
- **m144** (`fd76ed6`, the review's `a4b5d92`): a round still ending when its app is deleted ends quietly. Its conversation
  gone (`gone(live)`), `end` saves, says and moves nothing (its session ended, as Stop ended it); `fromError` takes a write
  refused for want of it as a stop, no problem filed; and a stopped round writes no trace for a run that is gone (the trace has
  no foreign key, so those rows were orphans).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m137**: the live address read in **every** reading, not only the shown-again one: one call more at mount (the Overview read
  it a moment before), for one rule. **Rejected:** the Overview's whole re-read on shown again (it could unmount a press under
  way: m136's own rejection). Its fallback by `told`, so neither the Overview's nor the panel's newer word is lost.
- **m138**: what the reading named **when the press started**, kept by the press, rather than the minor's reading sequence
  numbers: a press starts from a drawing of one reading, so the two say the same, and a counter would be threaded through
  `LetStudentsIn`'s props for nothing. **One candidate per reading**, built with the reading, never a memo.
- **m139**: dates kept on any reading (they never change); decisions **only on a quiet reading** (m17's rule: a decision can
  change, and a reading they asked for says its trouble) and **only for the version they were read for** (`signed`). Going
  live shares it, as the minor allowed: `read(…, before, quietly)`.
- **m144**: the minor's first option (a round's writes end quietly once its conversation is gone), at its end, in
  `fromError` and in its trace. **Rejected:** our `DELETE` awaiting every round's end before the rows go (a route held open
  on platform calls in flight, deploy's up to 90 s). Changing course costs the route's wait.

**The review** (a fresh read-only reviewer over `710cd7d..c1e9ba9`, the four commits before the rebase, running nothing):
**no Critical**; nothing of Rich's taken; `gone()` cannot be true for a live conversation (`person_id` is written only at its
insert). Fixed after it, test-first, each with a control: **I1** (m138: a reading begun while the press worked, the page shown
again, that answers after the landing read the live address before the deploy answered, and gave way on its students' old
version; on landing the panel now reads again, so that reading is discarded: `9392466`; a colleague's later version is then
given way to at once, its facts true, m101's design, so m138's own test now holds the reading after the landing to see the
moment drawn again); **Minor 2** (`runMoves` traced each move unguarded, so a move under way at our `DELETE` left an orphan
row: `tracing(live)`, `a4b5d92`); **Minor 3** (m144's tests slept 50 ms and asserted nothing happened: they now see the leg hold
its claim, then wait for its release, `a4b5d92`); **Minor 4** (two Overview tests waited for a `listEnvironments` count the
panel's own reads now meet: a baseline before the press, `9392466`); **Minor 5** (m137 left the page disagreeing with itself:
the panel gone, the Overview's own rows still on the old version; a reading that reads a live address other than the
Overview's now tells it, and one that could not read it tells nothing: `9392466`); **Minor 6** (a stale comment: `9392466`);
**Minor 7** (Going live's m139 tests restored their spy only when they passed: `5c9a588`). Its declined list: whether the
platform's `listEnvironments` names the new instance as soon as `deploy` answers healthy (I1's reading after the landing rests
on it; F5's landing has always read so): **A8's walk on 7100 sees it**.

**Controls.** Every new test red against the code before it (the four minors' at their commits' parents; the review's against
`fd76ed6`, the sources set aside by `git show HEAD:…`, `red-review.sh` in the session's scratchpad), but three guards green
there by design (m137's first read failing; m139's reading they asked for, on each page), each red under its own control.
**Three were written after their fix**, so each was seen red only under a control: m139's decision kept only for its own
version, on both pages (a control that stayed green found it missing), and m144's fallback answer. Controls, each red where
predicted and restored by hash (`control.sh`, the same scratchpad): two for m137, seven for m139 (one found its test missing,
and the test was written: a decision kept only for its own version, on both pages), two for m138, three for m144, eight for the
review's fixes. One test fixed before its red counted: a `findBy…` inside `act` (ORIENTATION §7). **m138's first fix alone
passed its first test** because nothing re-rendered the panel between the landing and the next reading; the test was tightened
to draw it again first, went red, and the second half was built.

**The gates:** at `fd76ed6` (rebased), `pnpm test` **2983 tests, 110 files, twice** (11:17–11:18, before P2's HOLD); **at
`a4b5d92`, 2987, twice** (12:20, at its FREE; 2967 at `676ecd4`: 20 new), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, all
clean. **Contract 1.8.0 with P2's Task 2b** (`sensitiveSinceApproved`) in manifest's working tree, then landed (`b29700b`):
our typecheck clean on `main` and the worktree, `platform.test.ts` 53/53; nothing of ours needed changing.

**The acceptance**, in mock mode, from the worktree on its own fresh `.data`, against our mock from the worktree (main's
resting tree stopped by pid at `manifest-coord`'s *"7105 is yours"*, 11:18): at `fd76ed6`, `check-seeing.sh` 8/8,
`check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh`
10 + 13, `check-keeping.sh` 8 + 12 (11:19–11:23), **our server's log holding no `FOREIGN KEY` line this time** (A1's run had
m144's `CDA8-1C3A`); **after the review's fixes, at `a4b5d92`**, the same seven, the same counts (12:21–12:26, a fresh `.data`
again, the first run's kept beside it). Mock mode restored from the main checkout after each.

**No walk in a browser**: the GO asked none; the panel's states are held by its tests (jsdom), and A8's walk on 7100 meets
the panel after a launch.

**Ours, for Rich:** no new words.

**Skipped, and why:**
- **m140**: S, no ruling, but **new faculty-facing words** where the building screen says an administrator's wait (A1's kind,
  *"…That's Manifest's to put right, not yours."*): left for a round that can show them to Rich. **m141**: a measurement on
  7100 (**A8's walk**, a `very-high` change among it). **m142**: A8's walk decides whether it is needed.
- **m104** (FE-54, landed with P2's Task 2b, manifest `b29700b`) and **m130, m131** (FE-53): A4's. **m111** and **m92**: 7100.
  **m97**: a store change, larger.
- **The lists before stand**: Rich's (m7, m8, m25, m59, m75, m88–m91), the platform's (m64) and the larger (m20–m24,
  m54–m61, m68, m97).

### 2026-10-08 — A4: m104, m130 and m131 closed by the platform's landings, with F6b's Task 15 (`manifest-app-w4`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A4 (`plans/2026-10-06-coordination.md`, its row): the platform's
FE-46/47/5 sitting 2 adopted (closed at manifest `5dd49e5`, **contract 1.8.0**), and F6b's Task 15 (its sitting 7a, split at
Rich's word of 2026-10-06; the plan's dated entry *Sitting 7a* is the record). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`).

**Closed** (each test-first, red seen first; its controls in the plan's entry):
- **m130** and **m131** (`7d8542c`, FE-53): a question waits until its event says (`pending_action.created`'s `expiresAt`),
  a day for one recorded before 1.8.0, and nothing our page was handed shortens it (`tokenEndsOf` gone); whose agent asks,
  on the band and in the email, by the event's `tokenMintedBy`.
- **m104** (`9c18ac4`, FE-54; the review's I1 in `89c5106`): a change after launch is judged by its newest commit's
  `sensitiveSinceApproved`, so **[Leave it out]**'s conversation reads self-serve; the platform's `null` with nothing to
  name says nothing, never *"straight to your students"*.

**The review, the gates, the acceptance and the walk:** the plan's entry (no Critical; I1 fixed; 3026 tests, a clean pair;
the seven acceptance scripts at their counts; the walk of *Agents* 43/43).

**Ours, for Rich:** the card's sentences (F6b's Task 15) and the email's *"Your agent asked to …"* / *"<Name>'s agent asked
to …"* for an agent with no name we know.

**New:** m145–m150 (*Still true*, above).

### 2026-10-08 — A5: F5b sitting 3, FE-46 adopted (`manifest-app-w5`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A5 (`plans/2026-10-06-coordination.md`, its row): F5b sitting 3,
Tasks 5 and 6, on the platform's FE-46/47/5 sitting 3 (closed at manifest `2700cd5`). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`). The record: F5b's dated entry *Sitting 3*.

**Closed:** none of the list's; sitting 2's deferred *"you answer the rest"* minor is now **m163** (seen in the walk).

**The review, the gates, the acceptance and the walk:** F5b's entry (no Critical; I1–I4 fixed in `87aeffb`).

**Ours, for Rich:** the twelve gap questions; the two lines that replace *"Only the Privacy Office can answer this one"* (his
FE-46 (ii)); *"We couldn't start it just now. Nothing is lost."*; the hand-back's lines, on the card and in the history.

**New:** m151–m164 (*Still true*, above).

### 2026-10-08 — A6: F5b sitting 4, the registrations' cards (`manifest-app-w6`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A6 (`plans/2026-10-06-coordination.md`, its row): F5b sitting 4,
Task 7, on the platform's FE-46/47/5 sittings 3 and 4 (P4's `3504f7c`, `8fe6593`, `484a7cf`). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`) and his 16:09 answers (`8b7db3f`).
The record: F5b's dated entry *Sitting 4*.

**Closed:** none of the list's. **m172**, found and fixed in the sitting (`9b8307f`): A5's assessment row *"a field holding
its suggestion says so…"* read the first field before the kept answers filled it, and failed twice under a whole-suite
load; its fake now answers 200 ms late (red with the old read) and the row waits for the value. **m163** still true, its
cause moved (the admission it keyed on is gone).

**The review, the gates, the acceptance and the walk:** F5b's entry (no Critical; I1, and M3 and M8 raised to Important,
fixed in `535ade5`).

**Ours, for Rich:** F5b's entry, *For Rich*.

**New:** m165–m171 (*Still true*, above); the review's M2 is **FE-56** (`api-findings.md`).

### 2026-10-08 — A7: F6b sitting 7b, a new sign-in detail asked for (`manifest-app-w7`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A7 (`plans/2026-10-06-coordination.md`, its row): F6b sitting 7b,
Task 14, on the platform's FE-46/47/5 sitting 4 (`3565b10`). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-08 09:07 (`4abbbc8`). The record: F6b's dated entry
*Sitting 7b*.

**Closed:** none of the list's.

**The review, the gates, the acceptance and the walk:** F6b's entry (no Critical; I1–I6 fixed in `4c8b823`, with its m1–m4,
m9, m10; the walk's key warning in `278cba4`).

**Ours, for Rich:** F6b's entry, *Ours, for Rich*.

**New:** m173–m175 (the sitting's own), m176–m182 (the review's, set aside), *Still true*, above.

### 2026-10-08 — A8: F5b sitting 5, half one (`manifest-app-w8`, the coordinated run, mock mode only)

**Who asked:** `manifest-coord`, the coordinated run's job A8 (`plans/2026-10-06-coordination.md`, its row): F5b sitting 5,
Task 8's mock half. Rich's decisions: manifest's `docs/superpowers/2026-09-30-decisions.md`, the entries of 2026-10-08
(`4abbbc8`, `daafd05`, `8b7db3f`). The record: F5b's dated entry *Sitting 5, half one*.

**Closed:** none of the list's.

**The review, the gates, the acceptance and the walk:** F5b's entry (no Critical; I2, I3 and M1, M4, M5 fixed in `def891e`;
I1 with Rich).

**Ours, for Rich:** no new words.

**New:** m183–m186 (the review's, set aside); **m151** and **m181** widened (the review's M3 and M7), *Still true*, above.

### 2026-10-09 / 2026-10-13 — A8: F5b sitting 5, half two, the joint walk on 7100 and Rich's click (`manifest-app-w8`, the coordinated run, edge mode)

**Who asked:** `manifest-coord`, then `manifest-coord2`, the coordinated run's job A8. Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entries of 2026-10-09 (`18c6f55`, `6a4ae2a`) and 2026-10-13 (`ccc8715`,
`e44849f`, `dd7d9cb`). The record: F5b's dated entry *Sitting 5, half two* and F6b's *Sitting 7, the walk on 7100*.

**Ruled by Rich, 2026-10-09 11:24** (`6a4ae2a`): **m167, yes** (a follow-up); the whole-branch review's **I1, (a)** (a
follow-up after F5b; not a minor: F5b's *Decided by Rich*).

**Found and fixed on 7100:** the assessment's card said *"We couldn't suggest answers just now"* while our agent worked
(`be5c376`).

**Seen on 7100 and not reached:** m141 and m142 hold (F5b's entry); m167's case (no attribute flagged unread); I1's case.

**Ours, for Rich:** the click's new words, **approved as built** (`e44849f`).

**New:** m187–m189, *Still true*, above; FE-57 and FE-58 (`api-findings.md`).

### 2026-10-13 — W1: m167 at Rich's word; m141 measured; m104, m130 and m131 confirmed (`manifest-app-m167`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord3`, the second coordinated run's job W1 (`plans/2026-10-13-coordination-2.md`, its row). Rich's
decisions: manifest's `docs/superpowers/2026-09-30-decisions.md`, the entries of 2026-10-09 11:24 (`6a4ae2a`: *m167, yes*)
and 2026-10-13 16:01 (`c0f969e`: his answer 7 places W1). Built in the worktree `manifest-app-w1` on `w1-m167`, from `387138b`.

**Fixed** (test-first, each new test watched red first):
- **m167** (`4d944e1`): a change from *[Take it out]* keeps its attribute's name in the conversation's piece
  (`Piece.attribute`, folded from its `asked` message, as the page has sent it since A6), and hands it to **the change
  planner** (its own line in what it is given, *"…for you to know which one they mean, never to be written"*; the prompt's
  new line says the name is for knowing which detail they mean, never written) and to **the lead** (*"The detail it stops
  asking UBC for, by its name in manifest.yaml's auth.attributes: …"*). A name like code the planner writes into a part
  anyway (`givenName`, `eduPersonPrincipalName`) is asked once more, m143's rule, and the second answer kept; a name that
  reads as a plain word (`mail`, `sn`, `uid`) asks nothing more, as m143's printed names. **No new faculty words**, and the
  state frame's `PieceView` does not carry the name. The two tests that passed before the code (no detail told for any
  other change; a plain-word name asks nothing more) went red under their own mutation.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **The lead is handed the name too** (said to `manifest-coord3` before the commit; it had no objection). Rich's ruling names
  the planner, and the planner writes the plan in words, never the name, so only the lead, who edits manifest.yaml's
  `auth.attributes`, can act on which one. Rejected: the planner alone (the lead would still map *"their first name"* to
  `givenName` from words, and *"one more thing about each person"*, ours for a name we have no words for, to nothing).
  Changing course: one line in `lead.ts`'s `pieceOf`, and the round's `attribute`.
- **A plain-word name is not held out of the plan**: m143's `namesIn` decides what reads as code. Rejected: every
  attribute's name as a whole word (a plan saying *mail* in plain English would be asked again). Changing course: hand the
  name to `slipsIn` beside `namesIn`'s.

**Closed without code:**
- **m141**, measured within its deadlines on 7100 by A8's walk (F5b's entry *Sitting 5, half two*): *No longer applies*.
- **m104, m130 and m131**, confirmed closed by A4 (`9c18ac4`, `89c5106`; `7d8542c`): already in *Already fixed* and in no
  open table; nothing to move.

**The gates:** 3327 tests in 118 files, twice under FREE (3318 before, and m167's nine); typecheck, lint, and prettier on
the files touched. No acceptance script or walk: no page changed, and what changed is read only by a model.

**Not seen:** whether the real planner keeps the name out of the plan, and the lead takes the right attribute out: 7100's,
where the platform flags an attribute unread (A8's walk flagged none). Today `auth.attributes` is a catalogue of five, each
with words of its own, so `uid` and `eduPersonPrincipalName` cannot both be asked yet.

**Ours, for Rich:** no new words. **New:** none.

### 2026-10-13 — a ninth round: m64, and the A5–A8 cards' cluster that needs no new words (`manifest-app-minors9`, the second coordinated run's W3, mock mode only)

**Who asked:** `manifest-coord3`, the second coordinated run's job W3 (`plans/2026-10-13-coordination-2.md`, its row). Rich's
decisions: manifest's `docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-13 16:01 (`c0f969e`): his answer 7
placed W3 with *"the ninth minors round's batch as listed"* (m64, the A5–A8 cluster m151–m186 needing no new words, the
tests-only m150, m156, m160, m164; not the new-words, 7100-only, store-change or L minors). Nothing of his was asked or taken
here. Built in the worktree `manifest-app-w3` on `w3-minors-9`, from `387138b`; rebased onto `90c9d4f` (W1's m167 and its
sweep, no conflict) before the gates; merged by fast-forward. The platform's HOLD (A1 sitting 1's `[M5]`, 16:25–16:43 PDT)
held the second batch's red runs until its FREE.

**Fixed** (each test-first, red seen first; *Already fixed*, above, has the rows):
- **m64** (`14eb891`): `check-keeping.sh`'s check 1 is judged by the first answer's `until`: with 30 days or more left, the
  second hand-over is `200 current`; with fewer (the mock's every token expires `2026-12-18T09:00Z`, so from 18 November),
  `201` again, the same `until`. `EXPIRES_AT=<time>` hands the token as expiring then, for its control. And the page never
  revokes as old the token id it has just minted (the mock mints one fixed id): a new `watch.test.ts` case.
- **m150** (`580d25e`): found. `open()` returns at *Going live*'s heading, which is drawn while the page is still loading,
  before its first read's effect is sure to have run; RTL's trailing `setTimeout(0)` can beat React's `setImmediate` under
  the suite's load, so the baseline was 0 and the press's read made two. Counted once the page has read (its button needs
  the reading).
- **m151** (`9678802`): `useFocusTo` (`change/press.ts`), a keyed `useFocusBack` for a card with several presses: on the
  assessment's card and a registration's, a press that fails gives the focus back to its own button, **only if it was
  lost** (m4's rule); a draft drawn by *[Start]* or *[Draft it again]* takes it to the draft's first sentence (*"We've
  filled in…"*, *"What it asks UBC for"*, focusable by script alone); our agent failing by itself takes nobody's.
- **m152** (`fc61b41`, `62d024a`): our agent's request from someone our kept members do not name reads the members again
  with its token (m82's, Rich's *"Re-read on a stranger"*), so what is kept is theirs to read and save; the card's first
  read refused `404` asks our agent instead of saying it failed.
- **m153** (`cda0261`): a refused save is kept to save again as they leave the field, at the next read, and when our agent's
  request answers, never over newer words of theirs.
- **m155** (`c0b9c4a`): *"Every question needs an answer…"* is said once our agent's suggestions are in (or will not come),
  never while it is still at work; each field still empty is `aria-invalid` and described by it. No visual mark: that is a
  design-system change, left.
- **m156** (`259b989`): why a hand-back is told by day: a 3 pm send against the Office's noon stamp (red under a by-time
  control), and an 8 pm send already the next day in UTC (red under a by-time and a by-UTC-day control). *The commit's
  message says both are red under both; the 3 pm one is not under the by-UTC-day control (the review's Minor 10).*
- **m157** (`c781a6f`): our agent's token is revoked once its request answers (our server ends the session before it
  answers), and one minted for a `409 SUGGESTING` is never left unused on *Agents* for a day.
- **m158** (`fc61b41`): the page hands the draft's `fromCommit` in `DraftView`, and our agent reads the app's tree there
  (`Source.tree`'s optional `ref`).
- **m159** (`17ad9f5`, `fc61b41`): the answer's 2,000 is never in the schema the model writes to (strict mode would cut
  mid-word, ORIENTATION §7) and an answer past it is dropped alone; a section's facts are clipped to 40, one over 500
  characters dropped, never the request refused.
- **m161** (`fc61b41`): a committed `.env`, a key and `.npmrc` are never read by our agent.
- **m162** (`17ad9f5`): a brand's case (*iPhone*, *eBay*) and an email address whose domain ends like a file are a person's
  words: a name like code needs two lower-case letters before its turn, and addresses are set aside before the file test.
- **m163** (`8b2feca`): the assessment's card says *"…you answer the rest."* only while the step is theirs.
- **m164** (`d246673`): check 2 takes the first look that **missed**, check 5 the first that **answered**.
- **m165** (`4f952bf`): a commit read that fails keeps the reading before's word on the same step's same draft
  (`generatedAt`), so a draft just called changed is never offered to send.
- **m166** (`c17b97b`): a registration run out and drafted again keeps *"Its registration has run out."* with *"Check it again
  and send it."*; one the Manifest team handed back to UBC's questions or to its lapse says the team handed it back, as the
  email does, told by the Vancouver day (the team's submission is stamped at noon of its day, as the assessment's: S1, M1).
- **m169** (`f11c2fa`): a change already built is left out of `changeForAttribute`, so *[Take it out]* starts a new one.
- **m170** (`9678802`): only the attribute being taken out says *"Opening a conversation"*.
- **m175** (`1770b61`): while the detail card waits, production's registration is read again every minute
  (`DETAIL_READ_MS`), a failed read keeping the card, none while a press reads.
- **m180** (`1e95652`): the new detail's card writes its apostrophes curly, as F5b's wait lines and its chips do (*"UBC’s
  identity team"*, *"hasn’t"*, *"they’re"*); `words.test.ts` holds the card's every sentence to it.
- **m181** (`1770b61`): the detail card's press refused `LAUNCH_NOT_CWL`, `LAUNCH_DRAFT_STALE`, `LAUNCH_PIA_NOT_APPROVED`,
  `LAUNCH_STAGING_NOT_REGISTERED` or `LAUNCH_DRAFT_REQUIRED` is read again and said in A6's words (F5b's `READ_AGAIN`,
  exported, and its stale draft's), with no reference and no *Try again*.
- **m182** (`84e73eb`): the band reads each app's history once per request.
- **m184** (`4f952bf`): an assessment drafted with nothing on trying-out is held against `getSpec`'s commit, which is what the
  contract says its `fromCommit` then is.
- **m185** (`1e95652`): one working word, *"Sending it to the Manifest team…"*, on every card (the assessment's had no
  ellipsis).
- **m186** (`259b989`): the done-on-record, unmet-on-checklist case is production's alone: the platform's `piaItem` answers
  an approved assessment `met`.

**Found already fixed:** **m160**, by A8's `be5c376` (the 7100 walk's StrictMode read); its test went red under a control
(the in-flight branch removed). **Written up instead:** **m178** as **FE-59** (`3466ac7`, `api-findings.md`):
`iam_registration.recorded` names no `changeRequestedFrom`, so an administrator's change filed with UBC reads as UBC's
questions; asked, the event carries it (`manifest-coord3`: an API gap is a finding, and whether the platform carries it is
Rich's). m178 stays open, pointing there.

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m151**: a draft drawn takes the focus to its own first sentence, so a screen reader reads on in order. **Rejected:** the
  first field (it skips what Manifest filled in, and our agent's words land in it), and the first button (on a registration
  that is *[Take it out]*, before what it asks is read). Changing course: the one place each card names `drawn`.
- **m152**: both halves (our server reads the members again; the card asks our agent on a `404`), rather than one. The
  re-read runs **whenever the asker is not among the kept members, none kept included** (m82 reads only when some are kept):
  the row names *"before the keeper read the members"*.
- **m155**: no visual mark on an empty field: the design system has no error state, and colour alone is not allowed.
- **m159**: an over-long answer is **dropped** (the field empty, *"We couldn't suggest an answer…"*), never clipped mid-word.
- **m165**: kept on **every** reading, not only a quiet one (m139 kept decisions only on quiet readings because a decision can
  change and a reading they asked for says its trouble; a commit read's failure is said nowhere, and keeping *changed* is
  never less safe than claiming nothing).
- **m166**: a handed-back registration is the person's **to check and send** (the platform sends from UBC's questions or a
  lapse as it is), as a handed-back draft is.
- **m169**: `built` is finished; a `failed` change stays found, to carry on.
- **m175**: every minute, while the card waits: one read; a wait of days.
- **m180**: curly, F5b's and the chips' (the registration card's are all curly); `building.detail`'s sentences changed, the
  steps' and the chips' not. The walkthrough's copy of the words is not touched (typography only).
- **m185**: the ellipsis form, as most working words have.

**The review** (a fresh read-only reviewer over `387138b..3f24139`, the round's first nineteen commits, running nothing): **no
Critical**; nothing of Rich's taken, no new words, no infrastructure shown, no launch record read by our server, no token
logged. Fixed after it, each test-first or under a control: **I1** (`5dd9135`: in StrictMode both first reads are refused
`404` for a stranger; the second, while our agent's own request was on its way, drew *"We couldn't suggest…"* with a report:
a read refused while that request is out now says nothing); **I2** (`5dd9135`: m157 revoked when our deadline or the edge's
empty 5xx cut the request, while our server might still be using the token: revoked only once our server has answered);
**Minor 3** (`a9d7b0e`: m170 let a second *[Take it out]* start mid-request: the other waits, disabled, and a change opened
after the card has gone navigates nowhere); **Minor 4** (`5dd9135`: m153 could save an older answer over a newer one already
saved: a refused save is kept again only while it is the latest handed); **Minor 5** (`59717ba`: m175's read begun before a
press and answering after it drew over the press's: a press counter); **Minor 6** (`7c18b0e`: m165 kept a verdict wholesale,
hiding a *drafted before approval* this reading could tell: only *changed* is kept); **Minor 7** (`a22c164`: m161 broadened to
every `.env*`, `.netrc`, `.pgpass`, keystores and names like credentials, secrets or a service account); **Minor 8**
(`a22c164`: m158 refused the request for a `fromCommit` that was not a commit's id, and failed on one no longer found: both
read the newest); **Minor 9** (`a22c164`: m162 still dropped *macOS* and *myUBC*: a name like code needs a lower-case letter
after its turn). **Minor 10** is the m156 commit message's overclaim, recorded above, not rewritten. **Its declined list,
ruled:** m166 on the same Vancouver day as the team's noon stamp still reads as UBC's questions (the day rule's limit, as the
assessment's); m64's `current` path in mock mode still revokes the mock's fixed id (the next visit mints again); the mock
past 18 December (its token expired; not this minor's); m181's *"Drafted before the assessment was approved."* on a card that
has just drafted (the words the row asks to reuse, reachable only in a race); m155's *[Send]* held with no sentence while our
agent works (its working chip says why); m159's other bounds (gaps, asks, titles) still refuse (the row names facts); m162's
address-shaped file names (contrived); `useFocusTo`'s callback refs re-attached each render (harmless); m175's effect's
dependencies (as its neighbour's): **all left as they are.**

**Controls.** Every new test red against the code before it, but the guards green by design, each then red under its own
control: m151's someone-elsewhere-keeps-their-place (the `lost` check removed) and our agent's own failure taking no focus,
m152's kept member never read again, m156's two cases (by time; by UTC day), m158's no-commit case (a ref always named),
m162's still-dropped names (no camelCase check; an address swallowing the sentence), m165's any-draft case, m166's 3 pm case
(by time), m175's stopped clock. **Written after their fix, so seen red only under a control:** m153's newer-words guard and
its retry when our agent answers, m155's failed-agent case. **Further controls on tests red first:** m153's retry at a read,
m158's commit check, m159's 40th fact, m161's pattern made too broad, m165's nothing kept (run again after the review's Minor
6), m175's failed read said as failed, the review's Minor 5 (the counter ignored). m150's control made the page's first read
20 ms late: the old form *"expected 2 to be 1"*, the flake's own shape. `control.py` and `control-m150.sh` in the session's
scratchpad; every source restored by hash.

**The gates:** at `a22c164` (rebased), `pnpm test` **3396 tests in 118 files, twice under FREE** (17:04–17:05; 3327 at
`90c9d4f`: 69 new), `pnpm typecheck`, `pnpm lint`, prettier on every file touched (the shell script aside), all clean.
Contract 1.8.0, unchanged.

**The acceptance**, in mock mode, from the worktree on a fresh `.data`, against our mock from the worktree (main's trees
stopped by pid at `manifest-coord3`'s *"7105 is yours"*, 17:06): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8,
`check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 13, `check-keeping.sh`
8 + 12 (17:07–17:11), then the mock at `drafted` and `check-clocks.sh` 9/9 (17:13). **m64's control:** `EXPIRES_AT` 20 days
out, the new check 1 green (`201` again, the same `until`), `387138b`'s red (`201 {"kept":null}`). **m164's control:** the
fall stamped a look early, the new check 2 green, the old red (its first miss an answered look). Our server's log held no
`FOREIGN KEY` or `INTERNAL`. Its database is kept as `app-w3-minors9-acceptance.sqlite`. Main's mock mode restored from the
main checkout (17:15) and both ports handed back.

**No walk in a browser**: the GO asked none; the cards' states and focus are held by their tests (jsdom).

**Ours, for Rich:** no new words. **Left, needing new words** (his to see): m154, m168, m171, m173, m174, m176, m177, m179.
**Left, needing a decision:** m178 (FE-59). **Not this round's:** m140, m145 (new words), m142, m187–m189 (7100), m97, m183,
m68 (store changes), the L ones, and the lists before.

### 2026-10-13 — a tenth round: the minors that needed new words, and A2's (i) (`manifest-app-spare`, the second coordinated run's W6, mock mode only)

**Who asked:** `manifest-coord3`, the second coordinated run's job W6, added by Rich at ~18:14 (manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-13 16:01, `c0f969e`, and its appended ~18:14 words, `40c0f82`,
item 4: *"A TENTH MINORS ROUND NOW, in mock mode, beside the run: m145, m140, m154, m168, m171, m173, m174, m176, m177, m179
and A2's (i) — the words drafted by us, his to read after"*; A2's (ii) NO). Built in the worktree `manifest-app-w6` on
`w6-minors-10`, from `38f6f1b`; merged by fast-forward. Nothing of his was asked or taken here.

**A2's (i), Rich's yes** (`41c5d38`, `0c95602`): *Keeping watch* tells an app's owners when a model their app's own AI uses is
withdrawn. **Checked first:** the platform's `ai.models_withdrawn` (its start's sweep of running apps' AI keys,
`ai/app-key-sweep.ts`) is published on the project's stream, which a token reads with `project:read` alone and filters by no
type (`api/routes/events.ts`): our watch token reads it, so **no finding**. `happeningOf` reads it as `models-withdrawn` (where,
and whether the key was revoked; the models never named); a line of what happened wherever it was, the live address's only
once the app went live (before it, the dry run's); and an email to every owner for the live address alone, once live
(Decision 15's rule), linked to the Overview: one per app per hour (the review's Minor 3), judged live by the event's own
time (Minor 4).

**Fixed** (each test-first, red seen first; *Already fixed*, above, has the rows):
- **m140** (`384fc86`): the round's own "no model" is its own refusal, `BUILD_MODEL_NONE`, chipped *"Waiting on Manifest"* (as
  FE-37's `SIGN_IN_REFUSED`); a model the gateway refuses keeps the administrator's wait.
- **m145** (`a1e46f0`, `41eb210`): `questionsOf` reads `pending_action.created`'s `object` (`asksOf`, as the card's `saidOf`
  reads it), and the owners' email says the act in the card's words, with its honest line where it has one. The band says the
  action, as before (its need's fields named, so the object never reaches it).
- **m154** (`6e57baa`, `40b131a`): `OurRefusal` keeps the allowance our server sends; the assessment's card says whose month
  and when it resets, or A1's sentence for no model, with no report and no *Try again*. Our own "no model" is now
  `SUGGEST_MODEL_NONE` (the review's I1): the platform's or gateway's `MODEL_NOT_AVAILABLE` passed on, and a budget refusal
  naming no allowance (a session's cap), stay failures as before.
- **m168** (`f883f9b`, `41eb210`): with `usedAtTruncated`, nothing found is said as that.
- **m171** (`27fca13`): `returned` keeps its `environment`; the hand-back email says which registration.
- **m173** (`c4ac4da`): `lineOf` reads production's registration from the kept history (`waitsOnOf`, moved beside it from
  `apps.ts`); the holder gains `waitingOn: 'team' | 'ubc'`, absent otherwise.
- **m174** (`27fca13`, `41eb210`): `changeAskedOf` tells a change of the live registration (sent from `active`; filed as a
  change request; sent from UBC's questions while in force, the review's Minor 8) from a first registration or a renewal; after
  the launch, UBC's answer to a change is said as the change's to the owners not told of their own work, linked to the
  Overview. D14.5's own rule is unchanged.
- **m176** (`27fca13`): FE-47's change handed back is emailed to the person of each conversation stopped for a new detail
  (`handedBackEmails`), linked to it; they are not sent the owners' hand-back too, and their wait begins now.
- **m179** (`bd90b22`): `alsoOf` reads what else a change drafted from the live registration would do (a registered detail
  dropped; the sign-in or sign-out address moved from what UBC registered, once registered); D14.1's rule covers them: a
  press that finds either sends nothing, names it on the card, says so, and the next press sends what the card names.

**Written up instead:** **m177** as **FE-60** (`3ba0cab`, `d22dc01`): no event carries `requestedAttributes`, so our server's
history cannot tell one detail's change from another's; asked, `iam_registration.sent` and `.submitted` carry it, as FE-59
asks of `recorded`. m177 stays open, pointing there (now L). **Placed by Rich** in A1's sitting 5, beside FE-59 (~18:41,
manifest `71928a2`), inside contract 1.9.0: W4's adoption reads it.

**Ours, for Rich** (his to read after; every one new):
- A2's (i), the line: *"A model it uses for your students is no longer allowed with the information it holds"* (or *"…on your
  trying-out address"*, *"…on your draft address"*); revoked: *"Its AI stopped working for your students: the models it uses are
  no longer allowed with the information it holds"*. The emails: *"<App>: a model it uses is no longer allowed"* · *"Since 10:03am
  on 1 October, a model <App> uses for your students is no longer allowed with the information it holds. Anything in it that
  uses that model is refused; the rest still works. You can ask us to change it to a model that's allowed, from its page:"*;
  revoked, *"<App>: its AI stopped working for your students"* · *"Since …, the models <App> uses for your students are no longer
  allowed with the information it holds, so its AI has stopped working. The rest of it still works. You can ask us to change it
  to models that are allowed, from its page:"*.
- m140: *"We can't build this app yet: none of the AI it may use is one we build with. That's Manifest's to put right, not
  yours. Nothing is lost."*
- m145: the email's act, the card's words: *"…asked to make Test Colleague a helper on <App>."*, *"…add someone with the CWL
  login jdoe to <App> as a helper."*, *"…take Bob Helper off <App>."*, *"…let your students have a version of <App>."*, *"…put a
  version of <App> on your trying-out address."*; and its lines *"We can't tell who that is."*, *"It isn't a version of <App>."*
- m154: *"You’ve used your $10.00 AI allowance for this month, so we can’t suggest answers until it resets at <when>. You can
  write them yourself meanwhile."*; *"We can’t suggest answers for this app: none of the AI it may use is one we write with.
  That’s Manifest’s to put right, not yours. You can write them yourself."*
- m168: *"Your app asks UBC for <their first name>, but we found nothing that uses it in the part of your app we could read. If
  you’re not sure, leave it in. UBC’s identity team will ask why it’s needed."*
- m171: *"The Manifest team handed back the request to register your trying-out address (your students' address) for <App>
  with UBC's identity team, unsent. They'll be in touch about why. Check it, then send it again, on Going live:"*
- m173: *"Waiting for '<title>' to finish, which is waiting on the Manifest team."* / *"…on UBC’s identity team."*
- m174: *"UBC's identity team answered (asked about) the request to change what <App> asks about the people who sign in. What
  happened is on its page:"*
- m176: *"The Manifest team handed back the request about the new detail "<title>" needs for <App>, unsent. They'll be in touch
  about why. You can ask again from the conversation:"* (subject: the owners' hand-back's).
- m179: *"It also stops asking UBC’s identity team for <their last name>."*; *"It also changes where people come back to after
  they sign in or out."*

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **A2's (i)**: an email for the live address alone, once live; a line for every address. **Rejected:** an email for the draft
  and trying-out addresses too (three a start, of addresses no student uses: Decision 15's rule); a need on the band for a
  revoked key (Rich's (i) asked for telling; (ii) was no). Changing course: `emails.ts`'s one case.
- **m145**: a version undated in the email. **Rejected:** reading the release (a fourth read for the watch token, against F6's
  Global Constraints, `launch-actions.test.ts`). The band unchanged (the row names the email).
- **m154, m140**: our own codes, as A1's `PLAN_MODEL_NONE`. **Rejected:** keying on the status (a code says what it is).
- **m174**: a change told from a renewal by production's newest send or filing (`changeAskedOf`), and D14.5's trigger left as it
  was. **Rejected:** the change's words for every post-launch answer (a renewal is no change).
- **m179**: not sent until the card names it, then sent at the next press, as D14.1's new detail. **Rejected:** refusing to send
  (a dead end: the newest manifest always drafts the same).

**The review** (a fresh read-only reviewer over `38f6f1b..3ba0cab`, running nothing): **no Critical**; C3 held, older shapes
safe, every test red without its fix. Fixed after it, each test-first or under a control: **I1** and **Minor 9** (`40b131a`,
above); **Minor 3** and **Minor 4** (`0c95602`); **Minor 6** (*"a version"*, never *new*: a version of this app may be an older
one, put back), **Minor 7** (m168 asked a faculty member to check code they cannot read) and **Minor 8** (`41eb210`); **Minor
10** (`d22dc01`: FE-60 first overstated the wait: the platform refuses a second draft while one is out, so the harm is what the
person is told). **Recorded as minors:** **m190** (Minor 2: our server's chip, the band and the keeper's emails know no refusal
code, so a wait that is Manifest's or an administrator's is *needs you* outside the building screen; true before this round
for `SIGN_IN_REFUSED` and the `ADMIN` codes) and **m191** (Minor 5: an open waiting page keeps its holder's old clause until
its next frame). **Its declined list, ruled:** the sentences' style (Rich's, after); m177 unbuilt (FE-60); no band need for
A2; no email for a draft or trying-out address; *asked about* for an administrator's own filing (FE-59's); m171's production
hand-back to UBC's questions after the launch still linking Going live (before this round, outside m171); D14.5's and m176's
emails to a waiting person whose detail was not the change's (FE-60's); `historyOf` per frame in `lineOf` (the chip already
reads it); an agent's address-only change called a change to *"what <App> asks"* (our page never sends one): **all left as
they are.**

**Controls.** Every new test red against the code before it, but the guards green by design, each then red under its own
control: A2's live-only line and launched-only email; m140's chip; m145's keeper wiring (the object dropped); m174's renewal;
the review's Minor 8 (its clause removed; its lapse branch removed). Every source restored and the suite run again after.

**The gates:** at `d22dc01`, `pnpm test` **3454 tests in 118 files, twice under FREE** (18:56:17, 18:56:36; 3396 at `38f6f1b`:
58 new), `pnpm typecheck`, `pnpm lint`, prettier on every file touched, all clean. Contract 1.8.0, unchanged (F16(b)'s mock
change, manifest `0c7a2a3`, beside it). **Rebased** onto `82e20ea` (W2's I1 (a), merged at `55771e0`, and the coordinator's
sweep: one conflict, this file's *Still true* tail, both kept) and FE-60's placement recorded (`95c3326`): `pnpm test` **3481
tests in 118 files, twice under FREE** (20:34:02, 20:34:20, after the platform's sitting 3 HOLD), typecheck, lint and prettier
clean.

**The acceptance**, in mock mode, from the worktree at `d22dc01` on a fresh `.data`, against our mock from the worktree (main's
trees stopped by pid at `manifest-coord3`'s *"7105 is yours"*, 19:05, after W2 handed them back): `check-seeing.sh` 8/8,
`check-going-live.sh` 8/8, `check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh`
10 + 13, `check-keeping.sh` 8 + 12 (19:06–19:10), then the mock at `drafted` and `check-clocks.sh` 9/9 (19:11; its request log
must exist before it runs: the mock writes it at its first request). Our server's log held no `FOREIGN KEY` or `INTERNAL`. The
mock streams no `ai.models_withdrawn` and no registration event, so A2's (i), m171, m173, m174 and m176 are seen in their tests
alone. Its database is kept as `app-w6-minors10-acceptance.sqlite`. Main's mock mode restored from the main checkout (19:13)
and both ports handed back. **Again on the rebased tree** (`95c3326`, at `manifest-coord3`'s second grant: W2's and this
round's `words.ts` met there first), a fresh `.data`: seeing 8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12,
together 10 + 13, keeping 8 + 12 (20:35–20:39), `check-clocks.sh` 9/9 (20:39); no `FOREIGN KEY` or `INTERNAL`; kept as
`app-w6-minors10-acceptance-2.sqlite`; main's mock mode restored (20:41).

**No walk in a browser**: the GO asked none; the cards' and emails' words are held by their tests (jsdom and pure).

**Left:** m177 (FE-60), m178 (FE-59); m190, m191 (new); m142, m187–m189 (7100); m97, m183, m68 (store changes); the L ones, and
the lists before.

### 2026-10-14 — W4: m177 and m178 closed by contract 1.9.0's landing, with FE-4's overlap (`manifest-app-190`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord3`, the second coordinated run's job W4 (`plans/2026-10-13-coordination-2.md`, its row): contract
1.9.0 adopted (A1's sittings 4–6, closed at manifest `56c0a03`) and FE-4's overlap. Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md` — `c0f969e` (answer 7), `40c0f82` and `71928a2` (FE-59 and FE-60 in A1's sitting 5),
and, decided by `manifest-coord3` under his delegation for his review, `67fa118` (how our server tells an exit's Incident) and
`3a94028` (the words once the platform has stopped replacing). The record: [`research/2026-10-14-contract-190-adoption.md`](./research/2026-10-14-contract-190-adoption.md).

**Closed** (each test-first, red seen first; `5716eb8`):
- **m178** (FE-59 landed): a `recorded` `change_requested` with `changeRequestedFrom: 'active'` is the Manifest team filing a change
  with UBC: UBC's to answer in the chip and the band (`changeWaitsOf`, since the filing), a change asked of the live registration
  (`changeAskedOf`), and a line *"The Manifest team sent it on to UBC's identity team"* (✓ words), never *"UBC's identity team asked
  for a change"* nor its owners' email (the review's Issue 5). From `submitted`, and before 1.9.0, as before.
- **m177** (FE-60 landed): a change out that does not ask for a round's detail still holds the round (the platform refuses a draft
  while one is out, so the chip's wait is true), but the detail card says *"Another request is with the Manifest team"* (or *UBC’s
  identity team*), with F5b's days, and *"This one can be asked for once that’s answered."*; and when that change is answered or
  handed back, its person is emailed *"<App>: you can ask for the new detail now"* — never that theirs was answered or came back.
  Not reached: an administrator's direct filing names no detail on its event, so it is every round's, as before.

**Ours, for Rich:** m177's three card lines and its email (subject and two bodies); the rest of W4's words are in its record.

**New:** m198, m199 (*Still true*, above).
### 2026-10-14 — W7: owners told once when their app runs one copy short (`manifest-app-w7`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord3`, the second coordinated run's job W7, a small follow-up of W4's, at Rich's *"Re: 3: yes"*
(manifest `8e04181`, 07:31 PDT) on the case `67fa118` left open. The record: the addendum to
[`research/2026-10-14-contract-190-adoption.md`](./research/2026-10-14-contract-190-adoption.md) (Decisions 11–14, the review).

**No minor closed.** **Ours, for Rich:** the line *"One of its copies kept stopping, so we stopped starting it again. Your students
could still reach it."* and the email *"<App>: running one copy short"* / *"Your students can still reach <App>, but since <time> on
<day> it has been running one copy short: one of its copies kept stopping, so we stopped starting it again. It gets every copy back
the next time a version reaches your students. What happened is on its page:"*

**New:** m200–m203 (*Still true*, above), from its fresh review.

### 2026-10-14 — W8: the lead's change-round loop, the stall guard for a model that pauses, plans on the capable model, *Something else* (`manifest-app-w8`, the second coordinated run, mock mode, then 7100)

**Who asked:** `manifest-coord4`, the second coordinated run's job W8, at Rich's *"We definitely need to make a note to fix this
behaviour. This seems fundamental to the app working."* (manifest `e2377ab`), `72a5c3e` (sol's stall) and `5fad350` (W8's scope,
under his delegation). The record: [`plans/2026-10-14-w8-the-leads-loop.md`](./plans/2026-10-14-w8-the-leads-loop.md).

**No minor closed.** W5's finding 3 (*Something else* kept selected when the names arrive) fixed as part 4, never a numbered minor.
**Ours, for Rich: no new words** (the lead's prompt is the model's).

**New:** m204 (*Still true*, above), from its fresh review.

### 2026-10-14 — F7 sitting 1: their agent's work, on our server (`manifest-app-f7-s1`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord4`, at Rich's *"1-3 early, the rest with BP"* (manifest `2b3dd6d`). The record: the plan's dated entry,
[`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md).

**No minor closed. No new words.** The fresh review's I1 and I2 fixed (`1bf8195`); **I1 amends F6b's plan item 5** — someone taken off
an app now has only their own agents' ids forgotten, their conversations' and privacy answers' staying ours — a ruling for Rich's review.

**New:** m205–m210 (*Still true*, above), from its fresh review.

### 2026-10-14 — F7 sitting 2: their agents on the page (`manifest-app-f7-s2`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord4`, at Rich's *"1-3 early, the rest with BP"* (manifest `2b3dd6d`). The record: the plan's dated entry,
[`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md).

**No minor closed.** The fresh review's Minors 2 and 3, re-graded Important by their effect (a stale *"working on it too"* through an
outage; the line moving [Ask for it] under the pointer), fixed. **New words of ours, for Rich:** the plan's entry.

**New:** m211–m219 (*Still true*, above): eight from its fresh review, one found at FREE.

### 2026-10-14 — F7 sitting 3: the presets and the powers line (`manifest-app-f7-s3`, the third coordinated run, mock mode only)

**Who asked:** `manifest-coord5`, at Rich's *"F7 sitting 3"* (manifest `6c9949a`, his answer 2) and F7's place, *"1-3 early, the rest with
BP"* (`2b3dd6d`). The record: the plan's dated entry, [`plans/2026-10-13-f7-start-your-agent.md`](./plans/2026-10-13-f7-start-your-agent.md).

**No minor closed.** The fresh review's I1 (F6b's 7100 walk pressed a box *Build* no longer shows) and its Minor 5, re-graded Important by
effect (the powers line not heard by someone tabbing to [Make it]), fixed. **New words of ours, for Rich:** none beyond the design's §11.

**New:** m220–m224 (*Still true*, above): five from its fresh review, two of them from its *declined to judge*.

### 2026-10-14 — an eleventh round: today's m204–m223 and the older minors that need no new words (`manifest-app-minors11`, the third coordinated run's MIN11, mock mode only)

**Who asked:** `manifest-coord5`, the third coordinated run's job MIN11 (`plans/2026-10-14-coordination-3.md`, its row), at Rich's
answer 2 (manifest `6c9949a`: *"An eleventh minors round"*; his delegation continues): today's m204–m219 and the older open minors
needing **no new words**; any needing new words listed for Rich, not built; the 7100-only ones (m142, m187–m189, m111, m92) left to
W5B. **Decided by `manifest-coord5` under his delegation** (in its ledger, for his review): m97's store change built here (the earlier
rounds' *"store changes"* exclusion was the second run's brief's, not Rich's); m199 written up as **FE-63**, the number its; m220–m223
(F7 sitting 3's, found after the GO) taken last, m224 left for his click. Built in the worktree `manifest-app-minors11` on `minors11`
from `ea5f5a3`, rebased onto `86cae81` and `4d413b4` (no conflict). Five read-only subagents first read every older open minor against
the code. **Written under GT2's HOLD** as tests and fixes, run red (the fixes stashed: 49 red) then green in the FREE window.

**Fixed: forty-six, and m68's second read**, each test-first (*Already fixed*, above, has the rows and commits): the server's fold of their agents' work
(m205–m210); the agent pages and Conversations (m212–m219 but m211, and m216); *Agents* (m146, m147, m149, m220–m223); the round
(m204, m36, m54, m55, m56, m58, m60, m198); the words guard (m57); the keeper and our API (m148, m183, m190, m191, m202, m203, m68's
second read, m97 with **store version 10**, `member_names`); trying out and going live (m20, m21, m22, m23, m196, m197); another's
conversation (m88, m90); the design system (m195).

**Found already fixed:** **m24** (`842a403`). **Written up instead:** **m199** as **FE-63** (`0b53175`): FE-62's second half marks a
replacement on its events only, which the page never reads; asked, the instance or its Incident says so. Carried to B by
`manifest-coord5` before its Task 5.

**Ours, for Rich — none built.** Left, needing new words (each with the words we would propose): **m211** — *"Started building it."*
for a `building` act `getBuild` does not answer `running` (a plan gap: the design's own words); **m89** — *"Waiting for '<title>' to
finish, which is waiting for <Name>. It starts by itself."*, *"<Name> is working on it: <title>. It starts by itself."*; **m91** — *"You
stopped it."*; **m200** — *"<App>: running two copies short"* / *"…two of its copies kept stopping, so we stopped starting them
again…"* / *"Two of its copies kept stopping…"*; **m201** (changes W4's approved words) — *"It stopped, and starting it again didn't
work, so we've stopped trying."*, and the one-copy-short forms alike. **For his nod:** m88's *"Sam started this."* said alone (its own
first sentence, `together.startedAlone`). **Left, needing a decision:** m59, m61, m75 (as their rows say), m68's bounding, m7 and m8
(his eye at a click), m205's plan note (the same deployer's failed-then-healthy as two acts: its date fixed alone), m128 (at his review
of `close-out.sh`), m224 (his click).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m205**: dated by the instance that answered (D7.3's *"at its first"* kept for a run that answered first). **Rejected:** two acts
  (Rich's, on the plan).
- **m208**: narrowed to a valid `PendingObject` (a member's `userId` kept; a PUID or an id the request named someone by, never).
- **m190**: the page's set, *unreachable* included, as the minor asked (the review's Minor 6: an unreachable stop is no longer *"we
  need you"* by email; the page's chip already said *Waiting on Manifest*). **Rejected:** the refusal codes alone.
- **m212**: our server's `/minted` read when it tells nothing of an id. An expired watch's id typed by hand still reads as theirs (the
  review's Minor 3): a watch's id is never shown anywhere.
- **m215**: a build keeps the read before's state until its new read answers (a minute old at most, as between reads), so the line
  never flickers off as it reads; a failed read forgets it.
- **m183**: an app's newest three drafts held (by when, never the time handed) and the newest answered, the carry-over's source; an
  answer whose gap is in neither is not carried.
- **m204**: a head moved by someone else's identical commit counts too (the review's Minor 8: the same files, whoever committed them).
- **m197**: held against the reading before the press; a version moved in the seconds between costs one more refused press (the
  review's Minor 10).
- **m223**: a preset sent in its own order, the order its sentence says (the platform keeps the order sent); the boxes in `MINTABLE`'s.
  Amends F7's plan line *"each in MINTABLE's order"* for the presets.
- **m20**: trying out alone: going live already asks only for what is still not set at its next press.

**The review** (a fresh read-only reviewer over the whole round, running nothing): **no Critical**; **I1** (m58 with m36 and m60: a Stop
mid-answer, then Carry on within a minute, and the cut answer's late cost read wrote the stopped leg over the new one) and **I2** (m57's
*"committed to"* let *"Changes committed to main"* through) fixed test-first; **Minors 4, 5, 7, 9, 11, 12** fixed (m54's reuse only
while that instance still serves; the settle timer's read guarded; a Stop from needing them forgets the round too; a refused exit
record is no record; m215's guard said so; formatting); **Minors 3, 6, 8, 10** ruled above; **Minor 13** is m88's nod.

**Controls.** Every new test red with the fixes stashed, but the guards green by design, each red under its own control: m204's head
unmoved; m54's commit after their words, and its reuse of an instance no longer serving; m55's none made; m56's working round; m148's
own maker; m212's agent of their own; m215's carried state; m218's chip; m219's members read once; m220; m221 (a Q1 word on another
branch); m149's unknown kind; m57's *instance* and *committed to main*; m183's carry-over source; the review's I1 and Minor 9. Every
source restored by hash.

**The gates:** `pnpm test` **3808 tests in 126 files, twice under FREE** (20:24:44, 20:25:06; 3731 in 125 at `4d413b4`: 77 new; load
~2, no unhandled error), `pnpm typecheck`, `pnpm lint`, prettier on every file touched, all clean. Contract 1.9.0, unchanged.

**The acceptance**, in mock mode, from the worktree on a fresh `.data`, against our mock from the worktree (main's trees stopped by pid
at `manifest-coord5`'s *"7105 and 7102 are yours"*, 20:27): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8, `check-slice.sh` 8/8,
`check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 14 (its question now in 1.8.0's shape, m149),
`check-keeping.sh` 8 + 12, then the mock at `drafted` and `check-clocks.sh` 9/9 (20:32). No `FOREIGN KEY` or `INTERNAL` in our
server's log. Kept as `app-min11-minors11-acceptance.sqlite`. Main's mock mode restored from the main checkout (20:32).

**No walk in a browser**: the GO asked none; the cards' and pages' states are held by their tests (jsdom). **Not seen:** m195 at 375
(CSS read by its test), m191's frame on an open page, m202 on a real set, m60 on the real gateway.

**Left:** m211, m89, m91, m200, m201 (new words); m59, m61, m75, m68's bounding, m7, m8, m128, m224 (decisions); m199 (FE-63);
m142, m187–m189, m111, m92 (W5B's, on 7100); m25 (FE-20).

### 2026-10-15 — W5B: W5's walk on 7100 — a `class` app launched on two instances, a member killed and replaced; m142, m187–m189, m92, m111 (`manifest-app-walk2`, the third coordinated run, edge mode, then mock mode)

**Who asked:** `manifest-coord5`, the third coordinated run's job W5B (`plans/2026-10-14-coordination-3.md`, its row), at Rich's answer 2
(manifest `6c9949a`: *"W5's real 7100 walk"*; his delegation continues) and his allow line of 2026-10-14 (`d5b0eb2`). **Its first
`make` was refused** by this session's classifier (*[Modify Shared Resources]*, 02:45: the walk's Node scripts, not Chrome, which the
line names); stopped, sent to the coordinator, Rich notified. **Rich typed his allow in this tab** (~08:55: *"I allow W5B's walk: the
scripts/walk Node scripts on this laptop's platform as the test users — create, build, deploy, send launch records and launch
muddiest-point (one private repo in Manifest-local-dev, kept)"*) and asked it go into his general policy: our settings edit was refused
(*[Self-Modification]*, rightly), so he ran a staged script himself (09:09, a backup kept). 7100 was ours 09:40–11:25 (after FIX and
GT3; `operator`'s grant run twice by `manifest-fix2`, before and after GT3's truncation); Rich on a call from 09:30, so light steps
until the coordinator's *go heavy* (09:50, his *"try running during his calls"*). Our server in edge mode from the main checkout on a
fresh database (main's set aside, put back at the close); minors from m260.

**The walk** (`clocks-7100.ts`, its Node half; the page's presses headless at 1440 and 375): `muddiest-point`, **a real private
repository, kept** (`Manifest-local-dev/muddiest-point`), *"After each lecture my students tell me the one thing they found most
confusing…"*, a class of about 90. The understanding asked two rounds (the walk's own loop never answered round 2: 30 minutes lost,
fixed `94c7309`, `dc73194`); the plan on sol in 10 s; **the lead's one commit and a 19-s image build, built 10:44:44**. Trying-out
in 6 s (A3 holds). Going live through the page: the assessment (our agent suggested from the plan), **the trying-out registration's
card flagged four details unread with [Take it out] — m167's case, met on 7100 for the first time, not pressed**; both registrations
sent, filed and registered by `operator` as the Manifest team and UBC; the sign-off asked and signed after his second sign-in; the dry
run passed (5.6 s); **launched 17:48:52Z on two members**. Every page 8/8 (one clock card, everything inside, no machinery).

**The kill** (`docker kill` of the set's first member, 10:49:46): `incident.opened` (cause *exit*, no actor) and `instance.exited`
at +12 s, a whole new set healthy at +14 s, both old members retired. **Our page, watched headless for 8 minutes: W4's adoption holds**
— the Overview kept *"For your students: the version from 15 October, 10:44am"*; no band, no *"didn't go live"*, no *"It never
answered"*, no *"can't reach it"*, no [Start it again] or [Give this to your agent]; no email, no history line, no problem; the person's
session read the Incident's cause. *"We're starting it again."* was not shown — rightly: students never lost the address (it needs a
sustained outage while replacing). W7's *one copy short* was not met (replacing never stopped). **Found:** the Preview's *For your
students* said *"Not live yet"* on the launched app (m261, fixed), and the Overview read the platform's replacement as *"The last
attempt: Under way"* for ~30 s (m262, for 1100).

**The minors, on the real model:** **m188** not reproduced (the restatement was the person's) and fixed; **m189 reproduced on main**
(the blueprint's *why* came back with JSON after its sentence) and fixed; **m142 proved, no fix** (a fault only the draft printed,
planted on the draft; the plan carried its cause and the lead, never shown the line, fixed it: *No longer applies*); **m187's loop gone,
its root not** (a change already true: one invented commit, the asked change claimed; Rich's words, the question with the
coordinator); **m92, m111** fixed and re-proved on 7100 by exact names; **m260, m261** found and fixed; **m262** new. Change rounds
cost $0.09 and $0.13 on sol; each image build ~20 s.

**A fresh review** (read-only): no Critical; **I1** (refusing the unread *why* lost the starter), **I2** (m188's prompt still showed
the ellipsis it refused), **I3** (one long name threw away the rest), **I4** (the walk never checked the names a screen reader hears)
and Minors 2, 4, 5, 6 fixed (`dc73194`); **M1** (two questions from one agent still share *"No <name>"*; Agents' per-row *What it has
done* links repeat) and **M3** (a launched app's Preview with nothing serving and no attempt would show the address alone; likely
unreachable) for Rich.

**Gates:** every new test red first; controls red (the example check, its quotes and stops, the names unfiltered, the fewer-than-three
refusal, the hidden name's space, the why's old ceiling). **3829 tests in 126 files twice under FREE at `dc73194`** (11:23); typecheck,
lint, format clean; merged at `dc73194`. The seven in mock mode on a fresh database (seeing 8/8, going-live 8/8, slice 8/8, describing
18/18, building 12/12, together 10 + 14, keeping 8 + 12), kept as `app-w5b-walk2-acceptance.sqlite`; `check-clocks.sh` not run (no clock
code changed). The walk's edge database kept as `app-w5b-walk2-edge.sqlite`. **No new words built.** For Rich: m187's three options
(W5B recommended (a)), the review's M1 and M3, and `muddiest-point` (launched, kept; orphaned by P11's L1 truncation at 11:26).

### 2026-10-15 — 1100: m199 and m262 closed by contract 1.10.0's landing; FE-62 read by our keeper (`manifest-app-1100`, the third coordinated run, mock mode only)

**Who asked:** `manifest-coord5`, the third coordinated run's job 1100 (`plans/2026-10-14-coordination-3.md`, its row): contract
1.10.0 adopted (B's Task 5, manifest `2258937e`, its sitting closed at `e4266878`). Rich's decisions: manifest's
`docs/superpowers/2026-09-30-decisions.md`, the entry of 2026-10-14 ~18:34 and `6c9949a` (*"Contract 1.10.0 adopted"*; his delegation
continuing). The record: [`research/2026-10-15-contract-1100-adoption.md`](./research/2026-10-15-contract-1100-adoption.md).

**Closed** (test-first, each red against the code before it; `d688f1f`):
- **m199** (FE-63 landed): the platform's replacement that never started is no *"Didn't start"* on the Preview or the Overview, and
  needs no Incident read.
- **m262** (FE-63 landed): a replacement starting is no *"The last attempt: Under way"*: a `class` app's rest still answering reads
  *"The same version. It's the one answering."* throughout.

Beside them, with no minor: a person's change that didn't start before a replacement now serving is still the last attempt; a replacement
that served, then stopped, still reads *"It answered, then stopped."* (the review's I1, a regression of the first cut); a press's own new
instance is never a replacement; and our keeper reads FE-62 (`33a5295`): a person's deploy the platform finished after its restart is
told as a change that didn't go live at last.

**Ours, for Rich:** no new words built. Proposed, unbuilt: the load rehearsal's row, its refusal and its line (m280, m281).

**New:** m280, m281, m282 (*Still true*, above).

### 2026-10-16 — M280: m280 and m281 closed at Rich's words — the load rehearsal's press on Going live, its refusals and its line (`manifest-app-spare2`, the third coordinated run, mock mode only)

**Who asked:** `manifest-coord5`, at Rich's *"m280 words approved"* (2026-10-16 ~09:52, manifest `c3c25955`) and his (a), a small
follow-up job (`d36249d0`). The words: the 1100 adoption record's *Proposed for Rich*, built word for word with curly apostrophes (the
coordinator's ruling 1), each `cmp`-equal to the record. The record: [`plans/2026-10-16-m280-the-load-rehearsal.md`](./plans/2026-10-16-m280-the-load-rehearsal.md).

**Closed** (test-first, each red against the code before it):
- **m280** (`8da4036`, `c7a50dd`): Going live's *A test with everyone at once* is *Needs you* · *"We pretend to be your whole class
  arriving together, on your trying-out address. Nothing new can go on it until it ends."* · *you, about ten minutes* with
  **[Run the test]**, stepped up (`?then=load-rehearsal`), the run read at its own `pollAfterSeconds` to its end: *"Done. It kept up
  with your whole class arriving together."*, or *"It didn’t keep up with your whole class arriving together."* with **[Fix it]** (a
  fix of its own on our server, the platform's reason given to the agent alone), or *"It didn’t finish. Run it again."*; another
  app's run said in Rich's words; a run under way found again after a reload.
- **m281** (`8abcef9`, `830b1c0`): `LOAD_REHEARSAL_RUNNING` on trying-out's press and on the dry run's is said in Rich's words, as a
  status, nothing reported; `load_rehearsal.completed`, judged, is a line in *what happened* (*"The test with everyone at once kept
  up"* / *"… didn’t keep up"*), with no email.

A fresh review: no Critical; I1 recorded as m285 (the coordinator's ruling); M1, M2, M4, M6, M7 fixed (`9452cd5`); M3 widens m284.
3939 tests in 128 files twice after the fixes (3932 before them); the seven, `check-clocks.sh` and the press's walk (62/62) in
mock mode before them; at the next FREE (14:52–14:56) the fixes' tests red against the code before them (six; two green by
design, each red under its control) and the press's walk again (62/62).
Not seen: a real run on 7100.

**Ours, for Rich:** no new words beyond his. Proposed, unbuilt: a sentence for the dry run running when the test is pressed; m284's
choice; m285's.

**New:** m283, m284, m285 (*Still true*, above). **m282 left open**, not small (its row says why).

### 2026-10-16 — a twelfth round: m283, and m282's half that needs no new words (`manifest-app-minors12`, the fourth coordinated run's MIN12, mock mode only)

**Who asked:** `manifest-coord6`, the fourth coordinated run's job MIN12 ([`plans/2026-10-16-coordination-4.md`](./plans/2026-10-16-coordination-4.md),
its row), at Rich's yes to the run's four sets (manifest `4cb1f2c9`: *"a twelfth minors round on the front end (mock mode, no new
words)"*; his delegation continues, `6c9949a`): the open minors needing **no new words**, M280's m282 and m283 among them if they fit;
any needing new words or a decision listed for Rich, not built. **Decided by `manifest-coord6` under his delegation** (decision 20 in its
ledger): **m282 (b)** — build the half needing no words; the sentence saying a test is running goes to Rich. Built in the worktree
`manifest-app-minors12` on `minors12` from `898aeb3`. Contract 1.10.0, unchanged. **Every other open minor needs new words or a decision**
(below), so the round is these two.

**Fixed, test-first** (*Already fixed*, above, has the rows):
- **m283** (`9fcd7ed`): while a test with everyone at once is under way, the Overview's and *Your apps*' band no longer raise the
  going-live need for its ten minutes. `loadUnderWay` (`going-live/load-rehearsal.tsx`) asks `listLoadRehearsals` only when the row
  would need them (unmet, a version on trying-out; not a switched-off app, not a launched one), and the newest `running` makes the row
  working, as the press draws it (`rowsOf`'s `loadUnderWay`); any other row or step still raises the need. Lost alone: a read refused,
  or unanswered within the client's read deadline, is no run, the need as before; signed out is the shell's. Ten tests: five red first, five
  guards green by design (the need as before with no run, an ended run or another row; asked only when needed), each red under its
  control; ten controls red in all.
- **m282, its half needing no words** (`3efeff0`, at `manifest-coord6`'s ruling (b)): trying-out never reads a load rehearsal's own
  deploys as the person's last attempt. The case it closes: production's shape could not start on trying-out, so the platform restored
  the person's set and gave nothing back (`load-run.ts`'s grant and `giveStagingBack`), and the run's failed members — made after the
  set serving — read *"The last attempt: Didn't start, …"* past the run, pointing at their version; and *"Under way"* for the grant's
  seconds. The tab reads the app's runs when anything there a deploy made is on its way up or failed (`asksRuns`), and an instance a
  deploy made **inside a run's window** is never an attempt (`facts.ts`: `windowsOf`, `runOf`, `theirs`). **The window:** from
  `createdAt` to `takenDownAt`; **for a finished run with `takenDownAt` null (`teardown_failed`), to `finishedAt`** — the platform's
  own words are *"the next deploy to staging gives it back"*, and that next deploy is the person's, so it must read as an attempt; open
  while it runs. Trying-out takes no deploy of a person's meanwhile (`LOAD_REHEARSAL_RUNNING`), and the platform writes the run's row
  under staging's lock before its grant (the review read `release.ts`). **A run's own serving instance is dated by the deploy that put
  its version there before the run** (the newest listed of that version made before it that did not fail; none listed, the run's
  start), as FE-63 dates a replacement, so their change that didn't start just before a run is still the last attempt after it.
  Nine tests red first against `9fcd7ed`'s code (two guards green by design, each red under its control); nine controls red.

**Ours, for Rich — none built.** Left, needing new words: **m282's sentence** — trying-out says nothing while a run holds it; we
propose the approved refusal's sentence without its last clause: *"A test with everyone at once is running on your trying-out
address, so nothing new can go on it until it ends, in up to about ten minutes."* (as a status on the tab while `listLoadRehearsals`'
newest is `running`); **m211**, **m89**, **m91**, **m200**, **m201** (the eleventh round's entry proposes each); **m187** (W5B's three
options; (a) recommended). Left, needing a decision: **m59**, **m61**, **m75**, **m68's bounding**, **m7**, **m8**, **m128**, **m224**,
**m205's plan note** (as the eleventh round's entry says); **m284**, **m285** and **the `REHEARSAL_RUNNING` sentence** (M280's
*Proposed for Rich*); **m25** (FE-20).

**Decided, routine** (the option chosen; the options rejected; what changing course costs):
- **m283's read only when the row would need them**, not only when it would be the only need (the review's M2): already narrow (an
  app needing a run, a version on trying-out); asking it beside another need costs one read and keeps the two call sites plain.
- **m282's read on any trying-out with something a deploy made on its way up or failed**, not gated on the audience (the review's M2):
  an audience lowered after a run keeps that run's instances, and a gate on the audience would bring its false *"Didn't start"* back.
  The cost: one more read beside each Preview read of such a tab, every 2 s while their own deploy is under way. *Changing course:* a
  gate in `asksRuns`, one line.
- **m282's run-dating fallback** (the deploy before a run no longer listed): the run's start. The review: any date inside the window
  answers the same, since a person's instance is never inside one.

**The review** (a fresh read-only subagent over `898aeb3..3efeff0`, running nothing): **C1** — `put.test.tsx`'s fake never answered
the new read, so the Preview was held in that file — found first by the whole suite (3 red, the same in both runs) and fixed (the fake
answers it, ORIENTATION §7); **no Important** (it checked the windows and the dating against `load-run.ts` and `release.ts`: a run's
row is written under staging's lock before the grant; `takenDownAt` is null only for `teardown_failed`, after any give-back; recursion
terminates); **Minors:** M1 (tests that stayed green with their line removed: the two runs' change moved before both; trying-out serving
alone; signed out on each new read; an unmet row with nothing on trying-out) fixed; M2 ruled above; M3 (a read that never answers holds
the page until the client's 15-s read deadline) and M4 (the platform lists 20 runs) said in the comments. **Controls for M1's tests:**
six, each red (`e32ddb4`): signed out swallowed by `loadUnderWay` (the Overview's test, and *Your apps*'), and by `runsOf`; no
candidate gate; no dating back through a run before; the first window alone; asked for any trying-out.

**The gates:** `pnpm test` at utility priority with four workers (`--maxWorkers=4 --minWorkers=1`: `--maxWorkers` alone is refused by
our workspace, *"minThreads and maxThreads must not conflict"*), **3963 tests in 128 files** (3939 at `43a50ec`: 24 new), in
`manifest-coord6`'s quiet slot: run 1 (21:22:58) 3962, **one chance red, m300** (above; the file alone 10/10 across both trees); run 2
(21:24:32) **3963/3963, clean**. Before it: the first pair (15:49) found the review's C1 (the same 3 red in both runs, fixed); a pair
at 16:02 ran under a load average past 100 (the machine busy beside it) and lost 7, then 1, to timeouts in five files the round never
touched — **the A/B** (21:22): those five files 159/159 at `898aeb3` and at `e32ddb4`. `pnpm typecheck`, `pnpm lint`, prettier on
every file touched: clean. Contract 1.10.0, unchanged.

**The acceptance**, in mock mode, from the worktree on a fresh `.data`, against our mock from the worktree (main's trees stopped by
pid at `manifest-coord6`'s *"7105 and 7102 are yours"*, 16:13, under FE32-1's HOLD): `check-seeing.sh` 8/8, `check-going-live.sh` 8/8,
`check-slice.sh` 8/8, `check-describing.sh` 18/18, `check-building.sh` 12/12, `check-together.sh` 10 + 14, `check-keeping.sh` 8 + 12,
then the mock at `drafted` and `check-clocks.sh` 9/9 (16:18). No `FOREIGN KEY` or `INTERNAL` in our server's log. Kept as
`app-min12-minors12-acceptance.sqlite`. Main's mock mode restored from the main checkout, no switches, read back (16:18:55). **No walk
in a browser**: the GO asked none; the band and the tab are held by their tests (jsdom), and mock mode makes no run's instances.

**Not seen:** a real run on 7100 (its grant's failed members, the band during its ten minutes): mock mode streams no run's instances.

**New:** m300 (*Still true*, above): the final suite's one chance red, a test race, filed (decision 17).

## Accepted as they are, by Rich

- **m16** (F5 sitting 4, review, ledger 181): *two millisecond races in the sign-off row*, a decision landing between the
  checklist's read and the approval's (`going-live.tsx:68-81`): *"Signed off by a Manifest administrator."* beside a
  rejection, or *"It has changed since it was signed off…"* beside a fresh approval, until the next read. **Rich, 2026-10-03,
  20:07 PDT: "Accept it"** (through `manifest-af`; manifest's decisions file): no re-read; the gate decides any press.
- **m67**, its other half (F6's whole-branch review, M4): *the first hand-over of an older app makes each long-stale waiting
  conversation on it one email*. **Rich, 20:07 PDT: "Accept it"**: no `kept_at` column, no store change. Its first half (the
  scan at start) he chose at 20:21 (*Already fixed*).

- **m45** (F5 sitting 4, review, ledger 188): *the Overview reads the checklist only while the draft serves something*
  (`overview/overview.tsx:90`, `your-apps/model.ts`'s `beforeLaunch`), so a stale lookup (`launchedAt` null; the App reads the
  project once per slug) of an app launched elsewhere while its draft serves nothing never hears the launch until a reload.
  **Rich, 2026-10-03, 22:55 PDT: "Accept it"** (through `manifest-af`; manifest's decisions file): F5 Decision 3's rule
  stands; any reload hears it.

## No longer applies

- **m319** (the mock-ups, Task 5's review): *not looked at on 7100: whether the gateway forgets the key of a session that has ended,
  and with it what was spent*. **Looked at, 2027-01-01.** It does: the platform deletes the key as the session ends (read in its
  `packages/control-plane/src/ai/agent-keys.ts`). But the platform keeps what was spent on its own row first, so nothing was lost:
  both drawing sessions of a real app read the same after their end, and the second was given 8 USD less what the first had cost. The
  whole cap counts only if that last read failed. A planning session still reads 0 for ever, which is the platform's (FE-66).

- **m142** (A1, fix 2): *the lead building a change never reads what the draft printed*; built only if the plan alone did not lead it to the cause. **Measured on 7100 by W5B (2026-10-15, sol)**: a fault only the draft printed was planted on `muddiest-point` (the staff list's check warning and skipping an email with a capital; the draft printed `staff: ignoring email "Instructor@ubc.ca": emails must be lower case`), and the instructor asked in their words (*"…it says only the designated instructor can view them. But I'm the instructor!"*). The planner read the line and planned *"We recognize you as the instructor even when your email address uses different capital letters"*; the lead, never shown the line, fixed both files (the PUID restored, emails compared case-insensitively), and the draft's warning was gone. A1's design holds: the plan carries the cause. Closed, no code changed.

- **m62** (the faculty-ready adoption note, §5): *a provider's refusal streamed as an error event mid-answer is said as unreachable*. The platform's F8 (`5effd5e`) sends a provider's `422` as an HTTP `422` with a JSON body **before any stream begins**, and `client.ts` reads the status before the stream (`MODEL_ANSWER_INVALID`, held by `client.test.ts` with the platform's exact body, as a streamed request's: `f84c6bf`). An error chunk mid-stream is now only the gateway's own, which `MODEL_UNREACHABLE` says truly.

- **F5 sitting 6 (first half), whole-branch review, Minor 5** (ledger 282): *check 2 of a dry run's fix that was never
  built*. Overtaken the same sitting: Rich said *"Build it now"*, the press was built (`71fceba`), and check 2 now runs
  against it.

- **m141** (A1, fix 1): *the plan's deadlines were measured on `default-chat` alone, so a `very-high` change was likely to be
  cut*. Measured on 7100 by A8's walk (2026-10-09; F5b's dated entry *Sitting 5, half two*, its A1 bullet): a change on the
  `high` app planned in 10 s, and a change on the same app lifted to `very-high` planned in 10 s, against a first word in
  60 s; the lead was answered by `default-chat-large` in every round, `high` and `very-high`. Within its deadlines: no model
  needs a wait of its own. Our store keeps no plan's model, so which one wrote each change was not seen. Closed by W1
  (2026-10-13), no code changed; `ASKING_DEADLINES` (`packages/server/src/app.ts`) stands.

- **Four decisions of Rich's about pi in the platform's rooms** (2026-12-30), which stood in the list below. **Done**, for `ours`
  and pi alike: after an outage of the platform a round goes on by itself, with no press, for a day; after Stop and Carry on, or
  a restart of our server, a piece of work has what is left of its cap, and a whole one only from the card that names the money;
  `agent:room` reads *"work in a closed space of its own"* on *Agents*. The fourth, that apps
  which may use the on-campus model alone stay with `ours`, was **taken back by Rich the same evening**: pi builds those too.
- **m310** (2026-12-30, as pi became the default): *an app that lost pi's model in the middle of pi's work could not be carried on*.
  **Done** the same day: pi goes on with a model of UBC's own, in its room and conversation, so Carry on does what its card says.

## Not minors: decisions waiting on Rich

- **A faculty member reads *slug*.** The platform's `SLUG_TAKEN` reason (*"'x' is already a project's slug."*) is shown
  verbatim under *Its address*, by F2's rule that the platform's words are never rewritten
  (`screens/name-it/name-it.tsx:63`). Ours to reword, or the platform's to change. F3's sitting 6 entry, *The platform,
  meanwhile*.
- **F5 sitting 6's decisions, for his review**: the dry run's row as *needs you*, its words, FE-34's *"didn't come
  out"*, 5b built ahead (the first half's list); the capable model's view of 120,000, the blocking-not-built row's words,
  the intake's audience ceilings, *"A dry run is already running…"* (the second half's). ORIENTATION's *Open for Rich*.
- **The ready page says the version twice** (the card's sentence and *"What goes live is…"*), both the walk-through's
  words. F5's sitting 5 entry, its decided item 12.
