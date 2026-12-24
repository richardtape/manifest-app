# pi on This Laptop: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rich makes apps with pi through the product itself, on this laptop, and says whether he likes them.

**Architecture:** pi runs in an ordinary Docker container, one for each piece of work, with a database and a small proxy that holds the model key. `builders/pi/` is an adapter to the interface of the split: it starts pi, hands it the job, passes on what it says and asks, and saves what it made through our checks.

**Tech Stack:** `@earendil-works/pi-coding-agent@1.10.0`, exact, over its RPC mode; the `docker` command; `node:24-alpine` with Chromium; git inside the container. No new package in our server.

**Spec:** [`2026-12-23-swappable-builders-design.md`](./2026-12-23-swappable-builders-design.md) (approved by Rich, 2026-12-23), its Step 2. **Needs [`2026-12-23-the-split.md`](./2026-12-23-the-split.md) merged first.** The trial it grows from: `~/Developer/manifest-trial-livepoll` (`drive.mjs`, `kit/`).

## Global Constraints

- **pi is for Rich and the test accounts only.** The container has the open internet and its isolation has never been measured. Our server refuses to start with pi as everybody's default.
- **What pi is given:** the instructor's words, their answers and the agreed list. Not our long plan, but for the one app made to compare.
- **Limits (Rich, 2026-12-23):** 5 USD a piece of work, 40 USD a month for each test account, 240 minutes.
- Building uses `default-chat-large` whatever the app's data. The app's own AI, tried or live, follows its data level.
- The rules on privacy, secrets, staff and words are the desk's, the same for every builder. pi's own guard is a help to pi, never the control.
- An instructor never sees *pi*, a container or a path. The page does not change.
- pi never holds the instructor's session, the conversation's token, a secret, or the model key.
- Nothing about quizzes, bookings, reflections or peer feedback in any instruction, guide or example.
- No source file over 400 lines, no test file over 800 (the split's test holds it).
- No Docker in `pnpm test`. The tests that need it run by `pnpm --filter @manifest-app/server test:docker`.
- **pi installs from the platform's own npm mirror**, never straight from npm (Rich, 2026-12-23), so what it tries is what a build gets: anything on npm, on request, and the packages of approved GitHub repositories (`manifest`'s RUNBOOK, *A package from GitHub*). The mirror takes no package from pi. Manifest's own scan checks every build.
- Containers are named `mfa-pi-<run id>-{agent,proxy,mongo}` and labelled `manifest-app.builder=pi`. Touch no container without that label.
- Paths are under `packages/server/src` unless they say otherwise. Worktree, branch `pi-on-this-laptop`. Nothing is pushed.

## The interface, as the split left it

*Corrected by `mani-split`, 2026-12-23. `packages/server/src/builders/builder.ts` is the interface, and its comments are the contract: read it whole before Task 1. Where a task below says otherwise, that file is right.* What matters most for pi:

- **A leg, not a job.** `open` and `close` come once a leg, and a round has several: Carry on, each answer it waited for, our own tries while no model answers, a renewed session. pi's conversation and container outlive a leg by `place` (Task 6), found again at `open`.
- **`desk.model` is read at each `go`**, never at `open`: a renewed session has another key, and the proxy must be given it. After Stop, reading it throws.
- **Nothing calls the builder** when they press Stop or write: the adapter looks at `desk.stopped()` and `desk.messages()` itself, often enough for the 5 seconds of Task 6.
- **`moved` ends the `go`** with `conflict`. The round reads the app again, calls `forget`, then `go`: `bringIn` belongs at the start of that `go`. Within the old one the desk has the old app and every save is `moved`. The round counts the conflicts, three at most.
- **After a restart, or a Stop, nobody calls `forget`:** compare the commit pi's workspace is on with `desk.base()` at each `go`.
- **`agreed(plan)`:** our own commit put their words in `docs/plan.md` after a `go` that was done. pi's workspace must take that file and that commit before its next save.
- **A failure of our own import check is not counted** in the round's three tries: the adapter needs a limit of its own, or pi goes on until its money is spent.
- **Went `refused`:** pi asks its model through the proxy, not `desk.model.client`, so the adapter makes the `ModelError` itself, by the codes listed at `Refusal`. `MODEL_BUDGET_EXHAUSTED` is what becomes the card at the cap.
- **`Desk.modelAnswered` must end our wait** (Task 6 adds it; called `heard` in the design, but `heard` on this interface is how many of their messages were read). While no model answers, the round waits and tries again by itself, and only an answer through `desk.model.client` ends that today. For pi it is `modelAnswered` that must: what `answering` does as an answer begins, and `heard` when it is whole (build/session.ts). Without it the page goes on saying that no model answers while pi works, and a stall is taken for the same wait and tried again, each try paid for, for a day. Two tests: *"after a wait, pi's first answer is the round at work again, and a built round needs nothing"*, and *"after a wait, an answer and then a stall is told, and not tried again by itself"*.
- **Words have a most:** a line and an account 200 characters, a question and its fallback 300, `cannot` 120 (`MOST`, build/checks/words.ts). Trim what pi says first. The desk refuses more, and an empty one, and the round never shows a refused word at `done`; but a refused `cannot` is dropped, so have pi say it again first.
- **Who is staff:** `desk.instructor()` and `desk.mayBeStaff(emails)`. `briefOf`'s `staff` comes from the first.
- **Some reports are in our lead's words:** the staff refusals name a specialist pi does not have (`ask_cwl`, build/checks/staff.ts), and a failure ends *"Fix it with a commit, then answer done"* (build/failures.ts, build/steps/holds.ts, `CONFLICT` in build/steps/writing.ts). The adapter says them to pi in pi's own terms.
- **A null report is not "the first time".** It also follows new words of theirs, a conflict, an answer and a Carry on. And a report comes again at each `go` until a commit lands. The adapter knows by its own place whether pi has the brief, and which report pi has had.
- **A cap of its own** (Task 1) is said in two places: `SESSION` in build/session.ts, and the card at the cap, in build/round/ending.ts.
- **After Stop and after `close`** nothing a builder does is acted on: the round and the desk refuse it.
- **`close` holds the person up:** they are told how a leg ended only after it. Stop the container without waiting for more than it needs.

## Settled before Task 1

*By `mani-pi`, 2026-12-23, from the code as it is. Where a task below says otherwise, this is right.*

- **Finding a builder (Tasks 1, 6):** the round and the planner are given a lookup, `(name: string) => Builder`, which is `builderNamed` unless a test gives another. `builders/choice.ts` knows the names there may be. pi itself arrives in Task 6.
- **A change planned for pi (Task 1)** writes no *In detail*, and an older one is dropped from `docs/plan.md`: it would be stale. Ours then writes only what its next change makes true, as it does today: the older text stays in the app's history.
- **`pinned` (Task 2)** is the packages of the blueprint's skeleton, by name, and every `ubc-manifest-*` the app has. A test compares our list with the skeleton itself.
- **A third installed piece is coming**, `ubc-web-components`, from the platform's unmerged `better-apps`: it is pinned too, when the app has it. Its guide is two files, `SKILL.md` and `GUIDE.md`, written beside each other (Task 3). Nothing here waits for it.
- **Pages (Task 3):** in new apps from that branch a page is in `pages/` and sent by a route, and `public/` is for everybody. The pack says so; `SYSTEM.md` says nothing against it, and points to the pack.
- **The mirror on 7108 is not yet locked against publishing.** That comes with the same branch. Task 5's test of a refused publish runs against a throwaway mirror with the new settings (`manifest-betterapps/infra/verdaccio/config.yaml`, read only). **Nobody tries a publish against 7108.** Until it is locked, *"the mirror takes no package from pi"* does not hold on this laptop, and Rich is told so before Task 7.
- **The kit's extensions (Task 3)** import pi's own packages, which our server does not have. They are left out of our typecheck, stay thin, and what they decide is in plain modules with tests.
- **Images are named by digest (Tasks 3, 5)**, the base and the database: a tag is not exact.
- **`Place.up` (Task 5)** also takes `stopped: () => boolean`, and gives up when it is true: a third piece of work waiting its turn must still stop at once.
- **Docker away (Task 5)** is shown in the words the page already has for a wait, since the page does not change. Our server's log says the real cause.
- **What the proxy passes on (Task 3):** only the request fields it knows, no `x-litellm` header of pi's, and an image only as a `data:` address, so that nothing pi writes makes the gateway fetch an address.
- **How the proxy reads the app's `manifest.yaml` (Tasks 3, 5):** `/workspace` is a volume of the agent's container, and the proxy has it read-only. It never follows a link there, and never says what it read.
- **Copies kept (Tasks 7, 8):** `/job/brief.md` and the starting files of the chapter page and of Live Poll, before their containers go, for the sandbox spike (`mani-room`).
- **Memory and processes (Task 5):** 4 GB for each `agent`, 512 MB for each `mongo`, two at once at most: this needs Docker at 12 GB, which Rich is setting (it had 7.75 for everybody). 1,024 processes, not 512: about 20 open pages of Chromium fill 512, and then pi's shell can start nothing (`mani-room`, measured 2026-12-23). `SYSTEM.md` has pi close the pages it opens.
- **A dropped `docker exec` leaves its program running** when that does not read its input, even with an init (`mani-room`, measured). So Stop, and a new leg, end what is left by its name inside the container, and look that it is gone (Tasks 5, 6).
- **`PiEvents.ask` (Task 4)** answers what `Desk.ask` does, `{ goOnWith } | 'wait' | { refused }`, and not a string: pi must be told which.
- **The cost of an answer** is null when the gateway sends none, as it did for streamed answers in the trial. The session's own cap, held by the gateway, is what keeps the 5 USD.
- **Quiet (Task 6)** counts the building model's lines alone, and looks at pi's own events too: the proxy says a line only when an answer ends.
- **The 400 and 800 lines** are held in `build/` and `builders/`, as the test holds them.

## Review Focus

1. **Docker is not running, or the image is not built.** The instructor's work must wait and say so, not end as a fault in their app. *(Task 5)*
2. **pi stops talking but its process is alive.** The model proxy saw nothing for 10 minutes: it is stalled, and says so, and *Carry on* works. *(Task 4)*
3. **An app with a very large file** (a video, a data dump) that pi put in the workspace. *(Task 2)*
4. **The laptop slept part-way.** The container is still there, its clock has jumped, and pi's request has failed. *(Task 5)*
5. **An app made by our builder, changed by pi, then changed by ours again.** *(Task 7)*

## File Structure

| File | Holds |
|---|---|
| `builders/choice.ts` | which builder a piece of work gets |
| `builders/pi/index.ts` | the adapter: `Builder` and `Working` |
| `builders/pi/rpc.ts` | pi's protocol: lines in and out, events, one prompt to its end |
| `builders/pi/place.ts` | where pi runs: `Place`, and its Docker version |
| `builders/pi/workspace.ts` | files in, changes out, someone else's commit brought in |
| `builders/pi/briefing.ts` | the job as pi is told it |
| `builders/pi/kit/` | the image, `SYSTEM.md`, `say`, `ask_instructor`, `run-app`, `sign-in-as`, the proxy |
| `build/checks/packages.ts` | a package added with its lockfile |

---

### Task 1: Which builder, and what it is given

**Files:** Create `builders/choice.ts`; Modify `store/{schema.sql,migrate.ts,runs.ts}`, `config.ts`, `build/round/{index,live,ending}.ts`, `build/session.ts`, `agents/plan.ts`, `api/plan.ts`; Test beside each

**Interfaces — Produces:**
```ts
export interface BuilderChoice { everybody: string; people: Record<string, string> }   // email, lower case → name
export function choiceFrom(env: NodeJS.ProcessEnv): BuilderChoice
export function builderFor(choice: BuilderChoice, email: string | null): string
// Builder gains
limits: { capUsd: number; durationMinutes: number }      // ours 2 and 240; pi 5 and 240
wantsDetail: boolean                                      // ours true; pi false
// Run gains, store version 16
builder: string            // 'ours' for a run kept from before
place: string | null       // the builder's own: pi's session and container
```
- `MANIFEST_APP_BUILDER` (default `ours`) and `MANIFEST_APP_BUILDER_PEOPLE`, as `instructor@example.ca=pi,…`.
- `MANIFEST_APP_PI_DETAIL=1` has the planner write `detail` for pi too: the app to compare.

- [ ] **Step 1: Failing tests**
```ts
it('refuses to start with pi for everybody')           // the message names MANIFEST_APP_BUILDER and why
it('refuses a builder it does not know')
it('gives a person on the list theirs, whatever the case of their email, and everybody else ours')
it('keeps the builder a round began with after the setting changes, through Carry on and a restart')
it('gives the next piece of work on the same app the setting of then')
it('a store at version 15 opens at 16, its runs ours')
it('starts a model session with the builder\'s own cap')
it('writes no detail when pi will build, and docs/plan.md has no In detail')
it('writes it for pi under MANIFEST_APP_PI_DETAIL')
```
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** The planner is told by leaving `detail` out of its schema and its instruction, not by asking for it empty.
- [ ] **Step 4: Run** the server and web tests. Expected: PASS; a plan with no detail already shows no *Read the whole plan*. **Commit** — `feat(server): each piece of work has its builder`

### Task 2: What a commit may carry

**Files:** Modify `platform/source.ts`, `build/checks/files.ts`, `build/desk.ts`; Create `build/checks/packages.ts`; Test beside each

**Interfaces — Produces:**
```ts
export type Change =
  | { op: 'write'; path: string; content: string; encoding?: 'base64' }
  | { op: 'delete'; path: string }
// Builder gains
mayAddPackages: boolean                                   // ours false; pi true
export function packagesRefused(before: { packageJson: unknown }, after: { packageJson: string; lockfile: string | null }, pinned: string[]): string | null
```
- `packagesRefused` answers why not when: `package.json` changed and the lockfile did not; a version is a range; the lockfile's root does not list the same packages at the same versions; an address in it is not `https://registry.npmjs.org/`; or a package of `pinned` (what the skeleton had) changed or went.
- **`docs/plan.md` joins `docs/stories.md`**: no builder writes it. Our own note of their words is not a builder's commit.
- **The platform's own limits, said before it is asked:** text at most 1 MiB; a picture, PDF or font, by its bytes, at most 2 MiB, as base64; no other binary; 500 files and 8 MiB in one commit. What passes them is refused by its path and size, in words pi can act on.
- Files the app already has are read as text, and as base64 when they are not text, so that pi's copy is whole.

- [ ] **Step 1: Failing tests**, one for each rule above, and: *"a base64 file is not searched for secrets as text, and its path still is"*, *"ours may still not add a package"*, *"a font of 40 KB is sent with encoding base64"*, *"a 30 MB file is refused by name"* (Review Focus 3).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS. **Commit** — `feat(server): a commit may carry a font, and a package with its lockfile`

### Task 3: The kit

**Files:** Create `packages/server/src/builders/pi/kit/{Dockerfile,SYSTEM.md,run-app,sign-in-as,proxy.mjs,dev.env}`, `kit/agent/{models,settings}.json`, `kit/agent/extensions/{say,ask,guard}.ts`; `scripts/pi-image.sh`; Test `builders/pi/kit.test.ts`, `kit/proxy.test.ts`

From the trial's `kit/manifest-pi-signin`, `kit/image`, `kit/proxy`, `kit/tools`. **Read each before copying it: the trial's names (S5) and its made-up instructor go.** What changes:

- **`SYSTEM.md`** says: `/job/brief.md` is what was asked and agreed; write how you will build it to `docs/how-it-is-built.md` first, and read that file when the app has one; never change `docs/plan.md` or `docs/stories.md`; the app's name and address never change; who is staff comes from the brief, by `config/staff.json` and the installed sign-in. The done list stays. Its rules on staff, secrets and data level are the lead's, from `builders/ours/prompt.ts`.
- **The guides are not copied into the kit.** Each installed piece's guide, and the blueprint's pack, are written as skills when the work starts, so they are always the platform's own.
- **The proxy** allows `POST /v1/chat/completions` and `GET /v1/models`, takes the key on its standard input, and prints a JSON line for each answer: model, cost, `fallback`, milliseconds to the first word, the longest quiet, status. Never a body or the key. It has two ports: one for pi, for the building model alone; one for the app under trial, for **only the models its `manifest.yaml` may use**, read at each request (`default-chat-onprem` until a level is set). *(Since Rich's word of 2026-12-23, an app up to `high` may use `ubc-luna`, or `ubc-terra` when they ask for better; only `very-high` stays on-premise.)*
- **`run-app`** passes the app's own `env` entries from `manifest.yaml` too. The trial's did not.
- **The npm registry is the mirror**, `http://host.docker.internal:7108/`, by the image's `NPM_CONFIG_REGISTRY`. npm then writes that address in the lockfile for each package (measured 2026-12-23, npm 11.21.3, with `replace-registry-host` or without): Task 5 puts npm's own back.
- **pi's own folder** is written afresh from the kit before each `go`, but for its session files, since pi can write there.

- **`ask_instructor`** takes a question, the answer pi would go on with, and `secret`: the name the app reads it by, when it is one. A secret has no default.

**Interfaces — Produces:** in `builders/builder.ts`, `ModelHeard { model: string; costUsd: number | null; fallback: boolean; firstWordMs: number | null; longestQuietMs: number | null; status: number }`: one line of the proxy.

- [ ] **Step 1: Failing tests:** the proxy refuses `/key/generate`, another path, another model, and an app at `very-high` asking for `default-chat`; its lines hold no key and no body; `SYSTEM.md` and the extensions hold no `S5`, no test person, and none of the four words the benchmark uses; every version in the Dockerfile is exact.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.**
- [ ] **Step 4:** `bash scripts/pi-image.sh` builds `manifest-app-pi:1.10.0`. Expected: `docker run --rm manifest-app-pi:1.10.0 pi --version` prints `1.10.0`. **Commit** — `feat(server): what pi works with`

### Task 4: Talking to pi

**Files:** Create `builders/pi/rpc.ts`, `builders/pi/briefing.ts`; Test beside each, with a pretend pi that is a small Node script

**Interfaces — Produces:**
```ts
export interface Pipe { write(line: string): void; lines: AsyncIterable<string>; closed: Promise<number | null>; end(): void }
export interface PiEvents { say(line: string): string | null; ask(question: string, fallback: string | null, secret: string | null): Promise<{ goOnWith: string } | 'wait' | { refused: string }>; busy(): void }   // `say`: null, or why it was not said
export function talk(pipe: Pipe, events: PiEvents): {
  prompt(text: string): Promise<{ ended: 'settled' | 'error' | 'closed'; last: string | null; error: string | null }>
  steer(text: string): Promise<boolean>       // a message while it works; false: it had already finished
  abort(): Promise<void>
  session(): Promise<string>
}
export function briefOf(job: Job, staff: { puid: string | null; email: string }[]): string    // /job/brief.md
```
- Lines are cut at `\n` alone. A prompt ends at `agent_settled`, never `agent_end`. **A last message whose `stopReason` is `error` is an error**, though pi looks finished.
- The brief has, in order: what they first wrote; what we asked and what they said, or what we went with; the list; for a change, what is asked now and which lines it alters; for a fix, what went wrong; who the instructor is. `detail` only when the plan has it.

- [ ] **Step 1: Failing tests:** a line of 1 MB arrives whole; U+2028 inside a string does not cut a line; `agent_end` alone does not end a prompt; an error at the end is an error; a message sent as pi finishes answers `false`; the brief of each of the three kinds, whole, as expected text; the brief never holds a line struck off the list.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS. **Commit** — `feat(server): how we talk to pi, and what we tell it`

### Task 5: Where pi runs

**Files:** Create `builders/pi/place.ts`, `builders/pi/workspace.ts`; Test `builders/pi/place.test.ts` (the commands it would give), `builders/pi/place.docker.test.ts`; Modify `packages/server/package.json` (`test:docker`)

**Interfaces — Produces:**
```ts
export interface Place {
  up(run: string, given: { key: string; baseUrl: string; stopped: () => boolean }): Promise<'new' | 'as-it-was'>
  run(run: string, command: string[]): Pipe                       // two ways, live
  put(run: string, files: { path: string; bytes: Buffer }[]): Promise<void>
  heard(run: string, on: (answer: ModelHeard) => void): () => void // the proxy's lines
  down(run: string): Promise<void>
  sweep(keep: (run: string) => boolean): Promise<string[]>
}
export function dockerPlace(options?: { image: string }): Place
export function workspace(place: Place, run: string): {
  begin(files: { path: string; bytes: Buffer }[], base: string): Promise<void>   // git, the base as its first commit
  changes(): Promise<Change[]>                                                    // against the base, .gitignore obeyed
  bringIn(files: { path: string; bytes: Buffer }[], base: string): Promise<{ overlaps: string[] }>   // a git merge
}
```
- **`changes()` writes `https://registry.npmjs.org/` for the mirror's address at the start of each `resolved` in `package-lock.json`**, and touches no other address, so that `packagesRefused` still refuses any other host. Without it, every package pi adds is refused.
- **Nothing outside `builders/pi/place.ts` knows of Docker.** Step 3's sandbox is another `Place`.
- `agent` runs as a user that is not root, with `--cap-drop ALL`, `--security-opt no-new-privileges`, 4 GB, 2 CPUs, 1,024 processes and an init, on the default bridge, so that no Docker network is made. `proxy` and `mongo` share its network. No folder of the laptop is mounted. The key goes to the proxy on its standard input, never on a command line.
- **At most two at once.** A third waits, as an app waits its turn on the line.

- [ ] **Step 1: Failing tests** with a pretend `docker`: the exact arguments; no key in any of them; Docker away or no image gives `MODEL_UNREACHABLE`'s wait, in the page's own words for it, tried again by itself, and is no failure of the app (Review Focus 1).
- [ ] **Step 2: Failing tests** with real Docker: `npm install is-odd@3.0.1 --save-exact` in the container, then `changes()`: every address is npm's, and `packagesRefused` answers null; an attempt to publish to the mirror from the container is `401`; a round trip of 1 MB each way; `changes()` after a new file, an edited one, a deleted one and a font; `node_modules` never among them; `bringIn` keeps both sides' edits to different files, and names one that overlaps; `up` on a stopped container answers `as-it-was` with its files there; `down` leaves no container or volume; a container paused for 60 s and let go still answers (Review Focus 4).
- [ ] **Step 3: Run** — FAIL. **Step 4: Implement. Step 5: Run** — PASS. **Commit** — `feat(server): a place for pi to work, on this laptop`

### Task 6: pi, as a builder

**Files:** Create `builders/pi/index.ts`; Modify `builders/index.ts`, `build/round/index.ts` (keeping and clearing), `main.ts`; Test `builders/pi/pi.test.ts`, with the pretend pi and a pretend `Place`

**Interfaces — Consumes:** Tasks 1 to 5. **Produces:** `pi(place: Place): Builder`. `Desk` gains `modelAnswered(answer: ModelHeard): void`, `place(): string | null` and `keepPlace(place: string | null): void`.

- The first `go` of a piece of work sends the brief, by pi's own place and not by a null report; a report goes into the same conversation as *"Manifest could not take it as it is. Fix this, then finish as SYSTEM.md defines done:"* and the report.
- When pi settles: `changes()`, then one `save`, with pi's last account as `account`. `refused` goes back as a report, inside the same `go`, three times at most, then `limit`. `moved`: end the `go` with `conflict`; at the next one, `bringIn`, tell pi which files overlap, and save again.
- An account or line our words check refuses is asked for once more, then replaced by the last `say` that passed. **What pi says never stops the work.**
- `say` shows as the line now. One that is refused is dropped, and pi is told why.
- **A question with a default never stops pi.** A secret does: `go` answers `waiting`, the container is kept, and the next `go` tells pi only that it is set.
- Messages from the instructor (`desk.messages()`, looked at as pi works) are steered in. One that arrives as it finishes starts another prompt before `done`; `heard` counts those pi was given, and `keep` saves the count.
- **Quiet for 10 minutes** at the proxy, with no command of pi's running, is `stalled`.
- **Kept:** the container stays, stopped, after Stop, the cap, a third failure, a limit or a restart. It goes when the work is done or set aside, or 7 days after its last use, by a sweep at start and once an hour. When it is gone, *Carry on* begins again from the brief.

- [ ] **Step 1: Failing tests**, one for each line above, and:
```ts
it('Stop: pi is told to stop, its process is gone within 5 s, and nothing it wrote is saved')
it('Carry on after Stop goes on in the same conversation, on the app as it is now')
it('a restart of our server, then Carry on: the same')
it('at the cap: the card with 5 USD, and Carry on starts another session with the key changed at the proxy')
it('nothing pi can read holds the key, the token or a secret')
it('the page is told the same five steps, and no word of how')
```
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS, the four gates. **Commit** — `feat(server): pi, as a builder`

### Task 7: For real, by us first

Needs 7100 with the higher limits: `bash scripts/gateway-controls.sh start local MANIFEST_AGENT_SESSION_CAP_USD=5 MANIFEST_AGENT_MONTHLY_USD=40`, in `manifest`. **It restarts the control plane and signs everybody out: agree the window with the other sessions, and tell Rich just before.** Our server runs from the worktree on a port of its own, with pi for `instructor`.

- [ ] **Step 1:** *"A page where my students can see which chapter we are on this week, and I can change it."* Expected: built, answering, signed in as instructor and student; `docs/how-it-is-built.md` there; the page's lines plain.
- [ ] **Step 2:** A change by pi, *"Show last week's chapter too."*; then one by our builder; then one more by pi (Review Focus 5). Expected: each built, and nothing earlier lost.
- [ ] **Step 3:** Stop part-way and *Carry on*; restart our server part-way and *Carry on*; write a message part-way. Expected: as Task 6 says.
- [ ] **Step 4:** Look for the key in the agent's environment, its files and its processes. Expected: nowhere.
- [ ] **Step 5:** Fix what this finds, each with a test. Record times, costs and refusals here. About 6 USD. **Commit** — `docs(plans): pi, tried for real`
- [ ] **Step 6:** A review of the whole branch on the most capable model. Then ask Rich to merge.

### Task 8: Rich's turn

- [ ] **Step 1:** 7105 on `main` with pi for Rich's account and `instructor`, and 7100 as in Task 7.
- [ ] **Step 2:** Rich makes **Live Poll**, from the trial's brief, twice: as this plan has it, then with `MANIFEST_APP_PI_DETAIL=1`. We do not say which we expect to be better.
- [ ] **Step 3:** Rich makes whatever they like, and changes one of them. What they say is written here, in their words, with each app's time and cost.
- [ ] **Step 4:** What they ask for becomes tasks here. **Done when Rich says pi works well.** Then the sandbox's own design, from [`2026-12-23-pi-in-the-sandbox.md`](./2026-12-23-pi-in-the-sandbox.md).
- [ ] **Step 5:** Put 7100's limits back when the testing ends, and say so.

## What executing this plan found

*2026-12-23, by `mani-pi`. Tasks 1 to 7. Where this section and a task above differ, this is what was built. Task 8 is Rich's.*

### pi, tried for real

On 7100, through a server of our own, as the test account `instructor`, with `default-chat-large`. Every one was built, and tried in a browser, signed in as the instructor and as a student.

| What was asked | By | From the build's start to built | Cost, USD |
|---|---|---|---|
| *A page where my students can see which chapter we are on this week, and I can change it.* | pi | 5 min 30 s | 0.59 |
| *Show last week's chapter too.* | pi | 7 min 2 s | 0.54 |
| *Show the date I last changed the chapter, under it.* | ours | 1 min 25 s | 0.14 |
| *Let me add a short note under the chapter, that students see too.*, with a message part-way | pi | 5 min 32 s | 0.49 |
| *Let me clear last week's chapter if I made a mistake.*, with Stop and Carry on | pi | 5 min 5 s | 0.48 |
| *Show students how many weeks we have done so far.*, with our server killed part-way | pi | 1 min 40 s, then 8 min 41 s | 0.97 |
| A new app: a class password opens this week's reading, which the instructor can change | pi | 34 s to its question, then 8 min 36 s | 0.80 |

- **4.22 USD in all**, planning included. **85 to 89% of the input was cached**: pi's conversation only grows. Its largest request was 66,308 tokens.
- **Nothing earlier was lost** when pi, ours and pi again changed one app.
- **The message** was taken within 24 seconds, and what it asked for was built. **Stop** was answered in 27 ms, and pi was gone about 2 seconds later. **After the crash** the page said that the work was interrupted; Carry on went on in the same conversation.
- **The model's key** was nowhere in pi's environment, processes or files. **The secret** was asked for by name; its value was in nothing pi could see, in 24 looks through the build, nor in our database or log.
- **Memory:** pi's container used at most 750 MB of its 4 GB, the proxy 31 MB, the database 126 MB.

What it found. The first three are mended, and no real model has yet read the new words for the third:

- pi wrote the instructor's own email among the staff, since the brief gives it, and the desk refused it, in 3 of 5 runs. The brief says which of the two makes them staff.
- *What changed* told pi's last correction, and not the work.
- pi said *We can't: …* of what it could not try, and the instructor was told that something could not be done. That line is for what they asked for, alone.
- **Not pi's:** an answer picked from our choices ("Use any of these") reached the list without the choices, and was lost. Mended on `answers-whole`.
- **Not pi's:** after signing in with CWL a person lands on the app's front page, wherever they were going. That is the sign-in package's.

### Decided on the way

| What | Why |
|---|---|
| **A command of pi's goes on while it prints, works or receives**; it is ended after 10 minutes of none, and after 60 whatever it does | A command that never returns showed *working* for ever. Rich, 2026-12-23: look at progress, no hard limit |
| **What the app has in its lockfile keeps its hash and its name** (`build/checks/lockfile.ts`) | npm finds a package by its hash before its address: another package could be installed as `passport` |
| **No builder writes under `node_modules`, or `npm-shrinkwrap.json`** | The first lands over what npm installed, and npm prefers the second to the lockfile we check |
| **The laptop and the platform are closed to pi**, but for the npm mirror, by rules in its own network that it cannot undo | From Docker's default network it reached the platform's database and identity provider |
| **Each server clears only its own containers**, by a second label, its store's | Two servers may have pi at once |
| **pi's place is given back as soon as its work is saved** | The build and the draft need no pi, and there are two places |
| **pi compacts before 272,000 tokens** | Input costs double beyond it |
| **A second look before a save** for the marks of our own merge | Twice they would have been saved as finished work |
| **Our server takes only an image made from its own kit** | An older one would have been used without a word |
| **A step inside the container that failed is asked once more** | git's own housekeeping got in its way, 2 times in 40 on a busy laptop |
| **The card at the cap names what the platform really gave** | It named the builder's own limit, whatever the platform's was |
| **A place whose last save is not known to have landed is never cleared** | It may hold the only copy |
| **For our own builder too:** one path twice in a commit, half a character, and a NUL anywhere in a text are refused by us first | The platform refuses them, but for the last, where it looks at a file's beginning alone |

### Known, and accepted for Rich and the test accounts alone

**Each is to be settled before pi is anybody else's.**

- pi's container has the open internet, and **nothing limits the disk it fills**, which the platform's database shares.
- **The app under trial can ask pi's own model**: they are one container and one user. It needs a container of its own. Until then nothing but made-up data is tried.
- What the app writes into pi's output is heard as pi's. It can do no more than pi could.
- The lockfile's rules hold while **the platform's builds start with an empty npm cache**. A cache kept between builds needs another look.
- The builder is chosen by who starts the work: a change by somebody listed, on somebody else's app, is pi's.
- A server that is killed and not started again leaves pi at work, up to its cap.
- Two of our servers have two places each, about 20 GB of containers at the most.
- After a return to the code before this, pi's containers stay until somebody removes them by their label.
- Not tried for real: a message that arrives just as pi finishes.

*The mirror on 7108 is locked against publishing since the platform's `fb1b2006`: what "Settled before Task 1" says of it was true when it was written.*

### Task 8, Rich's turn

- **Merged 2026-12-23** (`91ad73d`), with pi for `instructor` and `colleague` on 7105, since Rich uses both.
- **Rich made Live Poll once**, as *Answer in class*, from the trial's own words and 26 agreed lines: built in 29 min 21 s for 2.03 USD, 93% of the input cached. The platform's scan refused the first build for three packages; pi replaced them by itself.
- **There was no second one** with the long plan. Rich, 2026-12-23: *"I'm not going to do another pi test, I'm happy to progress."* So what the long plan is worth to pi was not measured.
- **pi also builds in a closed room**, by `mani-room`'s spike: [`2026-12-23-pi-in-the-sandbox.md`](./2026-12-23-pi-in-the-sandbox.md) is where that goes on.

### After it: an app's own AI, up to `high`

Rich, 2026-12-23: only `very-high` data needs the on-premise model. Merged 2026-12-24 (`e00b534`), for both builders.

- A new app that uses AI starts on `ubc-luna`. `ubc-terra` is for when the instructor asks for something better, and they are told once that they can. At `very-high`, and where no level can be read, `default-chat-onprem` alone. Apps that exist keep what they have.
- **No builder can save an app that names a model and does not declare its data's level**: the platform reads a missing one as `medium`.
- **Tried for real, 2026-12-24.** The same request to both builders, at `high`, on `ubc-luna`: the answer began on the page after 2.3 s (ours) and 1.3 s (pi's), in about 30 pieces. Asked for *"a better AI model"*, pi moved its app to `ubc-terra` in 4 min 15 s for 0.52 USD, and twelve sentences were answered whole, from 3.0 to 7.6 s.
- **Not tried:** our own builder moving an app to `ubc-terra`. It cannot run an app, so the instructor has to try it.
- **Open:** whether `high` data may reach a provider outside Canada is still the Privacy Office's to say before a launch, and the platform's assessment says so.
- **A change with nothing to do offers no *Yes*** (merged 2026-12-24, `3a78bc7`): the page says why instead. Its planner is told whether the app has a larger model, by its manifest.yaml, and is asked once more where there may be work beside its "nothing". Tried with the real planner, 12 plans and corrections: 11 right. **The one that was not:** a correction that takes all the work back ("Forget the heading. Just use a larger AI model.") kept its *Yes*, with the reason said beside it.
