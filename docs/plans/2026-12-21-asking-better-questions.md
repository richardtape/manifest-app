# Asking Better Questions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **⚠ WRITTEN SPECULATIVELY, 2026-12-21, for `manifest-coord`. ✅ APPROVED BY RICH the same evening**: the extra screen (*"yes"*), the words (*"yes"*), and in place of eight questions, *"I think we can ask more, as long as they're worthwhile questions. Let's say 15 max. But … if they say 'no this doesn't sound right' after we've asked them questions … we have another round of questions possible."* Both are worked in below. **Task 1 checks every fact.** The three sentences marked **NEW** came after that, and he approved them too (*"sentences approved"*).
> **ORDER CHANGED BY RICH, 2026-12-22** (*"yes, put better questions ahead of Luna against Sol"*): the Sol baseline, then better questions measured against it, then the agent trying its own app, then Luna against Sol, in January. So it may land once the baseline is read, and Task 1 Step 1 no longer waits for Luna against Sol.
> **When it may land, as first written:** it changes the harness, so never between the app benchmark's baseline and the end of Luna against Sol. See *Where it goes*.

**Goal:** Before anything is planned, we know what we are building: we ask only what changes it, over as many short rounds as that takes, then show the instructor what people will be able to do, line by line, to confirm or correct.

**Architecture:** The understanding agent keeps a tally of six things an app turns on, and our code decides from it whether to ask again. A second reader throws out poor questions. A new step writes the *stories*, one checkable line each; the person edits them, they are saved in the app as `docs/stories.md`, and the plan, the builder and the benchmark read the same list.

**Tech Stack:** what is there: `packages/server`, `packages/web`, `packages/bench`, zod, `node:sqlite`. No new dependency, no contract change.

**Spec:** Rich's request of 2026-12-21, quoted next; [`../walkthrough.md`](../walkthrough.md) moments 3, 4, 5 and D1, D5, D6; [`../agents.md`](../agents.md). *The design this plan makes* is its design.

## The design this plan makes
Rich: *"I think we need to make it possible to ask multiple rounds of questions, so we really know what we are building … once we have a general sense for what we're building, we'd present user stories to the faculty member."*

### What happens today (read in the code and in `app.sqlite`, 2026-12-21)
Eight conversations made the same request that day: students see others' reflections *"only after posting their own"*. Intake was on `qwen3.5:4b` for the first seven, as the coordinator reports; the store does not say. **A script gave the answers, not a person.** The questions are real.

| Where | Asked | What was wrong |
|---|---|---|
| Intake, 3 of 8 (8 questions) | *"Should the final page of reflections be visible to students before they submit their own?"* (`fca90adb`) | **Undoes what they said.** Answered *Yes*; the plan then promised it |
| | *"Do you want instructors to receive an email notification…?"* (`fca90adb`) | We cannot send email. The plan promised it, and the build said it could not |
| | *"Will we need to save these notes for later?"* — *no*, *only this week* (`7a42f993`) | No choice for *yes* |
| | *"…a list or grid…?"*, *"…require students to log in…?"*, *"NetID or email address as their name?"*, how long: *3 sentences / 200 words / unlimited* | Does not matter, or we know. The last became a rule: *"exactly three sentences"* |
| The plan, 6 of 7 (7 questions) | *"Which CWL account should have the instructor view?"*, five times | **We know**: it is the person writing |
| | *"Should students be able to edit a reflection after submitting it?"* (`c5d7284f`) | A good question, asked too late |
| The build (7 questions) | the address (*"exact slug"*) twice, a course code, *"a single shared collection"* twice | We know, or it is ours to decide |
| Later, a booking app (`b01da0cd`) | *"How long should each appointment be?"*, with *Another length* among the choices | A good question, and choosing that leaves nowhere to say the length. Not asked: cancelling, or how many each may hold |

Three faults in our own code make it worse. **Choices are the only answers**: with none that fits, a person can only leave it blank (`describe.tsx`, `Questions`). **Blank is silent**: it is stored as `skipped`, and the plan guesses. **The restatement is rewritten each round**: `6d9b8672`'s second one lost *"see the others' only after posting"* altogether.

### Approaches
| | What it is | Trade-off |
|---|---|---|
| **A. Rounds our code controls, then a page of stories** (recommended) | A tally decides when to ask again; the stories are their own screen, before the name | One more screen for everybody. The person corrects a list, not a paragraph, and nothing exists yet |
| B. The stories inside the plan | They replace *What students see* and *What you see* | No extra screen. But they come after the app is named and made, and on the person's own budget |
| C. A conversation | The agent chats until it is satisfied | Most natural. No ceiling, no telling how much is left, and hard to test |

### The seven answers
**1. When to ask again, and when to stop.** We know what we are building when none of six things is still *open*: its answer would change what gets built, and there is no usual answer. The six: who **sees** what, and when; who may **do** what, and who puts things in; what happens at the **edges** (late, twice, full, cancelled, changed); **how many**, how long, how often; what the **instructor** needs to do the job; what is **kept**.
The model reports each as *said*, *usual*, *open* or *none*; **our code** asks again only while one is open. **Ceilings: three questions a screen, six rounds, fifteen questions in all** (Rich). Today a person can be asked eight (six at intake, two on the plan). **Fifteen is a limit, never a target**: a clear request is still asked none, and after the
eighth a question must earn its place, passing the second reader or not being asked. Every round has *"That's enough — use your best guess"*.
**And when the list is wrong as a whole** (Rich): *"That's not it"*, on the list, asks what we got wrong in their own words. We then ask up to three more questions if that leaves something open, **even past fifteen**, and write the list again. They can say it again;
each time is one more round. It replaces today's *"That's not it"*, which sends them back to the start with only their first words kept.

**2. What makes a question worth asking.** Two answers would give two different apps, and we cannot tell which they want. Rich's coordinator suggested five things. Checked against the benchmark's four requests, *how many* was missing (15-minute slots, two reviewers, five questions), and *kept* decides none of the four, so it is nearly always *usual*.
**Never ask**: what they said, or anything whose answer would undo it; what we know (who the instructor is, that people sign in with CWL, the address); what we cannot do; how it looks; anything technical. A second reader, a short separate model call, drops these: a model is a poor judge of the questions it has just written. That is our expectation, and Task 8 takes the reader out if it earns nothing. Code drops the plainest cases itself.
**When no choice fits**, *Something else* opens a box: every question with choices has it, from our page, never from the model. **A blank means "you decide"**: each question says beforehand what we would go with, and that guess comes back as a line marked *Our guess*. It is never silent.

**3. The stories.** Plain sentences, not *"As a user I want…"*, which says the same with more words. **As few as say what they asked, usually six or seven, and more only when what they wrote needs it** (Rich, 2026-12-22; it was *four to ten*), each one sentence about something somebody could watch happen, under three headings: your students, you, when things don't go to plan. One button confirms them all: a tick for each would be tedium. Any line can be changed, left out or added to. **Their words are kept exactly as typed.** If an edit forces another line to change, we show the list again with that line marked; otherwise we go straight on. A line that departs from something they first wrote shows both.

**4. What they become.** `docs/stories.md`, committed with the plan. They **feed** the plan: it keeps its five parts, because the change planner and the note to students read them, but **it asks nothing**. The builder gets the list and is told to check each line before it says *done*. **I agree this link is the most valuable part**: it is the first list, in the instructor's own terms, of what "works" means for *this* app. The planned *agent tries its own app* step should walk it.
**One limit.** In the benchmark the list never replaces a request's own checks: an app can satisfy a list that is itself wrong. It answers two other questions: did we find out what mattered, and did the app do what was agreed.

**5. Is it a skill?** **Not in the approved plan's sense, and I recommend against forcing it.** A catalogue skill is a page the *building* agent may or may not be given, after the plan exists. This is a conversation with a person before there is an app: it needs rounds, a ceiling, screens, saved answers, and checks that always run, and a page of advice can guarantee none of those. **Rich's instinct is right about the method**: how to ask well is a craft worth writing once. So it is a flow of our own, with that craft in one file (`agents/asking.ts`).
*What it costs:* improving it takes a commit and a release of `manifest-app`, not a catalogue edit, and an instructor's own outside agent does not get it. If that is wanted later, the same words can become a catalogue skill in about one task, once they have proved themselves here.

**6. A change to an existing app: the same care, none of the screens.** The change planner gets the stories, answers which lines the change alters, and the page shows them beside the parts that change. Its two questions obey the same *never ask* rules. No rounds: a change is usually one sentence, and a round of questions would cost more than the change. An app made before this has no list, and its changes work as today.

**7. How it is proved.** *Better means*, below. The benchmark's stand-in instructor answers only from a fact sheet, so we can count how many facts reached the agreed list.

### What it costs the person
| | Today | After |
|---|---|---|
| Clear request | 3 screens: describe, name, plan. 0–2 questions, on the plan | **4 screens. 0 questions**, and about 100 words to read |
| Usual app *(a target: Task 8 measures it)* | 4 screens, 1–3 questions | **6 screens** (two of questions), **3–6 questions**, none on the plan |
| Most possible | 5 screens, 8 questions | 10 screens, **15 questions**, and one more round of three for each *That's not it* |

**It is more work before the build, for everybody: one more screen.** It pays for itself only if it saves a wrong build or a change afterwards.

**The decision this changes.** *"A second round is allowed … A third is not: the plan (moment 5) is where anything left gets corrected"* (`walkthrough.md` moment 3; F2's plan, line 65; from 2026-09-27, `7835c20`). It is not quoted as Rich's, though he approved the walk-through. Its reason was that the plan catches the rest. It did not: the plan repeated the wrong answer, and five of its seven questions asked for something we knew.

### Where it goes
Baseline → Luna against Sol → **this** → the agent tries its own app → skills. The agent needs this list to try. A guide should be measured on apps we understood, or it gets blamed or thanked for our questions. *Slower model* may land before or after.

## The words — approved by Rich, 2026-12-21; build them word for word
| Where | Approved |
|---|---|
| First round's title | *(as today)* "A few questions, so we build the right thing." |
| Later rounds' titles | "One more thing, because of what you told us." · "Two more things, because of what you told us." · "Three more things, because of what you told us." |
| Under every question | "Not sure? Leave it blank and we'll go with this: **students can change it until the deadline.**" |
| The extra choice; its box | "Something else"; "In your own words" *(both in the product already)* |
| The way out, every round | "That's enough — use your best guess" *(replaces "Skip these — use your best guess")* |
| Working | "Writing down what we understood" |
| The stories' title and lead | "Here's what we think you need" · "Read each line, and change anything that isn't right. We build what this says." |
| Headings | "What your students can do" · "What you can do" · "When things don't go to plan" |
| Marks | "Our guess" · "You first said: '…'" |
| On each line | "Change it" · "Leave it out" · "Put it back" |
| Adding, under each heading | "Add something" · "What else should people be able to do?" |
| The button | "Yes, that's it" |
| Shown again after an edit | "We changed the marked lines to fit what you told us." *(mark: "Changed", as today)* |
| The way back, on the list | "That's not it" *(as today)* |
| What it opens **NEW** | "What did we get wrong?" · a box, "In your own words" · "Carry on" |
| The questions it leads to, titled **NEW** | "Thank you. A few more questions, so we get it right this time." |
| The list, written again after it **NEW** | "Here's what we think you need now" |
| Its side card | "Nothing is built yet" *(as today)* · "Next, you choose its name. Then we write the plan from this list." |
| On a plan, after a correction or for a change | "This also changes what you agreed" · "Taken out" |

## The screens
```
A ROUND OF QUESTIONS                              THE STORIES
Two more things, because of what you told us.     Here's what we think you need
                                                  Read each line, and change anything that isn't right.
Can a student change a reflection after           We build what this says.
posting it?                                       What your students can do
  ( ) Yes, until the seminar                        Post one reflection for each week's reading.
  ( ) No, once posted it stays                                        [Change it] [Leave it out]
  ( ) Something else  [In your own words____]       Read the others' for a week, once they have
  Not sure? Leave it blank and we'll go with        posted their own.  [Change it] [Leave it out]
  this: yes, until the seminar.                   What you can do
                                                    Read everyone's for a week on one page, with
What do you want to see first when you open it?     names, without posting.       [Change it] …
  [______________________________________]        When things don't go to plan
  Not sure? Leave it blank and we'll go with        A late reflection is still accepted, and marked
  this: this week's, newest first.                  late.   Our guess             [Change it] …
                                                  [Add something]  (under each heading)
[Carry on]  That's enough — use your best guess   [Yes, that's it]  That's not it   | Nothing is built yet …

NAME IT (changed): "What we understood" and "That's not it" leave this page when there are stories;
"That's not it" is on the list, and opens a box instead of starting again. It opens at "What should we call it?"
THE PLAN (changed): no "things only you know" on a new app. After a correction, above the five parts:
  This also changes what you agreed
    Changed    A student can change a reflection until the seminar starts.
    Taken out  A late reflection is still accepted, and marked late.
```

## Global Constraints
- **Nothing changes what a person said without their seeing it change.** Their typed words are stored and shown exactly.
- Ceilings: 3 questions a screen, 6 rounds, 15 questions in all; then 3 more for each *That's not it*. **After the eighth, a question the second reader has not passed is not asked.** **No working limit on the plan or the list** (Rich, 2026-12-22; it was 4 to 10 lines, and 500 characters a line): a `max` in a strict schema cuts a sentence as it is written, and nobody is told. The prompt keeps a short request short. One hard check, by code, refuses and says why: 128,000 characters for the plan and its list as committed, of which the list has at most half.
- **A quotation is checked by code**: words said to be theirs must be in what they wrote (case, spaces and apostrophes aside). One that is not makes the line a guess. **It never refuses the answer**: a strict check here would stop intake.
- Every model answer is structured output; no code reads intent from free text (`agents.md` rule 3). A second reader that fails leaves the questions standing, up to the eighth.
- The platform pays for everything up to *"Yes, that's it"*, on the intake key (0.25 USD, 30 minutes, ten a person a day). Nothing here raises those. **Six rounds may outlast thirty minutes**: a key that ends is renewed as today, and Task 1 checks that a long conversation does not use up a person's ten.
- C3, five states, *we*. The word *story* never reaches a screen.
- Before any Vitest run: `[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ]`. Before each commit: `pnpm test && pnpm lint && pnpm typecheck && pnpm format:check`. Stage by name; commit on `main`; nothing is pushed. Change nothing in `/Users/rich/Developer/manifest`.

## Review Focus
1. **An answer goes against their first words**, by a slip or a change of mind: the line shows both, and neither wins silently. *(Task 3)*
2. **The model fails between the last answer and the stories**, or the 30-minute key ends while they read: *Try again* works and no answer is typed twice. *(Task 4)*
3. **An edit asks for something we cannot do, or clashes with another line**: said at once, before the name. *(Tasks 3, 4)*
4. **"Something for my class."** Everything is open: we stop at the ceiling, and the list is mostly marked *Our guess*. *(Tasks 2, 8)*
5. **Work begun before this landed**: a conversation at *naming*, an app with no list, a change waiting in line whose place the database upgrade would wipe. *(Tasks 4, 7)*

## Files
```
packages/server/src/agents/asking.ts          NEW  the craft: six things, never-ask rules, the second reader
packages/server/src/agents/stories.ts         NEW  write, revise, apply, the Markdown and back
packages/server/src/agents/{understanding,plan,change,lead}.ts
packages/server/src/api/{intake,intake-state,plan,progress}.ts
packages/server/src/store/{schema.sql,migrate.ts}         the state 'stories'; the next version
packages/server/src/platform/authoring.ts                 two files in one commit
packages/server/src/build/{moves,round,guards}.ts
packages/server/src/model/walkthrough.ts                  mock mode's answers
packages/web/src/screens/describe/{describe,questions,stories}.tsx   (the last two NEW)
packages/web/src/screens/{name-it/name-it,plan/plan}.tsx, ours/api.ts, words.ts
scripts/check-describing.sh, scripts/walk/{making,asking-trial}.ts   (the trial NEW)
packages/bench/src/{types,persona,run,report}.ts
```

### Task 1: Is all this still true?
**Files:** Modify this plan (*What executing this plan found*)
- [ ] **Step 1: Check the order.** Luna against Sol is closed and Rich has read a baseline. If not, stop.
- [x] **Step 2: Re-read** `understanding.ts`, `intake.ts`, `intake-state.ts`, `plan.ts`, `migrate.ts` (`VERSION` was 10, and is 11 since `problems.reason`; `COLUMNS` leaves out `waiting_since`), and `making.ts`, which was uncommitted when this was written. Note every signature below that has moved.
- [x] **Step 3: Confirm two things that were landing**: intake runs on the capable model, and a refused answer's second attempt is told which rule it broke, with the reason recorded. Without the first, stop. *(Both landed 2026-12-21, evening: the second attempt's words are `again` in `model/client.ts`.)*
- [x] **Step 4: Confirm what we cannot do**: email, Canvas, sign-in limited to a class. FE-32 may have changed what can be installed; `WHAT_WE_KNOW` (Task 2) must be true that day.
- [ ] **Step 5: Save the baseline's understanding before it is lost.** From `app.sqlite`, for each baseline app: its questions at intake, plan and build, its plan, and the seconds and cost of each intake call. Count the questions that undo, repeat or do not matter, **by hand, with Rich reading the count**. This is the *before*, on the capable model: the bad intake questions above are from the small one. **If fewer than one app in six had such a question, and the plans hold nearly every fact, take that to Rich before Task 2.** The case for this plan would be weaker.
- [x] **Step 6: Commit** — `docs(plans): asking better questions — the facts checked, and what the baseline asked`

### Task 2: What to ask, and what never to
**Files:** Create `agents/asking.ts`, `agents/asking.test.ts`; Modify `agents/understanding.ts`, `agents/agents.test.ts`
**Interfaces — Produces:**
```ts
// asking.ts
export const TOPICS = ['sees', 'does', 'edges', 'amounts', 'instructor', 'kept'] as const
export type Topic = (typeof TOPICS)[number]
export const MOST = { screen: 3, rounds: 6, questions: 15, unread: 8, again: 3 } as const
export const WHAT_WE_KNOW: string                       // for every prompt that may ask
export const gist: (text: string) => string             // moved from change.ts
export function alreadyKnown(ask: string): boolean      // the plainest cases, by form
export type Why = 'said' | 'undoes' | 'known' | 'cannot' | 'does-not-matter' | 'repeated'
export interface Question { id: string; topic: Topic; ask: string; choices: string[] | null; usual: string }
export function worthAsking(model: Model, theirs: string, questions: Question[]):
  Promise<{ ask: Question[]; dropped: { ask: string; why: Why }[] }>
// understanding.ts
export interface Asked { ask: string; answer: string | null; usual: string }  // null: left to us
export type Understood = { topics: { topic: Topic; state: 'said' | 'usual' | 'open' | 'none' }[]
  questions: Question[]; dropped: { ask: string; why: Why }[]; restatement: string; audience: …; cannot: string[] }
export function understand(model: Model, input: { description: string; asked: Asked[]; restatement: string | null; wrong: string[] }): Promise<Understood>   // wrong: what they said we got wrong, in order
```

- **Room** is `min(3, 15 - asked.length)`, and 3 when the round follows *That's not it*; extra questions are cut from the end. A question about a topic that is not `open` is dropped. **`restatement` is the first round's for good**: a later one is ignored.
- `alreadyKnown`: true for `CWL`, `NetID`, `slug`, *sign in* or *log in* as whole words, **unless** the question names a TA, an assistant, a colleague or a co-instructor (*"What are your TAs' CWL logins?"* is a good question).
- `usual` is one short clause, at most 120 characters, never ending in a question mark.
- `WHAT_WE_KNOW`, exactly: *"What we already know, so never ask it: the instructor is the person writing to you, and we know their CWL. Everyone signs in with CWL, and the app can show each person's name. Sign-in cannot be limited to one class. The app's name and address are chosen later. The app cannot send email, or reach Canvas or any other university system."*
- The asking part of `UNDERSTANDING_PROMPT`, exactly:

> Six things decide what we build: who sees what, and when; who may do what, and who puts things in; what happens at the edges, when something is late, done twice, full, cancelled or changed; how many, how long and how often; what the instructor needs to do their job; and what is kept. For each, say whether they told us (said), there is a usual answer nobody would mind (usual), it does not arise (none), or it is open: two answers would give two different apps, and you cannot tell which they want.
> Ask only about what is open, the one that would change the app most first. Never ask something whose answer would undo what they said. Never ask how it looks, or anything technical. When most people would give one of a few answers, offer two to four choices that cover them, the opposite included; otherwise offer none. In "usual", say in a few words what we would do if they leave it to us.

- `worthAsking`'s prompt, exactly: *"A university instructor described an app. A colleague of yours wants to ask them these questions. Instructors are busy, and a careless question spoils the app. For each, answer one word. said: they already told us. undoes: one of its answers would go against what they told us. known: it is in what we already know. cannot: it offers something we cannot do. does-not-matter: whatever they answered, people could do the same things. ask: none of these."*, then `WHAT_WE_KNOW`. Every id must be answered. A `ModelError` returns the questions as they came while fewer than eight have been asked, and none after.
- **`wrong`** is given after their answers as *"They read what we understood and said it is wrong, in these words. They are right: where these words differ from anything above, these win."* A topic they touched is `open` unless their words settle it.
- [x] **Step 1: Write the tests**, with the scripted model:
  - `alreadyKnown` is true for *"Which CWL account should have the instructor view?"* and *"What is this project's exact slug?"*, false for *"Should a TA sign in and see everything?"*
  - from three questions with verdicts `undoes`, `ask`, `cannot`, one is asked and two are in `dropped` with their reasons; when the reader fails twice, all three are asked with seven asked before, and none with eight;
  - fourteen already asked → at most one comes back; fifteen → `understand` is never called (Task 4 holds this), **except** with a new `wrong`, when up to three come back;
  - *"No, it's for my TAs, not my students"* in `wrong` reaches the prompt after the answers, and a question about who it is for may then be asked though `sees` was `said`;
  - a question whose `gist` was asked before is dropped as `repeated`; one on a `usual` topic is dropped;
  - round 2's different `restatement` is ignored and round 1's returned;
  - each prompt says *we* and passes the machinery-words test.
- [x] **Step 2: Run** `pnpm test packages/server/src/agents` — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [x] **Step 5: Commit** — `feat(server): six things decide what we ask, and a second reader drops poor questions`

### Task 3: The stories
**Files:** Create `agents/stories.ts`, `agents/stories.test.ts`
**Interfaces — Produces:**
```ts
export const Story = z.object({
  id: z.string().regex(/^S\d+$/), about: z.enum(['students', 'you', 'edges']), text: z.string().min(1),   // no limit: Rich, 2026-12-22
  from: z.string().nullable(),      // their words it comes from; null: our guess
  instead: z.string().nullable(),   // their earlier words it departs from
})
export interface Edits { changed: Record<string, string>; removed: string[]; added: { about: Story['about']; text: string }[] }
export type StoryChange = { id: string | null; about: Story['about']; text: string | null }   // null id: new; null text: out
export function writeStories(model: Model, input: { description: string; asked: Asked[]; cannot: string[]; wrong: string[]; kept: Story[] }): Promise<Story[]>
export function applyEdits(stories: Story[], edits: Edits): { stories: Story[]; theirs: string[] }   // theirs: the ids they wrote
export function applyChanges(stories: Story[], changes: StoryChange[]): { stories: Story[]; changed: string[]; removed: string[] }
export function reviseStories(model: Model, input: { description: string; stories: Story[]; theirs: string[] }):
  Promise<{ changes: StoryChange[]; cannot: { id: string; what: string }[] }>
export function storiesMarkdown(title: string, stories: Story[]): string
export function readStoriesMarkdown(markdown: string): Story[] | null
```

- The model never writes an id: code numbers lines in order, and a new line takes the highest number plus one.
- `applyEdits`: a changed or added line is theirs word for word, `from` its own text. `theirs` counts every line they have written in this conversation, not only this time's.
- **Written again after *That's not it***: `kept` is every line they wrote themselves, which comes back word for word; the rest is written afresh. `from` may quote their `wrong` words, and `instead` what those words departed from.
- `reviseStories` refuses, by `Check`, a change to an id in `theirs`. A line in `cannot` leaves the list and is said on the page.
- The writing prompt, exactly:

> Write what people will be able to do in this app, as lines the instructor will check: as few as say what they asked, usually six or seven, and more only when what they wrote needs it. Never pad. Each line is one thing somebody could watch happen, in one plain sentence, usually of 25 words or fewer: "Add one song to the class playlist." Say who sees what and when wherever it matters, and what somebody is told when they cannot do something. Put it under students, you (the instructor), or edges, for when something is late, done twice, full, cancelled or changed. Cover everything they told us. In "from", copy the few words of theirs it comes from, exactly; when it is our guess, or a question they left to us, answer null. If an answer of theirs goes against what they wrote at first, follow the answer, and copy the earlier words into "instead". Never add a feature they did not ask for, and never promise anything we cannot do.

- `docs/stories.md`: `# <title>: what we agreed it does`, a blank line, *"Each line is something a person can do or see, and can be checked. Where a later change in docs/plan.md says otherwise, the later words win."*, then a `##` for each heading in *The words* that has lines, each `- S3. <text>`, with ` (our guess)` when `from` is null. Read back like `readPlanMarkdown`: anything not ours byte for byte is `null`. Neither `instead` nor the words of `from` are written: read back, `instead` is `null`, and `from` is the line's own text, or `null` for a guess.
- [x] **Step 1: Write the tests:**
  - a `from` that is not in their words becomes `null`; one that differs only by a curly apostrophe is kept;
  - **the real case**: description *"see the others' only after posting their own"*, answer *"Yes"* to being visible before → the line carries `instead: 'only after posting their own'`; an `instead` not in the description becomes `null`;
  - `applyEdits` keeps *"  They can edit it, OK?? "* as typed, trimmed only; removing S2 and adding one gives S1, S3…S8, never a second S2;
  - `reviseStories` answering a change to a line they wrote is refused, and the second attempt's answer is used; *"Email me when somebody posts"* comes back in `cannot`;
  - the Markdown round-trips, a line starting with `#` included; one edited character gives `null`; each heading appears only when it has lines.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [x] **Step 5: Commit** — `feat(server): what people will be able to do, a line each, in the instructor's words where they gave them`

### Task 4: The flow on our server
**Files:** Modify `api/{intake,intake-state,progress}.ts`, `store/{schema.sql,migrate.ts}`, `model/walkthrough.ts`; Tests `api/intake.test.ts`, `store/db.test.ts`
**Interfaces — Produces:**
- `ConversationState` gains `'stories'`, between `questions` and `naming`. `StepKey` gains `'stories'`.
- `Intake`: `round: number | null`; `asked: Asked[]`; `stories: { version: number; list: Story[]; changed: string[]; cannot: string[]; agreed: boolean } | null`. `answers` and `skipped` stay as they are.
- `POST /api/conversations/:id/intake` also takes `{ enough: true, answers }`: *That's enough*, keeping what they had typed. `{ skip: true }` keeps today's meaning, *Name it yourself*: straight to `naming`, no list.
- `POST /api/conversations/:id/stories { version, changed, removed, added }`, only in `stories`. All empty is yes.
- `POST /api/conversations/:id/stories/wrong { version, words, changed, removed, added }`: *That's not it*. Their edits so far are kept. 1 to 2,000 characters, else `400 STORIES_INVALID`. It runs `understand`; questions left → `questions`, none → the list again. Refusals of both: `409 STORIES_CHANGED` for another version; `400 STORIES_INVALID` for an unknown id, a list too long to keep, or nothing left *(over 500 characters and more than ten added until 2026-12-22)*.
- `Said` gains `{ kind: 'stories'; version; stories; changed; cannot }`, `{ kind: 'stories-answer'; version; edits }` and `{ kind: 'stories-wrong'; version; words; edits }`.

Decided:
- **What comes next**, after round `n`'s answers: `n === 6`, fifteen asked, all left blank, or `enough` → stories. **After *That's not it*, one round at most, then stories**, whatever has been asked. Otherwise `understand`; questions left → `questions`, none → stories.
- **What a job found is saved only when the whole job is done**: the understanding and the stories together. Saved apart, a failure between them would leave `questions` with no question open, and *Try again* would answer `400`.
- **Edits**: `applyEdits`, saved, then `reviseStories`. No change and nothing in `cannot` → `naming`. Otherwise a new version, its marks, and the page again. Agreeing with no edits calls no model.
- Naming and the blueprint are given the agreed lines, one a line; with none, the restatement, as today.
- **The upgrade to the next store version** (11 is `problems.reason`, `b772752`) rebuilds `conversations` for the new state. Today's rebuild drops `waiting_since`, which was harmless before version 4 and is not now: copy it when the old table has it.
- Mock mode: round 1 asks the walk-through's three; answered, round 2 asks one; then six fixed lines.
- [x] **Step 1: Write the tests:**
  - six rounds of two questions → a seventh is never asked, and the state is `stories`; the sixteenth question is never asked;
  - **after fifteen, *That's not it* with words asks one round of up to three more**, then the list again as version 2; said again, one more; each time the model is given every `wrong` so far;
  - *That's not it* keeps a line they had already changed, word for word, in the new version; with nothing left open, no question is asked and the list is written again;
  - `understand` failing after *That's not it* leaves the list on screen with their words kept, and *Try again* works;
  - `enough` with one answer typed keeps it, and the blank ones reach `writeStories` as `answer: null` with their `usual`;
  - `writeStories` failing after round 2 leaves `questions` with round 2 still open; the same `answers` posted again reach `stories`, each question once in `asked`;
  - an edit that alters nothing else goes to `naming` in one call; one that alters S3 returns to `stories` with `changed: ['S3']`;
  - agreeing to version 1 when 2 exists → `STORIES_CHANGED`, nothing saved;
  - a file of the version before with a `waiting` conversation keeps its `waiting_since`; a conversation stored at `naming` with an old `understood` still folds, `stories: null`, and names are suggested.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [x] **Step 5: Control:** copy `COLUMNS` alone again; the `waiting_since` test goes red; restore.
- [x] **Step 6: Commit** — `feat(server): as many rounds as it takes, to a ceiling, then the list to agree`

### Task 5: The two screens
**Files:** Create `screens/describe/{questions,stories}.tsx`; Modify `describe.tsx` (its `Questions` moves out), `name-it.tsx`, `ours/api.ts`, `words.ts`; Test `screens/describe/{intake,stories}.test.tsx`; Modify `scripts/check-describing.sh`
**Interfaces — Consumes:** Task 4's `Intake` and routes. **Produces:** `ours.stories(id, body: { version: number } & Edits): Promise<void>`; `ours.storiesWrong(id, body: { version: number; words: string } & Edits): Promise<void>`; `ours.intake` takes `{ enough: true, answers }`.

- **Choices**: *Something else* is appended by the page and opens a box labelled *In your own words*, focused. What is sent is what they typed. Chosen and left empty, it is blank.
- *Not sure? …* sits under each question, tied to it by `aria-describedby`. It is absent for a question stored without `usual`.
- **Edits stay on the page until *Yes, that's it***. *Change it* turns the line into a box holding its text; *Leave it out* strikes it through and offers *Put it back*. All real buttons; the line is part of each button's accessible name.
- A list that comes back after an edit moves focus to its first marked line and is announced. `STORIES_CHANGED` shows the new list with their unsent edits kept where the ids still exist.
- ***That's not it*** opens its box under the list, focused; *Carry on* is off until something is typed; *Put it back* and typed edits survive it. It is on every version of the list.
- `cannot` is said above the list, in today's words (*"One thing we can't do yet: …"*).
- [x] **Step 1: Write the tests:** each sentence in *The words* appears where the table says; *Something else* sends the typed words, never *"Something else"*; blank sends nothing for that id; *That's enough* carries what was typed; no line left disables *Yes, that's it*; *That's not it* sends the words and the edits made so far, and empty words send nothing; *You first said* shows only with `instead`; Name it opens at *What should we call it?* when there is a list, and as today when there is none; no screen says *story*, and `machineryIn` finds nothing; at 375 px nothing scrolls sideways.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS, and `bash scripts/check-describing.sh` in mock mode, extended by one step that changes a line and agrees.
- [x] **Step 5: Commit** — `feat(web): a way to say something else, what a blank means, and the list to put right`

### Task 6: A new app's plan, its files and its builder
**Files:** Modify `agents/{plan,lead}.ts`, `api/plan.ts`, `platform/authoring.ts`, `build/{round,moves,guards}.ts`, `screens/plan/plan.tsx`; Tests beside each
**Interfaces — Produces:**
```ts
// Plan gains, defaulted so stored plans still parse:
//   stories: Story[] | null        storyMarks: { changed: string[]; removed: string[] }   (removed: their texts)
// PlanInput gains stories: Story[] | null.   LeadView gains stories: string | null.
commitPlan(token, projectId, baseCommit, files: { path: string; content: string }[], message?): …   // one commit
readStories(token: string, projectId: string, ref: string): Promise<string | null>
```

- **With a list**, the model is given it as *"What we agreed the app does, line by line"* and answers the five parts, `assumed`, and `storyChanges`. It is told: *"Never say anything that goes against a line. Ask nothing: put what is still undecided in assumed."* `onlyYouKnow` is always `[]`. On the first writing, `storyChanges` must be empty; on a correction, `applyChanges` makes the new list and its marks.
- **Without one** (*Name it yourself*, or older work), today's prompt plus `WHAT_WE_KNOW`; any question `alreadyKnown` finds is dropped.
- *Yes, build that* commits `docs/plan.md` and `docs/stories.md` together, from the version agreed.
- **The lead** gets the file straight after the plan, under *"What it must do, a line each (docs/stories.md). Before you answer done, check that the code does each one. Where the person's later words differ, the later words win."* `guards.ts` refuses its write or delete of `docs/stories.md`: *"docs/stories.md is what we agreed with them: build to it, never change it"*.
- `ask_person`'s guard refuses a question `alreadyKnown` finds, unless it is for a secret: *"we already know that, or it is ours to decide: go on without asking"*.
- [x] **Step 1: Write the tests:** a plan with a list has no questions, whatever the model sent; `storyChanges` on a first writing is refused; the correction *"let them edit it"* changes one line, marks it, and the page shows it under *This also changes what you agreed*; agreeing sends one commit with both paths; a plan stored without the new fields still parses; the lead's view holds the list and gives up a file, never the list, when room is short; each guard by its own words.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS, and `check-describing.sh` and `check-building.sh` in mock mode.
- [x] **Step 5: Commit** — `feat(server): the plan, the app and its builder all work from the agreed list`

### Task 7: A change to an app that has one
**Files:** Modify `agents/change.ts`, `api/plan.ts`, `build/round.ts`, `screens/plan/plan.tsx`; Tests `agents/change.test.ts`, `api/plan.test.ts`, `screens/change/change.test.tsx`

- `ChangeInput` gains `stories: Story[] | null` and `since: string[]` (the Changes already in `docs/plan.md`, which the list may not reflect). `ChangeAnswer` gains `storyChanges`. Marks and page are Task 6's; the agree commit carries both files.
- The prompt gains `WHAT_WE_KNOW` and: *"Say which lines this change alters, adds or takes out, and leave every other alone."* Questions found by `alreadyKnown` are dropped. Still two at most.
- No file, or one edited by hand: `stories: null`, no `storyChanges` kept, no file written. The list is never invented for an old app.
- The lead's change section names the altered lines.
- [x] **Step 1: Write the tests:** *"let them edit until the seminar"* changes one line and leaves the rest byte for byte; an app without the file commits `docs/plan.md` alone, as today; a hand-edited file is left untouched; *Not now* changes nothing; a fix of ours never alters the list.
- [x] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS, and `check-seeing.sh` in mock mode.
- [x] **Step 5: Commit** — `feat(server): a change says which agreed lines it alters`

### Task 8: Try the questions before any app is built with them
**Files:** Modify `scripts/walk/making.ts` and its self-test; Create `scripts/walk/asking-trial.ts`

`makeApp` gains `agreeStories(stories: Story[]): Promise<Edits>` (default: no edits) and `stopAt?: 'stories'`, which returns the intake and makes no project. The trial runs twelve descriptions through our real server to that point, three times each, and prints the questions, what was dropped and why, the list, seconds and cost.

**The twelve are not the benchmark's four, nor worded like them**: a lab equipment log, field-trip sign-up, a vocabulary drill, a seminar's reading order, an anonymous question box, a group-project tracker; then *"something for my class"*, 600 words with one real request inside, one that contradicts itself, one asking for email and Canvas, one that needs nothing asked, and one in halting English.
- [x] **Step 1: Self-test** first: `stopAt` creates no project; edits are posted; a fourth round is answered; *That's not it* with words is posted once and its round answered. FAIL → implement → `ALL PASS`.
- [x] **Step 2: Ask `manifest-coord` for the platform window**, then run it. An intake key is spent each time and a person has ten a day: ask for a test setting of `MANIFEST_INTAKE_DAILY_KEYS`, never a change to `.env`.
- [ ] **Step 3: The bar**, over 36 runs: no question that undoes what they said, asks what we know, or offers what we cannot do; at most one run in twelve with a question that does not matter; median questions 6 or fewer, and **of the questions after the eighth, none that does not matter**; the clear request asks none; every list marks as a guess what nobody said; median wait from a press to the next screen under 15 seconds.
- [x] **Step 4: Read what was dropped.** If a good question was dropped in more than two runs, loosen the second reader. **If it dropped nothing in 36, take it out**: it is a call and a wait for nothing.
- [x] **Step 5: Change words, not code**, until the bar holds; at most three rounds of tuning, then take it to Rich. **He reads six of the lists.** Commit — `test(walk): twelve descriptions, and what we ask about each`
  - **Done 2026-12-22.** 36 runs, 36 lists. A median of 5 questions; the clear request was asked nothing, three times of three; a median wait of 11.6 s; 4 questions dropped, all by the second reader, so it stays; $1.26. **Rich read six lists** (tracker 2, question-box 1, vocabulary 1, cannot 1, contradicts 1, halting 2): *"they're good"*.
  - **The three field-trip lists prove nothing**: the writer's example at the time, *"Sign up for one field trip."*, matched their description.
  - **8 of the 36 lists had exactly ten lines, the most the form then allowed**, so some may have been cut short. It cannot be told from what was kept.
  - **Open, and not to be tuned now** (`manifest-coord`): a request that contradicts itself is not asked which of the two it means (contradicts, 3 of 3); what the instructor wants to see was not asked in 1 of 3 vocabulary runs; *"more than one homework at a time"* was asked in 3 of 3 halting runs, and does not matter.

### Task 9: Did it make better apps? And close
**Files:** Modify `packages/bench/src/{types,persona,run,report}.ts` and tests; `docs/{walkthrough,agents,ORIENTATION}.md`, `docs/plans/roadmap.md`

- The stand-in instructor also reads the list, from its facts only: it changes a line a fact contradicts, adds a fact no line holds, says *That's not it* when three or more lines go against the facts, and otherwise says yes. Never more than a person would: three edits at most.
- `AppResult` gains `asking: { rounds: number; questions: number; planQuestions: number; buildQuestions: number; edits: number; notIt: number; seconds: number; usd: number; factsHeld: string[]; storiesFile: Story[] }`. **`factsHeld`**: the checker's model names, for each fact, the line that states it, read **before** the stand-in's edits; a line id that does not exist does not count. The baseline's twelve plans, saved in Task 1, are read the same way.
- The report shows it as its own section, never part of *Works*. The spec's rule stands: the request's checks decide, not our list.

**Better means**, fixed now, over three runs of each request against a baseline on the same model:

| | Keep it if | Take it to Rich if |
|---|---|---|
| Questions that undo or repeat | none in 12 apps | any |
| Facts found | more than the baseline's plans held | no more |
| *Works* and safety | no fall of two or more apps, no new safety failure | either |
| The person's time | median 6 questions or fewer, never over 15 before the list | more |

*Works* alone cannot prove this: twelve apps show only a gap of about six. The person's time cannot be measured by a machine, so **Rich makes two apps of his own with a clock running**, and says whether the extra screen earned its place.
- [x] **Step 1: Tests**: a fact matched to a missing line does not count; the stand-in's fourth edit is dropped; runs without `asking` still open in the report. FAIL → implement → PASS. Commit — `feat(bench): what we asked, what it found, and what it cost the person`
- [x] **Step 2: Run** the baseline's four requests three times, `--label asking`. Tell Rich first if it would pass 2 USD. *Run 2026-12-23, 4.12 USD (Rich approved 5). Against the table above; the whole reading is in `packages/bench/README.md`, "With better questions":*

  | | Measured | By the table |
  |---|---|---|
  | Questions that undo or repeat | one that offers to undo: reflections 2, *"Can students post after the seminar starts?"*, when the request says *before the seminar* (the baseline asked it too). None repeated | Take it to Rich |
  | Facts found | 15 of 51 on the first lists (14, 15, 14 read again); the baseline's plans held 20, 23, 21 | Take it to Rich |
  | *Works* and safety | 1 of 12 as scored, from 6. By hand 3 work, 5 do not, 4 cannot be told. No safety failure seen; most safety checks were not reached | Take it to Rich |
  | The person's time | median 5 questions, 7 at most | Keep it |
- [ ] **Step 3: Rich's two apps, and his decision** on the table. Record his words.
- [ ] **Step 4: Sweep**: moments 3, 4 and 5 of the walk-through, with the third-round sentence replaced and dated; `agents.md`'s roster; ORIENTATION; the roadmap; *What executing this plan found*. **Tell the owner of *the agent tries its own app* where the list is and its format, and the skills plan's owner that its baseline is now this one.** Commit — `docs(plans): asking better questions — executed`

## My calls, for you to overrule
- **The plan page stays**, though a confirmed list covers its first two parts. It says what is kept, who gets in and AI, which the list does not.
- **The list comes before the name**, so nothing exists while it is being put right.
- **Naming the open thing is not shown** ("we're asking about late posts"). The question says it.
- **We do not ask how sure they are**, and give no progress bar. We cannot honestly say how many rounds are left.
- **Dropped questions are recorded, never shown.** They are how we learn what to fix.
- **The instructor's edits are not polished.** Their line may read less well than ours; it is what they meant.

## What executing this plan found

### 2026-12-22, on the branch `asking-better-questions` (cut from `main`)
**The order changed.** Rich moved this ahead of Luna against Sol on 2026-12-22 (`5a0d444`), so Task 1 Step 1's gate is now only that the Sol baseline is read. Step 5 (the baseline's understanding, saved from `app.sqlite`) is the coordinator's. Tasks 8 and 9 need the platform and Rich.

**What Task 1 found:**
- **The store's version is 14, not 11** (the slower model took 12, 13 and 14). The upgrade here is to **15**. `COLUMNS` still leaves out `waiting_since`, as the plan says.
- **A round's answers stop at 24,000 tokens** (`b04f97c`); the questions, the list and the plan have only their three-minute ceiling.
- **Strict output writes fields in the schema's order** (`56d8996`), so in every new schema what is decided comes before what follows from it: the six things before the questions, a line's text before where it came from.
- **Intake's model is the platform's setting** (`MANIFEST_INTAKE_MODEL`; its default in the code is still `default-chat`). Rich moved it to the capable model on 2026-12-21, as `2026-12-21-luna-and-sol.md` records; `.env` was not read to see it. The second attempt is told why (`again`, `model/client.ts`), and the reason is kept (`problems.reason`).
- **What we cannot do still holds**: no email from an app, no Canvas (FE-20), no sign-in limited to a class, no new package (FE-32). `WHAT_WE_KNOW` is true today.
- **A long conversation may use more than one of a person's ten keys.** A key lasts 30 minutes, and one that ends is renewed, which is one of the ten. Six rounds is one or two, far from ten.

### 2026-12-22, Tasks 2 to 7 built, on the branch
**What is proved, and against what.** Every rule of our code (ceilings, what is dropped, the flow, the edits, the files, the guards) is tested against the **scripted** model, whose answers we wrote, and the mock's walk-through. **No real model has been asked anything here.** Whether the prompts draw out what an instructor knows, whether the second reader earns its call, how long the calls take and what they cost are all Task 8's to find out. `check-describing.sh`, `check-building.sh` and `check-seeing.sh` passed in mock mode on ports of our own (7302 and 7305), and both screens were looked at in Chrome at 375 and 1280 pixels wide, with nothing scrolling sideways.

**Before this is merged, or before anything is measured with it:**
1. The Sol baseline is read, and its understanding saved (Task 1 Step 5): the new flow does not store what the old one did.
2. *(Done since: `scripts/walk/making.ts`, which the benchmark makes its apps with, reads the list.)*
3. The store goes to version 15 the first time a merged server opens it. A copy of `app.sqlite` first: an older server cannot read a conversation at its list.

**For Rich, words he has not seen:**
- *"This list changed in another window. Read it again, then say yes."* (on the list; the plan's own sentence, said of the list) **Approved by Rich, 2026-12-22.**
- *"Taken out"* is his, for the plan. It is also on the list now, beside a line **we** took out to fit an edit: without it, a line would vanish with nothing said.
- Added to the prompts, which nobody sees: the form of a question and its guess; *never offer "something else"*; the whole prompt that works out what an edit changes; how a plan and a change say which lines they alter.
- **One approved prompt has a benchmark app's words in it:** the list's writer is shown *"Post one reflection for each week's reading."* as an example of a line. It is built word for word, as approved. But *reflections* is one of the benchmark's four requests, so an example from none of them would be fairer. **Settled 2026-12-22: Rich approved *"Sign up for one field trip."* in its place. That matched the trial's own field-trip description, so he chose another the same day: *"Add one song to the class playlist."* No description, request or test is about music.**

**Where the plan was departed from, and why:**
- `worthAsking` is also given how many were asked (its own rule needs it), and a question dropped because the reader could not be had is recorded as `unread`.
- A guess over 120 characters is refused with the reason, not cut by the schema (m189).
- `writeStories` is also given the lines they took out, or one could come back after *That's not it*. `applyChanges` is given whose words asked, or a line their correction asked for would be saved as *our guess*.
- `Intake.stories` also holds `removed`, `again` and `sent`: lines we took out, that it was written again, and what they sent and we have not answered, so a failure or a reload loses nothing typed.
- **The plan contradicts itself on questions nobody has read.** Task 2's test asks all three after seven; the Global Constraint says none unread after the eighth. The constraint won (`manifest-coord`, after the review): one more is asked after seven, none after eight, and the rest are kept as `unread`.
- *That's not it* is taken with every line left out. The plan refuses it, but someone who struck them all is just who should be asked what we got wrong.
- Once there is a list, a day's limit or an administrator's wait **offers** *Name it yourself* and never does it for them, as it does before one. Taken, the list is not agreed, and the plan is written as today's is.
- Unsent edits outlive another window's change only where the line still says the same, not by its number alone: a list written again uses the numbers for other lines.
- A plan's `stories` and `storyMarks` are optional, not defaulted, so a plan with no list is as it was. With a list, the plan's model is not shown *What we understood*, which may be what they said was wrong.
- The file is read again when a change is agreed, and left alone if it was edited by hand since.
- An address typed in a line, or in *That's not it*, counts as their words for who may be staff.
- Task 7's tests were written with its code, not before. Two of its rules were broken on purpose to see their tests go red (the file read again at the agreement, and a fix that never alters the list).

### 2026-12-22, a fresh reviewer read `994a821`: ten findings, all put right
- **A gap in the plan's own signatures:** `understand` and `writeStories` were not given the list that *That's not it* is about, so *"the last line is backwards"* meant nothing to either. Both now are, as the person had left it, and the writer is told to write again, word for word, every line their words do not touch. Such a line keeps its number and where it came from.
- A skip took back answers already given to a round whose reading had failed. It keeps them, and once a round is on screen a day's limit offers *Name it yourself* and never does it for them.
- A second window, hearing the refusal of another's press, repeated its own last one: it could say yes for them. A press is repeated by itself only while its window waits on it.
- Someone who gave up on the list lost all they had said on it. The lines they typed, what they left out and what they said was wrong now reach the plan, as their words. The list is still not one they agreed to.
- A line only partly beyond us vanished whole. It is shown beside *"One thing we can't do yet"*, marked *Taken out*, in their words (`couldNot`).
- Answers name their round, and are refused `409 QUESTIONS_CHANGED` for another: a question's id is only its round's. Nothing is said: the next round is on screen.
- A word changed by hand **inside** a line of `docs/stories.md` still reads back, so a later change wrote over it. A change now keeps the hash of the file it was planned from, and leaves any other alone. (The file read back is not refused for it: before a change is planned, the words changed by hand are the list as it stands.)
- *Try again* after a reload failed with a `409` and spent a key. It makes the press that was sent.
- A separator pasted from a document (U+2028, U+2029) made the list unreadable. It is a line break.

### 2026-12-22, Task 8 Step 1 and Task 9 Step 1: the trial and the benchmark are ready, and neither has been run
- **`making.ts` reads the list**: `agreeStories` (by default it agrees), `stopAt: 'stories'`, and `asking`, which counts what was asked and times each wait to within a second or so. `MANIFEST_APP_DB` names the store of a server that does not run from the main checkout, so a branch can be tried without being merged. Work is called lost after 20 minutes, not 15: one press can now be three model calls, each asked twice.
- **The trial needs somebody to answer**, which the plan does not say: with every question blank, only one round is ever asked. The benchmark's stand-in answers, from a few facts written for each of the twelve.
- **It writes a page for a person** (`.data/asking/<time>/read-me.md`) and holds what a machine can: the median, the clear request, the wait, and whether the second reader dropped anything. So a dropped question now says who dropped it, our rules or the reader (`by`). Whether a question undoes, repeats or does not matter is read by hand.
- **The stand-in reads the list from its facts alone**, three edits at most in the whole conversation, contradictions first. A fact it adds, and *That's not it*, are in the fact's own words. *That's not it* is said twice at most: that limit is ours, because the plan sets none and a run must end.
- **`factsHeld` is read from the first list, before any edit of its own.** So the facts it then adds do not count as found. They do reach the app: a gain in *Works* may be the list's doing and not the questions', and the two are to be read side by side.
- **It leaves a question blank when its facts do not say and the page offers a guess**, as a person would. Before, it typed *"You decide."*, which would have been taken for their words.
- `AppResult.asking` also holds `facts`, how many there were: *found 2* means nothing without it. `storiesFile` is null when the code could not be kept, and `usd` when no list was agreed.
- **Nothing that decides a verdict was touched**: `checksSha` is the same as on `main`, so a calibration still holds. The reading of facts is in `persona.ts`, so that `platform.ts` is left alone.

### 2026-12-22, the plan's limits lifted (Rich: no working limit on a plan, only a hard check at about 128K)
**Why.** `row(400)` was a `maxLength` in the strict form, so a detailed brief was cut in the middle of a sentence as it was written, and the builder never saw the rest.

**Lifted:** the plan's five parts; what we assumed, each and how many; a line of the list, and how many; the changes to a list; how many things we say we cannot do; a line the instructor types, and how many they add. **Kept**, because they are short things: ids, titles, names, a question, a choice, a guess. The instructor's own boxes keep theirs too, and say so: 4,000 characters to describe it, 500 for an answer or a correction, 2,000 for *That's not it*.

**The hard check:** 128,000 characters (`PLAN_MOST`), counted by code, on the plan and the list together. A model that passes it is told by how much and asked once more; then it is refused. At *Yes, build that* it is counted again on the very files, and refused `PLAN_TOO_LONG`. The list alone may have half, or a list at the limit would leave no room for any plan.

**Where the words went, and what was cutting them:**
- **The builder's view.** The plan and the list were always whole there, but a long one took the room of the app's own files, which were then named as left out; past the view's size, the prompt itself was too long. On the capable model the view now grows by what the agreement is over 8,000 characters, so the files keep their room. **A smaller model** (an app at *high* is built on the on-campus one) cannot grow: it is shown the first part of each file, told that it is part 1 of so many, and reads the rest by its part (`docs/plan.md:2`).
- **The sign-in specialist** was given the plan's *Who gets in*, *What you see* and *What students see* through three fields of 500 characters in the builder's own form: the same silent cut. Lifted.
- **A change's long part** was cut at 4,000 in the builder's view, marked *(cut)*. It is now named, and read where the plan is.
- **Privacy answers** read the plan's first 32 KiB and were not told so. The capable model reads it whole; a smaller one still 32 KiB, and is told to answer null where the rest could matter.
- **The note to students** takes *What students see* whole. A long part gives it the first whole sentences, up to 400 characters: it is a note, and theirs to change on the page.
- **Their words while it is built** join `docs/plan.md`. When it is full they are left out of the file, never cut; the builder has read them.
- **The page:** a list of 30 long lines and a long plan were looked at in Chrome at 375 and 1280 pixels: nothing scrolls sideways. A part's own line breaks are kept there; in `docs/plan.md` a part is still one paragraph.
- **Time:** a plan, or a change, which is a whole plan written again, now has 10 minutes and 48,000 tokens, where it had 3 minutes. Privacy answers and the questions keep 3.

**Reasoned, not measured:** that the capable model takes the longest view (about 240,000 characters, some 65,000 tokens); that 10 minutes and 48,000 tokens are enough for the longest plan; that a model with no `max` keeps a short request short. **Known to be weak:** a very long plan for an app at *high*. The on-campus model must read it a part at a time, within 40 moves a step, and may not be able to write or change one at all.

**A new sentence for Rich** (`words.plan.tooLong`): *"This plan has grown longer than we can keep in one place, so we haven't saved it. Nothing is lost. Press Not quite, and say what we can leave out."*

**The better-apps plan** (`2026-12-22-better-apps.md`) Task 1 asks for `PLAN_MOST`, `tooLong` and the lifted limits: those are here, with its names. Its `detail`, its page and its measuring of the builder's view are not.

**No gap in the platform's API was met**, so `api-findings.md` has nothing new.

**Approved by Rich, 2026-12-22, at the merge:** the sentence *"This plan has grown longer than we can keep in one place, so we haven't saved it. Nothing is lost. Press Not quite, and say what we can leave out."*, and the first description's limit raised from 4,000 to 40,000 characters.
