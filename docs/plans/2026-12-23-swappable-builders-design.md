# Swappable builders, with pi as the default: design

**DRAFT, 2026-12-23, by `mani-betterapps2`, for Rich to approve. Nothing here is built.** It takes the place of [`2026-12-23-builder-comparison.md`](./2026-12-23-builder-comparison.md), which Rich dropped, and of the order and stages in [`2026-12-23-pi-in-the-sandbox.md`](./2026-12-23-pi-in-the-sandbox.md), whose Stage 1 and findings Step 3 below still uses.

## Why

Rich, 2026-12-23: *"I just want to best app creation experience for our users. That is pi.dev right now."* Ours may get better, or another may come along, and we should be able to swap. So the part of our server that writes an app becomes one of several **builders** behind one interface, and pi becomes the default.

**What success looks like:** an instructor describes an app and gets one that works and looks finished, as Live Poll did. They never see, or need to know, which builder made it. Adding a builder later means writing one adapter, in its own folder, and changing nothing else.

## Decided by Rich

| | |
|---|---|
| **The builder** | pi, as the default. Ours stays, and others can be added |
| **Building models** | Apps are **built** with the OpenAI models whatever their data. Only an app's **own** AI, on very-high-risk data, must be on-premise. *(The platform already works this way: `MANIFEST_AGENT_BUILDER_MODELS`, its default)* |
| **No comparison, and no benchmark for now** | He judges by making apps |
| **The order** | Split the large file; test with pi; then the sandbox |
| **File size** | *"we really shouldn't be building very large files like that!"* |
| **What pi is given** | The instructor's own words, their answers and the agreed list. pi writes its own plan for how to build, as it did in the trial. One app is also made with our full plan, for him to compare |
| **Branches** | `better-apps` merges to `main` before the split. `trying-its-own-app` is set aside, not deleted |

## Approaches considered

| | What it is | Trade-off |
|---|---|---|
| **A. Hand over a whole job** *(chosen)* | Our server gives a builder a job and gets progress, questions and files back | Each builder works its own way; one adapter each. pi can be tested before the sandbox exists |
| B. Every builder is a program in one sandbox | The same shape for all | Ours would be rebuilt to fit, and nothing could be tried until the sandbox was finished |
| C. Swap only the thinking loop inside our steps | The least work | pi would lose its shell and browser, which are why it is better |

## What is shared, and what belongs to a builder

| Shared, whichever builder | A builder's own |
|---|---|
| The questions, the list, the plan the instructor approves | How it plans the work |
| The line (one piece of work at a time on an app), Stop, Carry on, the restart | Its loop, prompts and tools |
| The model session, its cost cap and its clock | How it reads and writes files |
| The checks on every commit, and the commit | Whether it runs and browses the app itself |
| Build, release, the draft, "does it answer?" | How it keeps its place between one instruction and the next |
| Three tries, then ask the instructor | |
| Everything the instructor sees: the five steps, the five states, all words | |

**The page does not change.** Its five steps stay. For pi, the first step is where it writes, runs and tries the app, so it lasts longer, and its progress lines are what the instructor follows.

## The interface

The names may change in the plan; the shape is the design.

```ts
/** One piece of work, the same for every builder. */
interface Job {
  kind: 'first' | 'change' | 'fix'
  words: string[]                      // the instructor's own, in order
  answers: { ask: string; answer: string | null; usual: string }[]
  list: Story[]                        // what they agreed, a line each; for a change, with what it altered
  plan: Plan                           // the short plan they approved, and `detail` only when it was written
  base: string                         // the commit the work starts from
  fix: Fix | null                      // for a fix: what went wrong, as today's builder is told it
  app: { name: string; slug: string }  // never to be changed
  staff: { puid: string; email: string }[]
  guides: string                       // the blueprint's, and each installed piece's
}

/** What our server lends a builder while it works. Every one of these is checked by us. */
interface Desk {
  files: { list(): string[]; read(path: string): Promise<string | null> }
  save(base: string, changes: Change[], message: string): Promise<
    { saved: string } | { refused: string } | { moved: string }>   // the new commit; why not; the app changed meanwhile
  say(line: string): void              // one plain line, through our words check
  ask(question: Asked): { goOnWith: string } | 'wait'   // 'wait': end this `go`; it comes back with the answer
  heard(answer: ModelHeard): void      // each model answer: its cost, how long it was quiet, whether the smaller model gave it
  model: { baseUrl: string; key: string; name: string }
  stopped: AbortSignal
}

interface Builder {
  name: string                         // 'ours' | 'pi' | …
  open(job: Job, desk: Desk, resume: string | null): Promise<Working>
}
interface Working {
  /** 'build it' first; then, on the same work, what our checks or the platform refused. */
  go(instruction: Instruction): Promise<
    | { done: true; account: string; cannot: string | null; read: number }   // how many of their messages it read
    | { done: false; why: 'waiting' | 'stalled' | 'gave-up' | 'model' | 'cost'; error?: Error }
  >
  tell(words: string): void            // the instructor wrote something while it worked
  place(): string | null               // what `resume` takes after a restart
  close(): Promise<void>
}
```

- **`save` is the only way out.** Ours calls it many times, as it does today. pi's adapter calls it once, when pi says it is finished, with everything that changed. A refusal goes back into the same pi conversation, as a failed build does.
- **If somebody else changed the app meanwhile, nothing of theirs is lost.** `save` answers `moved`. pi's adapter brings the new commit into pi's workspace, pi settles anything that overlaps, and it saves again: three times at most, then the instructor is told, as today.
- **A file may be text, or a picture or font.** `Change` carries text only today. pi's Live Poll had two fonts. The platform already takes such files, up to 2 MiB.
- **Questions.** One with a default never holds the work up. One without, or one for a secret, ends the `go`, and the next brings the answer. For a secret it says only that it is set: a builder never sees the value.
- **What the instructor writes while it works.** A builder says how many of their messages it read. Any it missed starts another `go`, so none is marked read and forgotten.
- **pi's proxy is ours**, so it reports each answer through `heard`. The notice that a smaller model is working, and trying again when no model answers, then work for pi as they do for ours.
- **A failure never starts a new builder conversation.** The same one is told what went wrong, up to three times, then the instructor is asked, as today.
- **A builder never holds the instructor's session, the conversation's token or a secret.** It gets the model key, and in Step 3 not even that.
- **Which builder** is written on each piece of work when it starts, so a restart or a swap never changes builder half-way. The next piece of work on the same app may use another: the app's own repository holds all either needs.
- **The setting** is `MANIFEST_APP_BUILDER`, the default's name, and a list of people who get another (for testing). No instructor is offered a choice.

### Two of today's rules that change for pi

| Rule today | For pi |
|---|---|
| No package may be added, because our server cannot remake the lockfile | **pi may add one**, with npm, so `package.json` and `package-lock.json` change together. The commit check then asks that both agree and that every version is exact, and the platform's own scan still refuses a dangerous one. Pieces every app has (sign-in, components) stay as they are pinned |
| Our specialist writes who is staff | pi follows the sign-in guide. **The check stays ours for every builder**: nobody becomes staff whom the instructor did not name, and an owner is never dropped |

The other commit checks are the same for both: no secret, no `Dockerfile` or `.npmrc`, the name and address kept, plain words.

### Files in the app

- `docs/plan.md` and `docs/stories.md` stay **ours**: what was agreed. From Step 2, no builder may change them. (Today only `docs/stories.md` is protected, so doing this in Step 1 would change what ours does.)
- **When pi is to build, the planner does not write `detail`.** It would otherwise be in `docs/plan.md`, where pi would read it. The page then has no *Read the whole plan*, as for a plan made before that existed.
- pi writes its own plan to **`docs/how-it-is-built.md`**, and reads it again when it changes the app later. Never shown to the instructor.

## Step 1: the split

**Nothing anybody sees changes.** `build/round.ts` (2,361 lines, and a test of 5,399) becomes small files, each with one job:

| New place | Holds |
|---|---|
| `build/round/` | the round itself: its steps in order, the store, Stop, Carry on, the restart |
| `build/steps/` | one file a step: writing, holds together, build, draft, answers |
| `build/session.ts` | the model session: cost, cap, clock, the smaller model, waiting for a model |
| `build/failures.ts` | tries, what a failure becomes, what the instructor is asked |
| `build/checks/` | the commit checks every builder meets, taken from `guards.ts` |
| `builders/builder.ts` | the interface above |
| `builders/ours/` | today's lead: its loop, moves, view, prompt, the sign-in specialist |

- **No source file made here is over about 400 lines, and no test file over about 800.** A test holds that for these folders, so they cannot grow back.
- The other large files (`keeper.ts`, 1,161 lines; `happenings.ts`, 845) are not part of this work. They are named here so that the next plan to touch one splits it.
- **Done when** every test that passes today passes with no change to what it expects, the eight acceptance scripts pass, and one app made on the real platform goes through as before.

## Step 2: pi, on this laptop, for testing

- pi runs in an **ordinary Docker container on this laptop**, one for each piece of work, with its own database and a small proxy beside it that holds the model key. It is the trial's kit, tidied and brought into `builders/pi/`. The version is exact: `@earendil-works/pi-coding-agent@1.10.0`.
- **It is not a safe place for a real instructor's work.** It has the open internet and has never been tested for isolation. So pi is given only to Rich and the test accounts, by the list in the setting, and our server refuses to start with pi as everybody's default until Step 3 is done.
- pi gets: a shell, a browser, `run-app`, `sign-in-as` (it browses as the instructor and as students; a test tool, never in the app), the guides as skills, `say` and `ask`.
- **The AI that pi tries the app with is the one the app will really use.** The proxy reads the app's own `manifest.yaml` for its data level, and until one is set it offers only the on-campus model. In the trial pi was offered another, and the summaries then failed on Manifest. The people and answers it tries with are made up, so no real data is involved.
- **Cost.** The trial's app cost 2.06 USD, over today's cap of 2 for a piece of work. **Proposed: 5 USD a piece of work, and 40 USD a month for each test account** (today 10). *Carry on* grants another 5, as today it grants another 2. The clock stays at today's 240 minutes. The platform holds both limits itself, so 7100 is started with these for the test.
- **Stop** ends pi within seconds and keeps its container, so *Carry on* goes on from there. So does running out of money, a third failure, or a restart of our server. The container goes when the work is finished or set aside, or after 7 days; after that, *Carry on* starts again from what was agreed. If the app changed meanwhile, pi's copy is brought up to date first.
- **What Rich does:** makes apps with it, through the product, and says what he thinks. First Live Poll twice: once with his words, answers and list, once with `detail` written as well. Then whatever he likes, a change to one of them included.
- **Done when** Rich says it works well.

**After he has chosen:** if pi does better without our long plan, the planner stops writing `detail` for it, and what is left is the short plan the instructor approves.

## Step 3: the sandbox, then pi for everybody

Its own design and plan, in the platform's repository, starting from `2026-12-23-pi-in-the-sandbox.md`: prove isolation first, then build it. What this design fixes now:

- Only `builders/pi/` knows where pi runs. Moving it from a laptop container to the platform's sandbox changes that folder alone.
- The platform offers a place to work and a way to talk to what runs in it, and knows nothing of pi.
- pi becomes everybody's default only when isolation has been measured and Rich says so.
- **Two things there change the approved spec's words and are Rich's to decide then:** the model key kept beside the sandbox and not in it, and a sandbox that reaches only the package mirror and the model.

## Goals, and what this is not

- **Not** a choice for instructors, or a plug-in system for other people. Builders are ours to add.
- **Not** a second builder kept equal to the first. Ours stays working, tested and ready. New effort goes to pi.
- **It would be a failure** if the split changed what ours does; if the page began to show what a builder is; or if a rule about privacy or staff held for one builder and not another.

## Constraints

- The approved platform spec is changed only by Rich. Steps 1 and 2 need no platform change.
- The gateway key expires on 2027-01-01. Rich renews it before Step 2.
- Real work on 7100 is agreed with the other sessions first.
- An app made before any of this can still be changed, by either builder.

## Risks

- **Slower.** Live Poll took pi 24 minutes against 10. The instructor waits longer, with more to read.
- **The faults that come from the list stay.** Last night, class sizes became locks, and one agreed need was never asked about. pi builds what the list says. That is worked on separately.
- **pi moves fast.** One folder speaks its protocol, and its version is exact.
- **Setting `trying-its-own-app` aside** means our own builder does not learn to try its apps. If ours becomes the default again, it is there to pick up.

## Left to whoever plans it

*A fresh reviewer read this against the code on 2026-12-23. What it asked is answered above, by us, but for the money, which is Rich's.*

The exact names and file boundaries; how `Fix` is typed; how the store records the builder and its place; how the pi container is named, cleaned up and limited; whether `ask` reuses today's question cards as they are (it should).
