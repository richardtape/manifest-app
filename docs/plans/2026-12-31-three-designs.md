# Three Designs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**APPROVED BY RICH, 2026-12-31,** with its *New words* and *My calls*.

**DONE, Tasks 1 to 12, 2027-01-01:** each reviewed, and the whole branch too. Merged into `main` (`716137c`), pushed, and live on 7105 since 03:35 that day. **Task 13:** its three apps are built, each near its mock-up. **Open: Rich looks at them** (its Step 3). See *What executing this plan found*, at the end.

**Goal:** Before the build, a faculty member sees three live mock-ups of their app, chooses or changes one, and pi builds the app to it.

**Architecture:** Drawing is a piece of work of its own on our server (`draw/`), beside the plan: its own room, session and cap, three pi conversations at once. What comes out is cleaned by us, kept in our store, and shown in a sealed frame. Yes to the plan now leads to the mock-ups; choosing one commits the plan and starts today's round, whose pi is given the chosen pages in `/job/design`.

**Tech Stack:** TypeScript, Fastify, zod, React, Vitest, `node:sqlite`; `parse5` 8.1.1 (new, exact); the platform's rooms (contract 1.11.0) and pi's image, both unchanged.

**Spec:** [`2026-12-31-three-designs-design.md`](./2026-12-31-three-designs-design.md), approved by Rich 2026-12-31. The trial's prompts, runner, pages and times: `.superpowers/sdd/three-designs-trial/` (git-ignored, on Rich's Mac: read `kit/` and `run.mts` before Task 2 and 4).

## Global Constraints

- **Whose apps have mock-ups:** a first app, whose person's builder is `inRooms` (`builderOfPerson`), or any first app in mock mode. Everybody else, and a conversation begun before this, sees and is sent exactly what they are today.
- **pi's image does not change:** `node packages/server/src/builders/pi/kit-hash.mjs` prints the same before and after. What the room needs of ours goes in `/job`.
- **Pages:** *Before you sign in* (only when people sign in), the front page, one for each kind of person. 3 to 7; 2 to 6 when nobody signs in. The same in all three designs.
- **Limits:** three designs; two redraws; one beginning again; 8 USD for all the drawing of one app; three goes on for one cut off; 1 MiB a page; 8 MiB of files a design.
- **Sizes:** laptop 1440 by 900, phone 390 by 844.
- **What comes out of a room is a stranger's:** checked by us, and never logged. No key, token or room's id is stored or logged.
- **Every word on screen is the spec's, or stands in *New words* below.** *We*, everywhere. Never "pi", a model, a room or a file.
- No source file over 400 lines in `draw/`, `build/` or `builders/`, no test over 800, no import cycle.
- Work on branch `three-designs`, in a worktree. Stage by name. Never `git add -A`. Nothing is pushed.
- Never edit `~/Developer/manifest-app-rooms`: it runs 7105. Task 1 is the platform's, on a branch there, in its own worktree.
- The gates: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`. Before Vitest, the platform's flag: `[ "$(cat ~/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ]`.

## New words, for Rich

The spec's words are approved. These are new, and each is where it is first needed:

| Where | Words |
|---|---|
| The plan's box, as we draw | *Drawing three mock-ups* · *The first mock-up is ready* · *Two mock-ups are ready* · *All three mock-ups are ready* |
| On the mock-ups, before all have come | *Like this one? You can choose it now.* |
| A place still empty | *Drawing this one* |
| After [Change it], while we read it | *Reading what you said* |
| A redraw under way | *Drawing it with your change* |
| After [Change it], when there was nothing in it to do | *Nothing changed.* |
| Names of pages | *Before you sign in* · *The front page* · else *What … see*, with the list's own word for them |
| On the building page | *The mock-up you chose* |
| Under *Drawing this one* | *Three of six pages drawn so far* |
| While we draw | *This usually takes about ten minutes.* |
| When fewer than three will come, or there are more | *Your mock-up is ready* · *Your mock-ups are ready* |
| The plan's box, when drawing failed | *No mock-ups yet* |
| In *Look closer* | *Back to the mock-ups* · *Scroll this page with the arrow keys* |
| After [Change it], when another window changed the plan as they press it | *Your plan changed in another window, so we haven't changed anything. Read it, then ask again.* |
| After [Change it], when the sorting or the correction failed | *We couldn't make that change just now. Nothing is lost.* |
| A redraw that came to nothing | *We couldn't draw that one. It doesn't count as one of your changes.* |
| A correction that altered only the plan's detail or what we assumed | *We've changed the details of your plan.* |
| A change asked in a second window, while the first one's is under way | *We're already working on a change from another window. Send this one when it's done.* (approved 2026-12-31) |
| Another window changed the plan as they press [Choose this one] | *Your plan changed in another window, so we haven't started building. Read it, then choose again.* (approved 2027-01-01) |
| On the building page, for a colleague | *The mock-up they chose* (approved 2027-01-01) |
| A mock-up's page that could not be fetched | *This page didn't load.* with [Try again] (approved 2027-01-01) |
| The drawing's own button, when some mock-ups are missing and others are there | [Draw the missing ones] (approved 2027-01-01) |
| A change that waits for our models, while they may choose | *You can choose now. We'd build what's already agreed, and you can ask for this again once it's built.* (approved 2027-01-01) |

The last nine rows: approved by Rich, 2026-12-31, the first five of them on the running screens.

## Review Focus

1. **They press Yes to the plan, choose a mock-up, and another window corrected the plan meanwhile:** refused as today (`PLAN_CHANGED`), nothing committed. (Task 10)
2. **pi ends without an error and a page is missing, or one page is broken HTML or 5 MB:** that design goes on or is not shown; the others are. (Tasks 4, 5)
3. **Their change says nothing we can draw** (*"looks great!"*, *"asdf"*): nothing is drawn, no redraw is used, and we say so by *"Nothing changed."* (Task 9)
4. **Two windows press [Change it], or [Choose this one], at once:** one is taken, the other is `409`, never two redraws or two builds. (Tasks 9, 10)
5. **They choose while two are still being drawn:** the drawing's room is gone before the build asks for its own, so the build never waits for ourselves. (Task 10)

## Files

| File, under `packages/server/src/` | What it is for |
|---|---|
| `draw/ideas.ts` | The pages and the three designs, as pi answers them, and what we refuse of it |
| `draw/clean.ts` | A stranger's page made safe, or refused |
| `draw/kit/` (`SYSTEM.md`, `ideas.md`, `draw.md`, `redraw.md`, `freeze.mjs`, `read-out.mjs`) and `draw/kit.ts` | What the room is given, and reading it from disk |
| `draw/brief.ts` | The drawing's brief, from the conversation |
| `draw/drawer.ts`, `draw/ready-made.ts` | Drawing in a room; and mock mode's, with pages of ours |
| `draw/drawings.ts` | The piece of work: starts, goes on, changes, stops, counts money |
| `store/drawings.ts` | What is kept of it |
| `agents/wish.ts` | What a change of theirs is about |
| `api/mockups.ts` | The routes |
| `builders/pi/design.ts` | The chosen design, as the build's pi is given it |

`packages/web/src/screens/mockups/`: `mockups.tsx` (the three), `closer.tsx` (one), `frame.tsx` (the sealed frame), `change.tsx` (the box), `model.ts`.

---

### Task 1: New apps have `ubc-web-components` 0.5.6 *(platform; Rich's restart)*

**Files (manifest, branch `components-056`):** `packages/kits/guides.json`, `blueprints/node-ts-mongo/{blueprint.yaml,skeleton/package.json,skeleton/package-lock.json}`, `blueprints/node-ts-mongo/agents/optional/live/{package.json,package-lock.json}`, `blueprints/node-ts-mongo/agents/pieces/components/{SKILL,GUIDE,EXTRAS}.md`, `blueprints/node-ts-mongo/agents/AGENTS.md` (one sentence)

- [x] **Step 1:** Follow `packages/kits/README.md`, *Changing one*, for the components, from npm's 0.5.6 and never from the working folder of `ubc-web-components`. *(Corrected while building: `AGENTS.md` said that `EXTRAS.md` holds from version 0.3.0 on. The new one has elements that 0.3.1 has not, so the sentence now says 0.5.6.)*
- [x] **Step 2:** `components.test.ts`, `kits-lock.test.ts` and `optional.test.ts` pass, by their own files alone. *Ask Rich before any wider run there.*
- [x] **Step 3:** Commit. **STOP: Rich merges it and names the time of 7100's restart.** The other tasks do not wait for it; Task 12 does.

### Task 2: A stranger's page, made safe

**Files:** Create `draw/clean.ts`, `draw/clean.test.ts`, `draw/clean.live.test.ts`; modify `packages/server/package.json` (`parse5` 8.1.1)

**Produces:**
```ts
export const PAGE_MOST = 1024 * 1024
export const PAGE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"
/** The page as we send it, or why not. Never a word of the page in `refused`. */
export function cleanPage(bytes: Uint8Array): { html: string } | { refused: string }
```
What it keeps is a list, and all else goes: HTML and SVG elements that show something, `style`, `template` with `shadowrootmode`; attributes by a list, with `href` only as `#…`, `src` only as `data:image/…`. Gone whole: `script`, `iframe`, `frame`, `object`, `embed`, `base`, `link`, `meta` but `charset` and `viewport`, `form`'s `action`, every `on…`, `srcdoc`, `ping`, `target`. In CSS, a `url(` that is neither `data:` nor `#`, and `@import`, are taken out. The first child of `head` is our policy. **Nothing can be pressed or reached, and every word can still be read:** `tabindex="-1"` on whatever takes focus, and a last style of ours, `html *{pointer-events:none!important}`, there and as `*{…}` in each shadow template. Never `inert`, which would hide the words from a screen reader (the test build used it).

- [x] **Step 1: Failing tests,** each bad thing beside a twin that is kept:
```ts
expect(clean('<p onclick="x()">a</p>')).not.toContain('onclick')
expect(clean('<svg><a xlink:href="https://x.ca">b</a></svg>')).not.toContain('x.ca')
expect(clean('<a href="#top">c</a>')).toContain('href="#top"')
expect(clean('<style>a{background:url(https://x.ca/i.png)}b{color:red}</style>')).toMatch(/color:red/)
expect(clean('<style>a{background:url(https://x.ca/i.png)}</style>')).not.toContain('x.ca')
expect(clean('<style>@import "https://x.ca/a.css";</style>')).not.toContain('x.ca')
expect(clean('<ubc-chart><template shadowrootmode="open"><b>12</b><script>1</script></template></ubc-chart>')).toMatch(/shadowrootmode="open"><b>12<\/b><\/template>/)
expect(clean('<meta http-equiv="refresh" content="0;url=https://x.ca">')).not.toContain('refresh')
expect(clean('<p>hi</p>')).toMatch(/<head><meta http-equiv="Content-Security-Policy"/)
expect(clean('<button>d</button><input><details><summary>e</summary></details>').match(/tabindex="-1"/g)).toHaveLength(3)
expect(clean('<p>hi</p>')).toMatch(/html \*\{pointer-events:none!important\}/)
expect(clean('<p>hi</p>')).not.toMatch(/\sinert/)
expect(cleanPage(new Uint8Array(PAGE_MOST + 1))).toEqual({ refused: 'too large' })
expect(cleanPage(Buffer.from([0xff, 0xfe, 0x00]))).toEqual({ refused: 'not text' })
expect(clean(clean(page))).toBe(clean(page))
```
- [x] **Step 2:** FAIL. Implement with `parse5`'s `parse` and `serialize`, walking `template.content` too. PASS.
- [x] **Step 3: In a real browser** (`clean.live.test.ts`, skipped unless `MANIFEST_APP_TEST_CHROME` names a Chrome; drive it as `scripts/walk/chrome.ts` does). A page that tries a script, an outside picture, a form, a link and a refresh is put in `<iframe sandbox="">` **twice: uncleaned with the sandbox off, where a small server of the test hears all five; and cleaned, where it hears none**. In the cleaned one nothing takes focus by Tab or by a click, the page still scrolls by wheel and by keyboard, and its words are in the accessibility tree.
- [x] **Step 4:** Run it with Chrome, write the result in the commit. **Commit:** `feat(draw): a stranger's page, made safe to show`

### Task 3: What the room is given, and what pi answers

**Files:** Create `draw/kit/*`, `draw/kit.ts`, `draw/ideas.ts`, `draw/brief.ts`, and tests beside them

**Produces:**
```ts
export type PageKey = 'welcome' | 'front' | string          // its file's name, /^[a-z][a-z0-9-]{0,30}$/
export interface PageIs { key: PageKey; title: string; who: string }
export interface DesignIs { id: 'one' | 'two' | 'three'; name: string; say: string; organised: string; look: string }
export interface Ideas { signsIn: boolean; pages: PageIs[]; designs: DesignIs[]; pick: { id: DesignIs['id']; why: string } }
export function ideasIn(text: string): Ideas | { refused: string }
export interface DrawBrief { description: string; asked: Asked[]; looks: string | null; list: Story[]; plan: PlanView | null }
export function drawBrief(brief: DrawBrief): string
/** /job's files: the brief, the prompts' programs, and the instructions pi is started with. */
export function drawKit(): { system: string; ideas: string; draw(id: string): string; redraw(from: string, id: string): string; files: Files }
```
- **The prompts are the trial's** (`kit/` there), with these changes, all in the spec: the pages by the new rule; `welcome.html` by the bold prompt of `kit/before.md`, for all three designs (*the one page where a design may show off; five ways first, never the first that came; one big thing drawn with care; it may move in CSS*); content a refusal and an empty page would need is *not* drawn, and `ideas.md` says so.
- *(Added while building.)* Nothing in a mock-up can be pressed, so no box inside it scrolls: `SYSTEM.md` says that the page itself must scroll and all of it be seen, and `freeze.mjs` names each box that hides part of itself, for pi to mend. Never a refusal of ours.
- `freeze.mjs` is the trial's second one, which freezes once for each size. `read-out.mjs <folder>` prints one JSON line a file, `{ path, base64 }`: of a design's folder only `.html`, `.css`, `.svg`, `.png`, `.jpg`, `.webp`, `.woff2`, none a link, 8 MiB in all.
- **`signsIn` is pi's own answer,** from the list: drawing begins before there is a plan to say it. `ideas.md`: *does anybody sign in to it, the instructor included?*
- `ideasIn` refuses: a number of pages outside the constraint; no `front`; no `welcome` when its own `signsIn` is true, or one when not; two of a key; not exactly the three ids; a `say` or `why` over 140 characters; anything `saidRefused` (`build/checks/words.ts`) refuses in a name, `say`, `why` or title.
- [x] **Step 1: Failing tests:** each refusal above; the trial's own three `ideas.json` with a `welcome` added are taken; their words with a heading or U+2028 stay inside the quotation (`builders/pi/briefing.ts`'s `quoted`: move it to `builders/quoting.ts` and use it in both); no looks says *"They added nothing here on how it looks. Anything they wrote above about it stands."* *(corrected while building: the description may speak of it)*; **the prompts name no colour, typeface or layout as wanted, and name the habits only as habits** (a list of forbidden words, as `kit.test.ts` holds SYSTEM.md).
- [x] **Step 2:** `freeze.mjs` in pi's image, behind `MANIFEST_APP_TEST_DOCKER` as `docker.test.ts` is: a page with `ubc-choice`, `ubc-chart` and `ubc-app` from the installed package freezes at both sizes, and the picture of the frozen page is the picture of the live one, byte for byte.
- [x] **Step 3:** FAIL, implement, PASS. **Commit:** `feat(draw): what a drawing is told, and what it may answer`

### Task 4: Drawing in a room

**Files:** Create `draw/drawer.ts`, `draw/drawer.test.ts`; modify `build/desk-rooms.ts`, `builders/pi/room-place.ts` (export only)

**Consumes:** Tasks 2, 3; `roomPlace()`, `Place`, `RoomWait`, `deskRooms`'s `bound`.
**Produces:**
```ts
/** build/desk-rooms.ts: a room for work that is no round's. `work` names it on the platform. */
export function roomsFor(platform: PlatformRooms, whose: { token(): string; projectId: string; work: string; session(): { id: string; key: string } | null }): Rooms

/** *(Corrected while building)*: each design keeps what it is and its own pages, for a redraw may have others. */
export interface Drawn { id: string; design: Omit<DesignIs, 'id'>; is: PageIs[]; pages: { key: PageKey; size: 'laptop' | 'phone'; html: string }[]; files: { path: string; base64: string }[] }
export interface DrawOrders {
  work: string; model: string; key: string; baseUrl: string; rooms: Rooms
  brief: string
  /** The version of `ubc-web-components` in the app's own package.json. *(Added while building.)* */
  components: string
  /** From before a restart: what need not be done again. */
  ideas: Ideas | null; sessions: Record<string, string>; done: string[]
  from?: { designs: Drawn[]; from: string; id: string; words: string }   // a redraw: every design is put in its room, for their words may speak of another
}
export interface DrawEvents {
  ideas(ideas: Ideas): void; session(id: string, session: string): void
  drawn(design: Drawn): void; lost(id: string, why: string): void
  heard(answer: ModelHeard): void; stopped(): boolean
}
export interface Drawer { draw(orders: DrawOrders, on: DrawEvents): Promise<'done' | 'stopped'> }
export function roomDrawer(place: PlaceFor): Drawer
```
- pi is started as `['sh', '-c', 'exec "$@" </dev/null', 'pi', 'pi', '-p', '--mode', 'json', '--no-approve', '-nc', '-ns', '-ne', '--model', 'manifest/<model>', '--session-dir', SESSIONS, '--system-prompt', system, …]`. **Not `pi` first in the command,** so `roomProgram` does not end the others; and with its input closed, or it waits for ever (both met in the trial). A campus model (`isOnCampus`) has `--thinking low`: Qwen spent a whole answer on thinking.
- The three are each `--fork`ed from the conversation that had the ideas. Going on is `--session <its id>`, read from the first line, `type: 'session'`.
- `/workspace/ui` is `ubc-web-components`, installed in the room from its mirror before pi begins, at the version of the app's own `package.json`: never a copy of ours.
- **A design is drawn when every page is there at both sizes and `cleanPage` takes each.** Otherwise it goes on, told what is missing, three times at most; then `lost`.
- A refusal of the model's and `RoomWait` are thrown on, for Task 5.
- [x] **Step 1: Failing tests,** over a pretend `Rooms` (`builders/pi/pretend-rooms.testing.ts`) whose pi is a script: three at once, all three running at the same moment; one that ends with `stopReason: 'length'` and no page goes on in its own conversation and is drawn; one that never makes a page is `lost` after three, and the other two are `drawn`; a page of 5 MB is as one missing; ideas refused twice end it as `lost` for all three; `stopped()` ends all of them within 5 s; a restart with `ideas`, one `done` and one `sessions` asks for no ideas, draws two, and goes on in the one it knows; a redraw draws one, given the files it starts from.
- [x] **Step 2:** FAIL, implement, PASS. **Commit:** `feat(draw): three at once, in one room`

### Task 5: The piece of work, and what is kept of it

**Files:** Create `store/drawings.ts`, `draw/drawings.ts`, `draw/ready-made.ts` and tests; modify `store/schema.sql`, `store/migrate.ts` (version 18), `store/db.ts`, `app.ts`, `main.ts`, `api/project.ts`, `api/plan.ts`, `api/work-end.ts`

**Produces:**
```ts
export type DrawStatus = 'waiting-for-plan' | 'drawing' | 'line' | 'away' | 'interrupted' | 'done' | 'failed' | 'stopped'
export interface Drawing { conversationId: string; work: string; status: DrawStatus; ideas: Ideas | null; sessions: Record<string, string>; agentSessions: Record<string, number | null>; redraws: number; begunAgain: boolean; planVersion: number | null; chosen: string | null; times: { asked: string; first: string | null; last: string | null }; planChanged: boolean }
export interface Mockup { id: string; name: string; say: string; pages: PageIs[]; from: string | null; words: string | null; planVersion: number | null; at: string }
export interface Drawings {
  /** Whether this conversation has mock-ups at all. */
  draws(conversation: Conversation): boolean
  start(conversation: Conversation, token: string): void
  resume(conversation: Conversation, token: string): void
  again(conversation: Conversation, token: string): void
  redraw(conversation: Conversation, token: string, wish: { from: string; words: string }): void
  /** Ends it and removes its room; resolves once the platform has said so. */
  stop(conversation: Conversation): Promise<void>
  interruptedOnBoot(): void
}
export const DRAWING_MOST_USD = 8
```
- Tables `drawings`, `mockups` and `mockup_pages` (`html` and `files` gzipped: the trial's pages are 180 KB each, most of it one stylesheet). `conversations.state` gains `choosing`: rebuilt, as for 15.
- **Started** in `POST …/project`, at the tie, beside the plan; and from `api/plan.ts`, as a plan is saved, for `waiting-for-plan` (a conversation with no list). **Never by a hub claim:** the plan's work and the drawing's go on at once.
- **Money:** each session is started with what is left of the 8; `sessions.list` read at each end. At none left: what is drawn stands, `done`, or `failed` with none. A spent month is `failed` with `MODEL_BUDGET_EXHAUSTED`.
- **Waits** ask again as a round does: `line` and `away` by `RoomWait` and `ModelError`, with `model/again.ts`'s times. Never a problem shown.
- **`ready-made.ts`:** mock mode's `Drawer`: the trial's three booking designs, cleaned, with a plain `welcome` each, from `draw/ready-made/`, gzipped and under 1.5 MB in all, one every 4 s. A redraw is the second design again, by another name.
- [x] **Step 1: Failing tests:** a store of version 17 opens, and keeps its conversations; pages come back byte for byte; no key or token in any table (extend `db.test.ts`'s dump); a drawing and a plan at the same time in one conversation; each start's cap is what is left; a restart marks `drawing` as `interrupted` and keeps what was drawn; `resume` with another token starts another session and draws only the rest; a design `lost` is in no list; an app deleted, a person taken off it, and `choosing` set aside each stop it and remove the room; somebody whose builder is ours: `draws` false, and not one call more to the platform than today.
- [x] **Step 2:** FAIL, implement, PASS. **Commit:** `feat(draw): the drawing, as a piece of work`

### Task 6: Their words about looks

**Files:** Modify `agents/understanding.ts`, `api/intake.ts`, `api/intake-state.ts`, `api/progress.ts`, `builders/builder.ts` (`Job.looks: string | null`), `builders/pi/briefing.ts`, `build/round/job.ts`; `screens/name-it/name-it.tsx`, `ours/api.ts`, `words.ts`; tests beside them

**Produces:** `Understood.looks: string | null`, copied from their words (checked as `audience.from` is, by `plain(theirs).includes`); `Said` gains `{ kind: 'looks'; words: string | null }`; `Intake.looks: string | null` and `Intake.asksLooks: boolean`; `POST /api/conversations/:id/looks` `{ words }`, in `naming`, `204`, at most `LIMITS.sentence`.
- `UNDERSTANDING_PROMPT`'s *"Never ask how it looks"* stays, with *"we ask that ourselves"* after it.
- The box is on *Name it*, above *Worth knowing now*, only when `asksLooks`. It is sent with **Make it**, before the project is made. One that fails to be sent stops nothing.
- [x] **Step 1: Failing tests:** a description that speaks of looks opens the box with those very words, and one that does not opens it empty; words the model made up are dropped, not shown; what they typed survives a reload; the drawing's brief and the build's brief both have the words, quoted; `asksLooks` false shows no box. **FAIL, implement, PASS. Commit:** `feat: anything in mind for how it looks`

### Task 7: The plan's page says how far we are, and Yes leads to the mock-ups

**Files:** Create `api/mockups.ts`, its test; modify `api/progress.ts`, `api/events.ts`, `api/line-state.ts`, `api/plan.ts`; `screens/plan/plan.tsx`, `screens/describe/describe.tsx`, `ours/conversation.ts`, `ours/api.ts`, `words.ts`; tests

**Produces:** the state frame gains
```ts
mockups: { status: DrawStatus; pages: PageIs[]; designs: (Mockup & { old: boolean })[]; expected: number; drawing: { id: string; ready: number; of: number }[]; redrawsLeft: number; pick: { id: string; why: string } | null } | null
```
and the routes, each with the page's own `Origin` and person's guard:

| Route | In state | Does |
|---|---|---|
| `POST …/mockups/show` `{ version, answers }` | `plan-ready` | keeps the answers, moves to `choosing`; `409 PLAN_CHANGED` |
| `POST …/mockups/skip` `{ version, answers }` | `plan-ready`, `choosing` | stops the drawing, then today's agree |
| `POST …/mockups/resume` | any, `interrupted` | `409 TOKEN_MISSING`, or goes on |
| `GET …/mockups/:design/:page/:size` | any | `{ html }`, `404` for one not kept |

- `write()` answers `choosing` in place of `plan-ready` once they have been to the mock-ups. `choosing` holds the app's line; it waits on the person once a design is ready or the drawing is over.
- *(Added while building; Rich, 2026-12-31: a wait is fine when we say so and show what happens.)* `mockups` also says how far each design still being drawn is, `pages: { ready, of }` or null, from what is there in the room: pages written, and in a redraw pages that differ from those it began from. Told as it changes, kept nowhere, no more than one look each 15 s. The words for it are Task 8's stop.
- **The page asks for `resume` by itself** on opening an `interrupted` drawing, and on `TOKEN_MISSING` mints one and asks again, once, as `plan.tsx`'s `RENEW` does.
- [x] **Step 1: Failing tests:** the box beside the plan says each of the four lines as designs come; its button is *Yes, show me the mock-ups* only when `mockups` is not null, else the page is today's, byte for byte; *Yes* commits nothing (no `createCommit` sent); a member who is not its person reads and presses nothing; a page not of this conversation is `404`; opening an interrupted one mints and goes on without a press. **FAIL, implement, PASS. Commit:** `feat: the plan says how far the mock-ups are`

### Task 8: The mock-ups, on screen. A STOP

**Files:** Create `screens/mockups/{mockups,closer,frame,model}.tsx` and tests; modify `describe.tsx`, `app.css`, `words.ts`

- **`frame.tsx`:** `<iframe sandbox="" srcDoc={html}>`, its title *"<design>: <page>"*. Drawn at its true size and scaled to fit, as the trial's `choose/index.html` does. Small views have `tabIndex={-1}`, and a real button over each.
- **`mockups.tsx`:** the title, the lead, the three with their places kept while they come, *Like this one? You can choose it now.*, [Build it without them] until the first has come. *(While building: it stays after that too, as the only way on, until Task 10 brings [Choose this one] and takes it away.)*
- **`closer.tsx`:** pages by name, *Laptop* and *Phone*, the others a press away; above the frame, always, *"Mock-up. Nothing here can be pressed yet. Is everything here that <who> need to see and do? Where does all this come from? Who adds it, and who changes it?"* On *Before you sign in*, only the first two sentences and *"…that somebody new needs…"*.
- [x] **Step 1: Failing tests:** each word exactly; one, two and three ready; the label stands outside the frame, on every page and size; no design's page is asked for before it is looked at (small views at the front page and two more); by keyboard alone to a design, a page, a size and back; at 390 px wide nothing scrolls sideways; `mode-banner` as today. **FAIL, implement, PASS.**
- [x] **Step 2:** Mock mode on another port than 7105, and the walk through it: describe, name, plan, mock-ups. **Commit:** `feat(web): the mock-ups`
- [x] **Step 3: STOP. Rich looks at it running,** and at the *New words*.

### Task 9: Something to change

**Files:** Create `agents/wish.ts`, `screens/mockups/change.tsx`, tests; modify `api/mockups.ts`, `api/plan.ts`, `api/intake-state.ts`, `draw/drawings.ts`

**Produces:**
```ts
export const Wish = z.object({
  /** Their own words about looks, and about what the app does; null when there are none. */
  looks: z.string().nullable(), does: z.string().nullable(),
  /** What no app of ours can do. */
  cannot: z.array(z.string()),
  /** Whether a mock-up would look different for it: who uses the app, or what a page must show. */
  redraw: z.boolean(),
})
export function sortWish(model: Model, input: { words: string; plan: PlanView; pages: PageIs[]; from: string | null }): Promise<Wish>
```
`POST …/mockups/change` `{ version, from, words }` in `choosing`; `409 NO_REDRAWS` when it needs one and none is left.
- **Order:** sort; `cannot` said; `does` becomes a correction and the plan is written (`{ kind: 'correction' }`, as today); then, if `redraw`, one drawing from `from` with their words. The older ones are `old` when the plan's version has moved.
- **A correction on the plan's own page while we draw** is sorted too: `redraw` true calls `drawings.again`, once an app. After that they are `old`.
- `onlyYouKnow` of a corrected plan is asked above the three, by the plan page's own fields.
- *Choose for me* opens `pick` in *Look closer* with its `why`. It chooses nothing.
- [x] **Step 1: Failing tests** (a scripted model): looks alone leaves the plan's version as it was, and draws one; does alone, with nothing to see, corrects the plan, draws none and uses no redraw; both do both, the plan first; *"looks great!"* does nothing, and says *Nothing changed.*; a third that needs a drawing is refused with the approved sentence, and one that only corrects the plan is taken; `does` that a page would show marks the older three; a change while two are still being drawn is drawn after them, in the same room; two presses at once: one `202`, one `409`; what they typed is still there after a failure. **FAIL, implement, PASS. Commit:** `feat: anything missing, or not quite right`

### Task 10: Choosing, and the build that keeps to it

**Files:** Create `builders/pi/design.ts`, test; modify `api/mockups.ts`, `api/plan.ts` (its agree, as a function both use), `builders/builder.ts`, `build/round/job.ts`, `builders/pi/{briefing,leg}.ts`; `screens/building/building.tsx`

**Produces:** `POST …/mockups/choose` `{ version, design, answers }`; `Job.design: { name: string; organised: string; look: string; pages: PageIs[]; files: { path: string; base64: string }[] } | null`, read from our store, for a first app alone; `designFiles(design): Files`, under `/job/design/`, put at each `up` beside the brief.
- [Build it without them] goes once the first mock-up has come, as the design has it: Tasks 7 and 8 left it there as the only way on.
- **Order in `choose`:** the version checked; `chosen` kept; `await drawings.stop` (at most 10 s, then the round waits in line as today); the plan committed; `rounds.start`. The pages of the others are dropped from the store, and the chosen kept.
- **`/job/design/README.md`** is the test build's (`handover/design/README.md`), with: *"The page before signing in is meant to show off: keep its drawing and its movement whole."* · *"Where a mock-up and the plan differ on what the app does, the plan is right."* · *"They are still pictures with made-up content: the app has none of it."* · **new:** *"What no mock-up shows is yours to design to match: a page while it is empty, a failure, and what somebody sees who opens a page that is not for them."* · *"Write `docs/look.md` from these pages."* · *"Put each page beside its mock-up at both sizes before you are done."* · *(added while building)* that each page scrolls as a whole was a limit of the mock-up, and not something they chose.
- The brief gains a part before the list, only with a design: *"## The design they chose"*, which names the folder and says to read it before deciding on any look.
- [x] **Step 1: Failing tests:** a job with no design gives today's brief byte for byte; with one, the files are there at a first `up` and at one after a room was lost; a plan corrected in another window: `409`, nothing committed, the drawing goes on; two presses at once start one round; the round's `open` is asked only after the drawing's `remove` was answered; an old mock-up may be chosen; `skip` starts a round with no design; ours as the builder is given none; the building page shows a small view of the front page of the chosen one, under *The mock-up you chose*. **FAIL, implement, PASS. Commit:** `feat: the build keeps to the mock-up they chose`

### Task 11: When it goes wrong

**Files:** Modify `screens/mockups/*`, `draw/drawings.ts`, `api/mockups.ts`; tests; create `scripts/walk/mockups.ts`

- [x] **Step 1: Failing tests,** a row of the spec's table each: all three failed offers [Try again] and [Build it without them]; one or two failed says nothing; `line` shows Rich's sentence and `away` his other; the month spent, with some and with none; a page that cannot be fetched says so in its place and offers it again; coming back after a restart, after a room was cleared, and after 7 days. **FAIL, implement, PASS.**
- *(Carried here while building:)* the approved sentence for a change asked in a second window; a design's count of goings-on begins again when its files have changed (`draw/course.ts`), so that stuck is told from slow by a sign; our records count the stuck commands that were ended; the drawing's [Try again] is back after a second failed save; a server stop in the middle of a sorting or a correction; two redraws lost together; *"It doesn't count…"* beside *"That's as many…"* when the money is spent; a colleague who watches an interrupted drawing reads *"it keeps going"*.
- [x] **Step 2:** `scripts/walk/mockups.ts` walks it in mock mode at 1440 and 390: each screen, a change, a choice, and *Build it without them*, with `axe` on ours and never inside the frame. **Commit:** `feat: mock-ups, when something goes wrong`

### Task 12: What we shall know, a review, and live

- [x] **Step 1:** One row an app in the trace, by our own words alone: times to the first and last design, cost, which place was chosen, redraws, whether a mock-up changed the plan. Never theirs. `docs/ORIENTATION.md` (the rules it adds, and mock mode's exception), `docs/deploying-manifest.md`'s pointer (two rooms are taken for longer), `docs/plans/roadmap.md`. **Commit.**
- [x] **Step 2:** A review of the whole branch on the most capable model, with the *Review Focus* and Task 2 named first. The four gates.
- [x] **Step 3: With real rooms and a pretend model** (`room.live.testing.ts`'s way): three at once, a Stop, a restart, a redraw, and a build after them.
- [x] **Step 4: Ask Rich:** to merge both branches; the restart of 7100, if Task 1's has not been; `manifest-app-rooms` brought to it; and 15 USD for Task 13.

### Task 13: Three apps, as an instructor would. A STOP

- [x] **Step 1:** Three descriptions of Rich's, through the product on 7100, as `instructor`: one that says nothing of looks, one that does, one with four kinds of people. **In at least one the boldest design is chosen,** and in one the plan is changed from the mock-ups. At most 15 USD, stopped at 14.
- [x] **Step 2:** Each built app beside its mock-up, at both sizes, page by page; used as staff and as a student; a page opened by somebody it is not for.
- [ ] **Step 3: Rich looks.** Is each the one that was chosen? Do any two look alike? Would he show it to faculty?

## My calls, to overrule

- **The three are drawn at once, always,** though an early choice then saves little money.
- **One saved design an app.** The two not chosen are dropped when the build starts.
- **No email says that the mock-ups are ready.** The page does, when they come back. An email would be new words, and is easy to add.
- **Only an app's first build has mock-ups.** *"Give it another look"*, later, stays an ordinary change.

## What executing this plan found

*2027-01-01. What was corrected while building is said in the tasks above, each at its place.*

**Before the merge.** The review of the whole branch found nothing critical and three important things; its re-reviews found two more. All were mended. Three at once, a Stop, a restart and a redraw were tried in real rooms with a pretend model (4 of 4), and the walk in mock mode passed at both sizes (201 of 201). What was left is in [`../minors.md`](../minors.md), m311 to m323.

**Going live.** The store went from version 17 to 18 with every row kept. The way back is in [`../ORIENTATION.md`](../ORIENTATION.md), *Version 18*.

### Task 13: the three apps

From three descriptions of Rich's, through the product on 7100, as `instructor`. Times are a person's, from the press to the answer.

| | The creek | Jazz | The trial day |
|---|---|---|---|
| The app | *Weekly creek readings* | *Jazz listening guide* | *Mock trial schedules and scores* |
| What it is for | Says nothing of looks; the plan is changed from the mock-ups | Says how it should look; the boldest is chosen | Four kinds of people, and the instructor |
| First words to the list | 1 min 55 s, with one refusal of ours | 30 s | 1 min 15 s |
| The plan | 20 s | 21 s | 21 s |
| The first mock-up | 7 min 45 s | 7 min 48 s | 7 min 29 s |
| All three | 8 min 16 s, of four pages each | 8 min 49 s, of four | 10 min 34 s, of seven |
| A change, drawn again | 6 min 19 s | none | none |
| The build | 13 min 52 s | 13 min 5 s | 21 min 8 s |
| Plan and mock-ups | 2.60 USD: 2.03, and 0.57 for the change | 1.96 USD | 2.25 USD |
| The build | 1.56 USD | 1.51 USD | 2.68 USD |
| In all | 4.16 USD | 3.47 USD | 4.93 USD |
| Chosen | *Creek Check In*, the one drawn again from *Along the Creek* | *Follow the Players*, the third | *Next on the Stand*, the second: most people that day stand in a corridor with a phone |
| Near its mock-up? | **Yes, very:** side by side the four pages can hardly be told apart, at both sizes | **Yes:** the design and the plan were both kept | **Yes,** on all seven pages at both sizes. The instructor's one long page became three tabs |

- **Spent: 13.00 USD of 15,** with an estimate for the describing, which the platform pays. By the month's own count it was 12.70, and by the three apps' sessions 12.56.
- The plan and mock-up times are from *Make it*, and the build's from *Choose this one*. Each step of each build passed at the first try. The mock-ups came in about the ten minutes that the page promises; a build takes much longer than its *"a few minutes"* (m330).
- Other tests ran on the same machine from about 03:56 to 04:21, during the creek's build and the beginning of jazz, so those times may be a little long.
- **Somebody without a UBC login does their part in the trial day's app** by a private link of their own.
- **Where the chosen mock-up of jazz lacked something that the plan had, pi built it all the same,** in the design's own manner.
- **What the three showed of our own screens, waits and words** is in `minors.md`, m324 to m337, m339 and m340. None of it stopped an app, and none is mended yet.
- **Open, Step 3:** Rich looks. What is wrong in the apps themselves is not written here on purpose: he uses them first (the tester's design, section 8, step 4).
