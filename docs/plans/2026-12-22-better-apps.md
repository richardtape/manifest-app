# Better Apps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: written 2026-12-22 for Rich to hand on. The order is agreed with him (his message of that afternoon). Corrected to his answers that evening: live updates only where an app needs them, components in plain web components with a plan of their own, and a comparison of three apps. The decisions below are his, given one at a time that evening.**

**Goal:** Faculty get apps that do what they asked, look finished, and hold up in a full classroom; and we learn, fairly, whether to move the builder to pi in a sandbox.

**Architecture:** Four parts, each shippable alone. Part 1 lets the plan carry everything the instructor said. Part 2 gives every new app installed sign-in and roles, and page components with a UBC style, in place of code each app writes for itself; live updates are there for an app whose plan needs them. Part 3 sizes the edge's request limit to a class. Part 4 compares today's builder with pi, both given Part 2.

**Tech Stack:** What is there: TypeScript, Fastify, zod and Vitest in `manifest-app`; the control plane, Caddy, Express 4 and MongoDB 7 in `manifest`. New npm packages of our own: two here, and the components from [`2026-12-22-web-components.md`](./2026-12-22-web-components.md). Part 4 uses `@earendil-works/pi-coding-agent@1.10.0`.

**Spec:** this file's *What we know* and *Topology*; `manifest/docs/superpowers/specs/2026-08-29-manifest-platform-design.md` §20, §24, §25; the evidence in `~/Developer/manifest-trial-livepoll/RESULTS.md`; `manifest/docs/superpowers/plans/2026-12-21-skills-and-toolkits.md` (approved, partly superseded: Task 8).

## What we know (measured 2026-12-22)

| Fact | Where |
|---|---|
| On a detailed brief (Live Poll), today's builder on `gpt-6.2-sol` passed 18 of 18 checks in 10 min for 0.97 USD; pi passed 16 in 24 min for 2.06 USD. **Rich: pi's app is "substantially better"**, for how it looks and works. One app each | trial folder |
| The schema's `row(400)` cut two plan rows mid-sentence. Strict output stops at a `max`; it does not make the model write less. **Lifted since**, on `asking-better-questions` | `agents/plan.ts` |
| The understanding agent said we cannot use CWL. The new branch's `WHAT_WE_KNOW` says *"Everyone signs in with CWL"*, which is also wrong: Live Poll's phones join with no sign-in, on the platform as it is | `agents/asking.ts` |
| All 12 saved Sol apps wrote their own staff check, `auth/staff.js` | bench run `2026-12-22T16-48-52-668Z` |
| Our build scan refused `pptxgenjs@4.0.1` and `exceljs@4.4.0` for what they bring in. Overrides that passed: `image-size` 2.4.0; `unzipper` 0.12.5, `uuid` 11.1.1 | pi's `package.json`, `runs/pi2/workspace` |
| Both apps poll about every 2 s. The edge allows 600 requests a minute per address, so about 20 phones behind one address use it up | `routing/caddy.ts:225` |
| pi's app has no front-end framework and no build step, and is the better looking | trial folder |

## Topology (agreed by Rich, 2026-12-22)

**Blueprint** = the stack only. **Service** = what the platform runs (Mongo). **Toolkit** = our facade, real code, no screens. **Component** = a piece people see. **Skill** = guidance; each toolkit and component brings one. **Starter** = a whole app, copied once. **Toolkits and components are installed as versioned packages, never copied.** Components are standard web components in TypeScript, shipped as plain JavaScript. Picture: https://claude.ai/artifact/KtBaXsmrS2Xx7oqY7siMS4

## Decided by Rich, 2026-12-22

Put to him one at a time by `manifest-betterapps`. He took the recommendation each time but the last, where he chose more money.

| | Question | His answer |
|---|---|---|
| **D1** | Where the packages are published | Public npm, as `passport-ubcshib` and `ubc-genai-toolkit-llm` are. **Rich publishes; an agent never does.** Names: `ubc-manifest-signin`, `ubc-manifest-live`, `ubc-web-components` |
| **D2** | The new request limits, **and the spec's words for them** | Yes to both. Requests a minute per address: production solo 600, class 6,000, large course 12,000, public 6,000; sandbox and staging 6,000. The words: *"per address, per minute: 600 for solo, 6,000 for a class or the public, 12,000 for a large course; 6,000 in sandbox and staging. A class may share one address."* |
| **D3** | The button that opens the detailed plan | *"Read the whole plan"* |
| **D4** | Part 4's money, and the gateway key, which **expires 2027-01-01** | **20 USD** hard stop; Rich renews the key before Part 4 |

The check on a plan's length is 128,000 **characters** (Rich, the same day).

## Global Constraints

- **Read both repositories' `CLAUDE.md` and `docs/ORIENTATION.md` first.** Stage by name, never `git add -A`. Nothing is pushed. Passwords are Rich's to type.
- **Never edit the platform's spec** (`2026-08-29-manifest-platform-design.md`): draft the words, and Rich decides.
- **Nothing about quizzes, bookings, reflections or peer feedback goes into a prompt, a fact or a guide**: those are the benchmark's requests, and it would stop measuring anything.
- **Agree with `mani-calib` before starting** (`ListAgents`, `SendMessage`): it holds `manifest-app-questions`, `manifest-app-trying`, 7105, and the platform window. Part 1 starts from its branch. If it is gone, ask Rich.
- Never run `pnpm test` in `manifest` while anyone uses 7100: it empties the control plane's tables.
- A faculty member never sees infrastructure words. *We*, everywhere. New words on a page are Rich's.
- **No length cap on a plan or an agreed list, except the 128,000 character check (`PLAN_MOST`). Never truncate one.**
- Package versions are exact. A Critical or High finding with a fix blocks a build, ours included.

## Order

**The components have their own plan and their own agent, and may start at once.** Parts 1 and 3 touch different repositories and may run at once. Part 2's Tasks 4 to 6 may run beside them. Task 7 waits for Part 1's merge, because both change the planner; Task 8 waits for Task 7 and for the components. Part 4 is last. **After Part 1 and again after Part 2, make three apps with the benchmark** (`--requests quiz,booking,reflections --runs 1`, about 1 USD). Three apps show only that nothing broke: read each one, and do not quote it as a score. A new safety failure stops the work.

## Review Focus

1. **An app that exists already**: its `docs/plan.md` has no detail, and its `auth/` is a copy. It must still plan changes and build. *(Tasks 1, 5)*
2. **A very long plan on the on-campus model**, which is shown 48,000 characters: the plan must not push out every file. *(Task 2)*
3. **A phone that sleeps, loses Wi-Fi or meets a redeploy** must catch up by itself. *(Task 6)*
4. **A helper whose email later belongs to somebody else** must not hand over access. *(Task 5)*
5. **An app that did not need live updates, changed later so that it does**, must gain them without losing anything. *(Task 7)*

---

## Part 1: the plan carries everything

*Repository `manifest-app`. Paths are under `packages/server/src`. Run tests with `pnpm test <path>`.*

> **Much of this part was built the same evening, by `mani-calib`, on `asking-better-questions` (`47dc044`, `82dfc62`). Branch from that branch, in a worktree of your own, and merge only after its holder's measuring run**, as `mani-calib` and `manifest-betterapps` agreed on 2026-12-22. Built there: `PLAN_MOST` (128,000 characters) and `tooLong`; no working limit on the plan's rows, what we assumed, the list or its lines; a plan over the check is asked for once more and then refused; the capable model's view grows by the length of the plan, and a smaller model is shown the first part and reads the rest by `docs/plan.md:2`; what we understood, questions and choices are no longer cut. **Do not rebuild any of it.** Tasks 1 to 3 below are what was left when it was read.
>
> `trying-its-own-app` also changes `agents/lead.ts` and `build/round.ts`, and merges later: agree with its holder before touching either.

### Task 1: The detail the builder works from

**Files:** Modify `agents/plan.ts`, `agents/change.ts`; `packages/web/src/screens/plan/plan.tsx`, `packages/web/src/words.ts`. Test beside each

**Interfaces — Consumes:** `PLAN_MOST`, `tooLong(...files)`, `planMarkdown`, `readPlanMarkdown`. **Produces:** `PlanAnswer.detail: string`; `Plan.detail?: string`, absent only on a plan kept from before.

- The five rows stay, as the short version the instructor reads. **`detail` is everything the builder needs**, in plain Markdown.
- Add to `PLAN_IS`: *"In \"detail\", write the whole plan for the person who will build it: each screen and who sees it; every rule, with what happens when it is broken; what is kept and for how long; what happens when many people act at once, when something fails, and when somebody comes back later. Leave out nothing they told us. Say which things are your own choice."* It may use headings of level 3 and below, and may name screens, never files or code.
- `planMarkdown` writes it last, verbatim, under `## In detail`. `readPlanMarkdown` takes everything after that heading. A correction or a change answers it whole again, in step with the rows.

- [ ] **Step 1: Failing tests**
```ts
it('round-trips detail with headings, lists and a code fence') // readPlanMarkdown(planMarkdown(p)).plan.detail === p.detail
it('reads a plan.md written before detail existed')           // plan.detail === undefined, rows intact
it('counts detail in the check')                              // tooLong refuses rows + detail over PLAN_MOST
it('a change answers detail whole, and the old one is gone')
```
- [ ] **Step 2: Run them** — FAIL. **Step 3: Implement.**
- [ ] **Step 4: The page** shows the rows, and D3's button opens `detail`, rendered as text with headings and lists only. Test: a `<script>` in `detail` is shown as words; it fits at 375 px.
- [ ] **Step 5: Run** the server and web tests, `pnpm typecheck` and the acceptance scripts in mock mode — PASS.
- [ ] **Step 6: Commit** — `feat: a plan has a detailed half, for whoever builds it`

### Task 2: Their own words, and a long view measured

**Files:** Modify `agents/lead.ts`, `build/round.ts`; Test `agents/building.test.ts`

- [x] **Step 1: Measure** what the code says is *"reasoned, not measured"*: the capable model, one call each at 120,000 and 240,000 characters through LiteLLM on 7106, asked for a word placed near the start. Record tokens, seconds and cost here. Needs the platform window. If the longer one fails or takes over 60 s to its first word, tell Rich before going on.
  *Measured 2026-12-23 on `gpt-6.2-sol`, one call each, the word found every time, no fallback. A one-word answer, with no thinking in it:*

  | Characters | Tokens in | First word | Cost |
  |---|---|---|---|
  | 120,000 | 33,550 | 1.1 s | 0.084 USD |
  | 240,000 | 66,859 | 1.0 s | 0.167 USD |
  | 280,000 | 78,003 | 1.1 s | 0.195 USD |
- [ ] **Step 2: Failing test**: the brief carries the instructor's first description, whole, under *"What they first wrote, in their words. Where the plan differs, the plan wins:"*, on a first build only.
- [ ] **Step 3: Implement. Step 4: Run** — PASS. **Step 5: Commit** — `feat(server): the lead sees what they first wrote`

### Task 3: True facts, for every agent that asks or plans

**Files:** Modify `agents/asking.ts` (`WHAT_WE_KNOW`, `KNOWN`), `agents/plan.ts` (`PLAN_IS`, `PlanInput`), `api/plan.ts`; Test `agents/asking.test.ts`, `agents/plan.test.ts`, `api/plan.test.ts`

- [ ] **Step 1: Replace** *"Everyone signs in with CWL, and the app can show each person's name."* with: *"People can sign in with CWL, and the app can show their names. An app can also have pages anyone can use without signing in, such as joining from a phone with a code. The instructor can let named colleagues or TAs in. The app can ask AI, make PowerPoint and spreadsheet files, show a QR code, and update everybody's screen as things happen."* **Rich approved the old words: show him the new ones.** The PowerPoint, QR and live claims are true today by hand-written code, as the trial's app shows.
- [ ] **Step 2: Failing tests**: `alreadyKnown('How should presenters sign in?')` is true; `alreadyKnown('Should students sign in, or join with just a name?')` is **false**; `PlanInput` carries `audience` and `cannot`, and both appear in the planner's message.
- [ ] **Step 3: Implement**, and have the *who gets in* instruction say who signs in and who need not. **Step 4: Run** — PASS.
- [ ] **Step 5: Try it for real**: the brief in `~/Developer/manifest-trial-livepoll/BRIEF.md`, once, to an agreed plan. Expected: no question about whether CWL can be used; presenters sign in and phones do not; `detail` names all five question kinds, both downloads, and who may add presenters.
  *Tried 2026-12-23 as far as the plan, which was not agreed, so nothing was built. Everything expected is there, and the line struck out (hiding an answer) appears nowhere. **One defect:** that line also held "names are never shown on the projector", so striking it out took the brief's privacy rule with it, and the builder is told that what a plan leaves out was left out on purpose. Rich has still to read it.*
- [ ] **Step 6: Commit** — `fix(server): what we can do, said truly to whoever asks and plans`

**Part 1 is done** when those tests pass, Rich has read one full plan, and the benchmark has run.

---

## Part 2: the first toolkits, and the components taken in

*Repository `manifest`, then `manifest-app`. **Sign-in and the components are pinned in the blueprint's skeleton, so every new app has them. Live updates are optional**: the plan says an app needs them, and our server adds them (Task 7). Nothing here waits for FE-32.*

### Task 4: A place for them

**Files:** Create `packages/kits/README.md` and `packages/kits/{signin,live}/package.json`; Modify `pnpm-workspace.yaml`, `eslint.config.js`, `vitest.workspace.ts`

- [ ] **Step 1:** Each is ESM JavaScript with JSDoc types and a `.d.ts`, `version` `0.1.0`, `files` listing only what ships, no install script, and a `SKILL.md` of at most 2,000 characters with `name` and a `description` beginning *"Use when"*.
- [ ] **Step 2: A test** packs each, installs the tarball into a copy of the skeleton, imports it, and fails on an install script, a file outside `files`, or an import from `packages/control-plane`.
- [ ] **Step 3: The README** says how to change, version and release one, and that Rich publishes. **Commit** — `feat(kits): a home for the packages every app installs`

### Task 5: `ubc-manifest-signin`

**Files:** Create `packages/kits/signin/{index.js,index.d.ts,SKILL.md}`; Modify `blueprints/node-ts-mongo/skeleton/{server.js,auth/*.js,package.json,package-lock.json}`, `blueprint.yaml`; Test `packages/kits/signin/signin.test.ts` and the existing `blueprints/{session-component,saml-request-cache,attribute-bridge,proof-app-*}.test.ts`

**Interfaces — Produces:**
```ts
export function createSignin(o: { client: MongoClient; staff: { puids: string[]; emails: string[] } }): Signin
export interface Signin {
  mount(app: Express): void            // form parsing, sessions, passport, /login, the callback, /login/failed, /auth/logout
  person(req: Request): { puid: string; email: string; name: string } | null
  roleOf(req: Request): Promise<'owner' | 'helper' | null>   // owner: in staff.puids
  requireStaff: RequestHandler         // 401 signed out, 403 otherwise; a page request is sent to /login
  requireOwner: RequestHandler
  helpers: { list(): Promise<{ email: string; joined: boolean }[]>; add(email: string): Promise<void>; remove(email: string): Promise<void> }
}
```
- The code moves from `skeleton/auth/`. **Those files stay, each re-exporting from the package**, because the sign-in specialist reads two of them by path and older guidance names them.
- A helper is added by email. **At their first sign-in their PUID is stored, and from then on only the PUID counts.** `staff.emails` works the same way.

- [ ] **Step 1: Failing tests**: each role on each guard, signed out included; a helper added by email gets in; after they have joined, another PUID with the same email is refused; a removed helper is refused on their next request; two copies on one database agree at once; no variable the platform injects has a fallback.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** The injection-drift test must read the package's source as it reads the skeleton's.
- [ ] **Step 4: Run** those and every blueprint test. Expected: PASS. A real sign-in through the IdP on a deployed proof app also passes.
- [ ] **Step 5: Commit** — `feat(kits): sign-in and roles, installed rather than copied`

### Task 6: `ubc-manifest-live`

**Files:** Create `packages/kits/live/{index.js,browser.js,index.d.ts,SKILL.md}`; Test `packages/kits/live/live.test.ts`

**Interfaces — Produces:**
```ts
export function createLive(o: { db: Db }): Live
export interface Live {
  changed(channel: string): Promise<void>                    // "something changed": never carries what
  stream(channelOf: (req: Request) => string | null | Promise<string | null>): RequestHandler   // null: 403
  close(): Promise<void>
}
// browser.js
export function follow(url: string, refresh: () => Promise<void>): () => void
```
- **The carrier is a capped Mongo collection, `live_signals`, read by one tailable cursor a copy.** The platform's Mongo runs alone, so change streams are not available. Nothing outside the package may know this: UBC's pub/sub toolkit plans delivery across servers as its step R6, and may replace it.
- Server: event-stream answers, a comment every 25 s, `no-transform`, signals within 200 ms joined into one.
- Browser: `refresh` runs once on opening, on each signal and on reconnecting, never twice at once; while the stream is down it runs every 15 s; reconnecting waits 1 to 5 s at random, so a class does not return in one instant; it runs when a sleeping page wakes.

- [ ] **Step 1: Failing tests**, with two servers on one database: a change on one reaches a page on the other within 1 s; 50 changes in 200 ms cause at most 2 refreshes; a killed server's pages are told of the next change by the other; a copy that starts later misses nothing after it connects; `null` gets `403`; signal documents hold a channel and a time only.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [ ] **Step 5: Through the edge**: a deployed sample stays open for 10 minutes and across another app's deploy.
- [ ] **Step 6: Commit** — `feat(kits): live updates, across every copy of an app`

### Task 7: Pieces an app has only if it needs them

**Files:** `manifest`: create `blueprints/node-ts-mongo/agents/optional/live/{SKILL.md,package.json,package-lock.json}`; modify `packages/control-plane/src/blueprints/registry.ts` if a `.json` file in a pack is refused; `scripts/` for the lockfile. `manifest-app`: `platform/project.ts`, `agents/plan.ts`, `agents/change.ts`, `api/plan.ts`, `agents/lead.ts`; tests beside each

**Why this way:** the builder may not add a package, and working out a lockfile inside Manifest is FE-32, which is not built. With one optional piece, the only two lockfiles an app can need are made beforehand and tested. **A second optional piece waits for FE-32**: do not make four lockfiles.

**Interfaces — Produces:**
```ts
export interface Optional { name: string; description: string; guide: string; packageJson: string; lockfile: string }
// platform/project.ts: the pack's text leaves optional/ out; optionals are answered apart
knowledgePack(token, blueprint): Promise<{ text: string; optional: Optional[] }>
// PlanAnswer gains
pieces: z.array(z.string())     // names from the list offered, or none
```
- The planner is shown each optional piece's `description` and told: *"Name a piece only if the app cannot do what they asked without it."* A name not offered is dropped. The instructor is never shown `pieces`.
- When the plan is agreed, our server commits `docs/plan.md` and, for each piece, its `package.json` and `package-lock.json`, **in one commit**. The lead then sees that piece's guide after the knowledge pack.
- A change can add a piece to an app that lacks it, by the same road. It is refused, plainly, if the app's `package.json` is neither of the two we know.

- [ ] **Step 1: Failing tests** in `manifest`: the optional lockfile is the skeleton's with only `ubc-manifest-live` and what it brings; `npm ci` passes with it; a changed skeleton pin fails until both are made again; the script that makes them gives the same bytes twice.
- [ ] **Step 2: Failing tests** in `manifest-app`: a plan with `pieces: ['live']` commits three files at once; with none, the app has no trace of it and the lead never sees its guide; an invented name is dropped; the lockfile's text never reaches a model; an older app gains live updates through a change, keeping everything else; the lead still may not touch either package file.
- [ ] **Step 3: Run** — FAIL. **Step 4: Implement. Step 5: Run** — PASS.
- [ ] **Step 6: Two real plans**: Live Poll's brief names `live`; *"I want students to post a short reflection on each week's reading before the seminar"* does not.
- [ ] **Step 7: Commit** in each repository — `feat: live updates, for an app whose plan needs them`

### Task 8: The builder uses them

**Files:** `manifest`: `blueprints/node-ts-mongo/{blueprint.yaml,agents/AGENTS.md,skeleton/server.js,skeleton/package*.json}`, the proof-app starter, `docs/superpowers/plans/2026-12-21-skills-and-toolkits.md`. `manifest-app`: `agents/lead.ts`, `agents/cwl.ts`, `platform/project.ts`; tests beside each

- [ ] **Step 1: Rich publishes both at `0.1.0`** (D1), and `ubc-web-components` is published by its own plan. Until then, test against a throwaway mirror, never the platform's own.
- [ ] **Step 2: Pin `ubc-manifest-signin` and `ubc-web-components`** in `blueprint.yaml` and the skeleton, and make Task 7's files again; the skeleton serves the components at `/ui`, as their plan's *Files* says; `make seed` warms the mirror; the skeleton's front page becomes a `<ubc-app>` page.
- [ ] **Step 3: `AGENTS.md`** gains *The pieces you build with*: sign-in's guide and the components' `SKILL.md`, and *how a good page works* (one main thing a page; the most used control first; say what an empty page, a save and a failure mean; a projector page fits its screen). Raise `PACK_CHARS` to 60,000 and test that the pack is never cut. **Remove its two instructions the builder cannot follow**: how to add a dependency, and reading `GET /v1/docs/agents`.
- [ ] **Step 4: The prompts.** The lead: *"Sign-in, roles and the page pieces are installed: use them, and never write your own staff check."*, and, when the app has live updates, *"Use live updates: never write a page that asks again every few seconds."* The sign-in specialist writes `config/staff.json` and guards routes with `requireStaff`. Test that the prompts name only packages the app has.
- [ ] **Step 5: Revise the skills-and-toolkits plan**, for Rich to approve: a toolkit is code with a guide, a catalogue entry has a `kind` (toolkit, component or skill), and a style is a set of the components' `--ubc-` values. Its Tasks 2 to 5 then serve that catalogue.
- [ ] **Step 6: Build Live Poll from the trial's brief** and run `~/Developer/manifest-trial-livepoll/score/`, its page script adapted to the new app, plus: a phone follows the presenter **within 1 second**; the instructor adds a helper, who gets in; the question and its chart fit 1440 × 900 with no scrolling. Expected: all 18, and these three.
- [ ] **Step 7: Commit** in each repository — `feat: apps are built from installed pieces`

**Part 2 is done** when Rich has used that app, and the benchmark has run.

*Next pieces, each its own small plan: PowerPoint and spreadsheet export (start from the overrides in* What we know*, and Live Poll's `lib/export.ts`), QR join, question editor and answering, AI (move `ai/llm.js` into a package).*

---

## Part 3: a full classroom

### Task 9: The limit fits the audience

**Files:** `manifest`: `packages/control-plane/src/routing/{caddy,routes}.ts`, `releases/{shape,release}.ts`; Test `routing/caddy.test.ts`, `releases/shape.test.ts`, the routes' boot test

**Interfaces — Produces:** `rateLimitFor(kind: 'sandbox' | 'staging' | 'production', audience: Pick<StoredAudience, 'scale'> | null): number`, in `releases/shape.ts`, passed to `buildRoute`'s existing `rateLimit`.

- [ ] **Step 1: Draft the spec action for Rich** (§24's table, *Edge rate limiting*; §20): *"per address, per minute: 600 for solo, 6,000 for a class or the public, 12,000 for a large course; 6,000 in sandbox and staging. A class may share one address."* **Stop until he says yes.**
- [ ] **Step 2: Ask Rich to find out from UBC's network team** whether phones on campus Wi-Fi reach an app from one shared address. The numbers assume the worst.
- [ ] **Step 3: Failing tests**: each D2 number by kind and scale; no audience recorded gives solo's; a route re-applied at boot keeps its limit; a load rehearsal still exempts its one address and puts back the same limit; changing the audience takes effect at the next deploy.
- [ ] **Step 4: Run** — FAIL. **Step 5: Implement. Step 6: Run** `pnpm test` in an agreed window, then `pnpm test:docker` for `routing/`. Expected: PASS.
- [ ] **Step 7: Prove it**: 100 people from one address on the sandbox Live Poll for 5 minutes, following as its phones do. Expected: no `429`. Then 6,001 requests in a minute from one address do meet a `429`.
- [ ] **Step 8: Commit** — `feat(routing): the request limit fits the audience`

*What this gives up: one hostile address can send ten times as much to a class's app. The container's own limits still hold, and nobody else's app is affected by its route's limit.* **One cost was missed here, found in Task 9's review:** the edge sets aside memory for a route's whole limit the first time it sees an address (24 bytes a request, so about 144 KB at 6,000 and 288 KB at 12,000; worked out from the plugin's source, not measured). Every app shares that edge, and it has no memory limit. A large course on 300 addresses is about 86 MB; 10,000 addresses on one public app would be about 1.4 GB. **Decide a bound before the first public launch.**

---

## Part 4: today's builder against pi, fairly

### Task 10: The comparison

**Files:** Create `~/Developer/manifest-builder-comparison/`, copied from `~/Developer/manifest-trial-livepoll/` without `runs/` and `secrets/`; results to `manifest-app/docs/plans/evidence/`

**Three apps, each made once by both builders** (Rich: *"3 will be fine"*): Live Poll, the weekly quiz (0 of 3 worked in the baseline) and office-hour booking (1 of 3).

**The question:** with the same plan, pieces and guidance, does pi make better apps? The trial could not say whether its better look came from pi or from its instructions.

- [ ] **Step 1: Make it fair.** Both get **the same agreed `docs/plan.md` and list**, made once by Part 1's planner, the same skeleton, `AGENTS.md`, model and level. Copy into pi's `SYSTEM.md` the lead's rules on staff, secrets, data level and words. pi keeps what is its own: running the app, `sign-in-as`, a browser. **The app's AI in pi's workspace must be the one its data level allows** (`default-chat-onprem`): the trial's kit offered another, and pi's summaries then failed on Manifest.
- [ ] **Step 2: Handle what tripped the trial**: fonts and images are committed with `encoding: 'base64'`; Manifest's refusal of a build or a start goes back into the same pi session, at most three times, as our own round does.
- [ ] **Step 3: Write the rule here before the first app, and do not edit it after.** Three pairs cannot measure a rate, so Rich's own judgement leads. **Recommend the sandbox if** he prefers pi's app in at least two of three, pi has no safety failure that ours lacks, and pi's three apps do what was asked at least as often as ours. Otherwise recommend improving today's builder, and ask again when either changes.
- [ ] **Step 4: Make them**, in an agreed window, with a 20 USD stop. Record time, cost, tries and refusals for each.
- [ ] **Step 5: Check them**: the quiz and booking with the benchmark's `recheck`, its calibration at its bar; Live Poll with the trial's 18 points. An app with files `recheck` cannot carry is reported, not dropped.
- [ ] **Step 6: Rich compares the three pairs** without knowing which is which. A script names each pair *A* and *B* at random and keeps the key closed until he is done.
- [ ] **Step 7: Report** the counts, the pairs, cost and time, and what the rule says. **He decides.** Commit the results.

**If pi wins, the sandbox plan starts with what is unproved:** isolation of a container running agent-written code, egress to the mirror alone, the model key kept outside, a development sign-in, and the platform making the commit after its own checks. `manifest/docs/superpowers/spikes/S5-findings.md` has the measurements.

---

## What executing this plan found

### Where it stands *(2026-12-22, ~21:30, by `manifest-betterapps`)*

Built in worktrees, reviewed task by task and then branch by branch. **Nothing is merged, pushed or published.**

| Branch | Holds | Waits for |
|---|---|---|
| `manifest-app` `better-apps` | Tasks 1, 2, 3; our half of 7; of 8, sign-in and live updates; the hand-over's words | `mani-calib`'s measuring run; the mock acceptance scripts (they use 7105 and 7102); Rich's word |
| `manifest` `better-apps` | Tasks 4, 5, 6, 9; the platform's half of 7; of 8, the builder's guide and the proof app; three fixes to things that could stop the control plane | both packages published and in the mirror |
| `manifest` `better-apps-rc` | the same, naming `0.1.0-rc.1` | Rich publishing the candidates. **Never merged** |

**Task 8 is not finished:** `ubc-web-components` is being built by its own plan. When it is ready: pin it, serve it at `/ui`, put its guide at `agents/pieces/components/SKILL.md`, and add its one line to `platform/optional.ts`.

### Landing, in this order

1. `manifest-app` goes live first. The old server would put an optional piece's lockfile into a prompt.
2. Rich publishes the candidates; prove them; he publishes `0.1.0`, and its hash is compared with the lockfile's (`manifest`'s `packages/kits/README.md`, *Releasing*).
3. `npm ci` through the platform's mirror, from the worktree, for the skeleton and for `optional/live`. `make seed` only warns when an install fails.
4. Merge `manifest`; `make seed`; restart the control plane. Never restart between the merge and a passing step 3.

**To undo: the platform first, then `manifest-app`.** Once people have agreed plans on the new version, fix forward: the old server cannot read a `docs/plan.md` that has *In detail*, and rewrites it without.

### Still to prove, in this order

1. The mock acceptance scripts. 2. Task 2's Step 1, at 120,000, 240,000 and 280,000 characters. 3. Task 3's Step 5, with a line struck out that must stay out; Rich reads that plan. 4. A small change to an app made before this, and to one with sign-in: *Who gets in* must not move. 5. The Docker tier, whose new and changed files have never run. 6. With the candidates: a real sign-in and sign-out; live updates through the edge for 10 minutes, across a redeploy, and with the app switched off while pages are open. 7. Task 9's Step 7, **with votes arriving all the while**. 8. Task 7's Step 6, then Task 8's Step 6. A phone follows within 1 second after 2 seconds of quiet, so rest between moves. 9. The benchmark's three apps after each part.

*Proved 2026-12-23, by `mani-betterapps2`:* 1, 2, and 3 but for Rich's reading. Our server's 5,607 tests; the platform's 4,476 without Docker, in one clean run; six Docker files (30 tests), both new ones among them. **The rest of the Docker tier waits for Rich:** eight of the thirteen files changed here have not run. They need the platform's own registry key in the worktree, a restart of the edge, or (`node-ts-mongo`) a published package, and the whole tier needs 7100 stopped.

### What changed from the plan, and why

- **`detail` holds only what a change makes true** on an app that has none yet. Asked for everything, the planner invented rules for an app it had not seen.
- **Pages refresh at once after a quiet spell, then at most every 2 seconds or so.** Without that, about 20 phones behind one address used up a class's limit; now it is about 220.
- **The page is sent an event every 25 seconds, not a comment.** A browser never shows a page the comments, so it could not tell a dead stream from a quiet one.
- **An installed piece's guide is shown only to an app that has it.** An app made before keeps its prompts, byte for byte.
- **Cross-site forms are refused for the whole app**, not only at the staff guards: §20 promises it to every app.
- **A change never drops an owner, nor a helper already there, and nobody becomes staff whom the instructor did not name.**
- **When a change leaves *Who gets in* as it was, neither those words nor whether students sign in may move.**

### Known limits

- An app made before the installed sign-in cannot be given live updates (Review Focus 5 promised it). It is planned and built as today.
- The edge sets aside memory for each address's whole limit, and has no bound of its own (Task 9). Decide one before the first public launch.
- Switching an app off waits 5 seconds for each copy, so a longer answer is cut short.
- The hand-over reads the asker's own agreed plan, so a co-instructor's change to who signs in may not show there.
- A first plan's `detail` is not checked for infrastructure words.

### For Rich to decide

1. How an owner is taken off an app. No change can do it today.
2. The proof app keeps names in its sessions, so by our own rule its data is *high*, not *medium*; and its page says it keeps nothing that identifies a person.
3. The words for an app where the instructor signs in and students do not.
4. Asked of others: whether phones on campus Wi-Fi share one address (the network team); whether a person can change the email CWL releases (UBC IAM), since helpers are invited by email.

### For whoever merges `trying-its-own-app`

It meets this branch in `agents/lead.ts` and `build/round.test.ts`. `leadWith` needs `told`, and must size the view by `toldOf()`; keep `headOf` and `theirsOf`; its fakes need `staffFile`, `packages` and `description`, and `knowledgePack` answers an object. Make `off-as-it-was.txt` again from `main`, with its switch off.
