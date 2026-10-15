# F7 — Start Your Agent: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (**natively, Rich's choice at approval**, manifest
> `2b3dd6d`) to implement this plan task-by-task, one sitting per session. Steps use checkbox (`- [ ]`)
> syntax for tracking. **Read [`../ORIENTATION.md`](../ORIENTATION.md) first, then the design this plan argues from.**

**Status: APPROVED BY RICH, 2026-10-13, ~21:50 PDT, as revised (`28e9659`)** — manifest's `docs/superpowers/2026-09-30-decisions.md`,
*"Rich's decisions — 2026-10-13, 21:50 PDT (session manifest-byoa-coord, the BYOA planning run: both plans approved)"* (manifest
`2b3dd6d`): **to run natively** (*"Approve; native"*: superpowers:executing-plans, as F3–F6b ran; sitting 7's whole-branch review
the independent gate), **with its one departure** from the approved design (Codex's *"and this in the same terminal, before you start
Codex:"*, Codex not offered if its key can live only in a profile; a client that cannot keep the key out of `~/.zsh_history` recorded
for him at sitting 6). **Its place** (*"1-3 early, the rest with BP"*): **sittings 1–3 are the front end's next job after the second
run's W4/W5** (mock mode, contract 1.9.0 or later, nothing of BP's); **sittings 4–7 follow BP's plan as it executes** (4 after BP's
sitting 4; 5 after BP's 2–4; 6 after BP's 6–7 and its corrected Task 1 block; 7 in BP's 8b window, one click for both).

**REVISED 2026-10-13, from 21:37 PDT, to BR's fresh review** (manifest `1fa72d6`,
`docs/superpowers/plans/2026-10-13-review-of-byoa-plans.md`: *"approve with the fixes"*, five Minor of its own and its share of the
cross-plan findings; *What the review found, and where it went*, below) **and Rich's answer to its question X1** (manifest `327ca2f`,
~21:32 PDT: *"(a) F7 gains a task"*, **Task 5**, which widens the approved scope by that task alone). **WRITTEN 2026-10-13 from 21:03
PDT** (`34c6b8d`) by `manifest-app-byoa-plan` (job BF of the bring-your-own-agent planning run, coordinated by `manifest-byoa-coord`; its
brief [`2026-10-13-byoa-planning.md`](./2026-10-13-byoa-planning.md)), documents only, from the design **Rich approved whole at ~20:56
PDT**, [`2026-10-13-f7-start-your-agent-design.md`](./2026-10-13-f7-start-your-agent-design.md) (manifest `3fe5299`): **read it first**.
This plan says how to build it, and the decisions only an implementation needs. Nothing in it ran in the planning run.

**Goal:** A faculty member who runs their own coding agent starts it on their app from *Agents*: they say which agent and what it may
do, copy one setup and one prompt, and their agent builds through Manifest's own tools; everyone on the app then sees what that agent
did beside our own agents' work, and an owner can stop any agent on the app. *Throughout*'s **An agent of their own**, widened.

**Architecture:**
- **The page makes every platform call, in the person's session** (F6b D5, unchanged): `mintToken`, `listTokens`, `revokeToken`,
  `listPendingActions`, `getRelease`. **Our server calls none of them** (`launch-actions.test.ts` already holds `mintToken` and
  `revokeToken` to the page; nothing here moves them).
- **Their agent's work is our server's one new read** (design §7): a pure fold over the keeper's `history` (every event since store
  version 8 keeps `EventFrame.actor`, whose `token` names the acting token), leaving out the ids our server keeps as ours (D5), served at
  `GET /api/apps/:projectId/their-agents` to the app's kept members. **No table, no store version.**
- **The setup and the prompt are pure functions of the page's origin, the key and the app's name** (`screens/agents/setup.ts`), drawn
  once in the key's card and kept nowhere (F6b's Review Focus 4, unchanged).
- **The keeper hears BP's `token.revoked`**: the maker's email, a line in *What happened*, and a stopped round's reason.
- **Our building agent reads each toolkit's pack beside its blueprint's** (Rich's X1 (a), Task 5): `platformProjects.knowledgePack`
  reads `Blueprint.toolkits` and each `getToolkitKnowledgePack`, under one cap, so BP's slimming of the blueprint's `AGENTS.md` (its
  Task 6b) takes no rule from our lead, our planner or our privacy answers' agent.

**Tech Stack:** F6b's: TypeScript 5, Node 24, Fastify 5, React 19, Vite 8, Vitest 2.1.9, `zod` 3.25.76 through `zod/v4`, `node:sqlite`,
nodemailer 10.0.13. **No new dependency.**

**Spec:**
- **[`2026-10-13-f7-start-your-agent-design.md`](./2026-10-13-f7-start-your-agent-design.md)**: §0–§13, approved whole (`3fe5299`).
  **This plan argues from it**; where they disagree, the design wins until Rich says otherwise.
- **BP's plan**, manifest `docs/superpowers/plans/2026-10-13-byoa-on-the-laptop.md` (`1ae8c70` and after; not yet reviewed or approved):
  what the platform will offer, each quoted here as *"BP's plan names"*; its design (`e5a0c08`), approved. **The split and the order
  agreed with BP** at the review (X1, X3, X5, X7: below, *What the review found*).
- **BR's review**, manifest `1fa72d6`, and **Rich's X1 (a)**, manifest `327ca2f`.
- [`../walkthrough.md`](../walkthrough.md), *Throughout*'s *An agent of their own* (l. 1121): the faculty member's words, with the
  design's §12 departures carried into it by the tasks that build them.
- [`../api-findings.md`](../api-findings.md): FE-5 (a), FE-11, FE-49, FE-50, FE-51, FE-52, FE-53 (landed), **FE-61** (written with the
  design, `e2d4d4b`, approved as (b)).
- manifest's `openapi.json` (read 2026-10-13 at **1.8.0**, 65 paths; BR re-read it at **1.9.0**, `163f42c`, A1's landed);
  `design/system/10-language.md`, `20-states.md`; read-only.

---

## How this plan is executed: sittings, one per session

| Sitting | Tasks | Delivers | Builds against | Status |
|---|---|---|---|---|
| 1 | 1 | **Their agent's work, on our server**: `theirWorkOf`, `GET /api/apps/:projectId/their-agents`, `check-together.ts`'s check | **Mock mode**: the contract manifest's tree holds at Step 0 — **1.9.0** (A1's, landed at manifest `163f42c`) or later — on a `main` green against it (the second run's W4 adopts 1.9.0) | **done 2026-10-14** (`manifest-app-f7-s1`, the second coordinated run, mock mode): `adf65e5`, the review's I1 and I2 `1bf8195`, check 12's own fix `2fa01e9`; rebased onto W8's `bee8c9e`. 3635 tests in 120 files twice under FREE there; the seven and `check-clocks.sh` in mock mode (together 10 + 14), before the rebase |
| 2 | 2, 3 | **The page**: their agents' rows in *Conversations* and each one's page; *"… is working on it too"* | Mock mode, as sitting 1 | **done 2026-10-14** (`manifest-app-f7-s2`, the second coordinated run, mock mode, web only): `3bf03f1` (Task 2), `29d1922` (Task 3), the review's I1 and I2 `87fba50`. Written under the HOLD, each checkpoint red then green under FREE; 3710 tests in 124 files twice under FREE at `87fba50` (3685 in 122 at `3bf03f1`), typecheck, lint, `format:check`; the walk 75/75 at 1440 and 375; no seven scripts (web only: the plan's rule) |
| 3 | 4 | **Preset permissions, Manifest's layer**, and the powers line, on today's form | Mock mode, as sitting 1 | **done 2026-10-14** (`manifest-app-f7-s3`, the third coordinated run, mock mode, web only): `d584690` (Task 4), the review's I1 and I2 `64931d1`. 3731 tests in 125 files twice under FREE (3730 twice at `d584690`), typecheck, lint, `format:check`; the walk 49/49 at 1440 and 375; no seven scripts (web only: the plan's rule) |
| 4 | 5 | **Our building agent reads each toolkit's pack** (Rich's X1 (a)). **Alone**, so it lands as early as it can: **BP's Task 6b** (the blueprint's `AGENTS.md` slimmed) **is gated on it having landed on our `main`** | **Mock mode, after BP's sitting 4** (its Task 6a: `listToolkits`, `getToolkit`, `getToolkitKnowledgePack`, `Blueprint.toolkits`, and the mock's toolkit fixtures in the same commit); contract **~1.12.0** (BP's sitting 2 bumps it) | |
| 5 | 6, 7, 8 | **What BP's plan makes showable**: an owner revokes any agent (FE-11 (b)); `token.revoked` heard (the maker's email, *What happened*, a stopped round); the last day's counts (`Token.usage`) | **Mock mode, after BP's sitting 4**: its sittings 2–4 bring `Token.usage`, `Token.revokedBy` and `token.revoked` **with the mock's fixtures in each** (BR's BP-I4). The mock's scripted `token.revoked` frame (BP's Task 9, sitting 7) is read by sitting 7; here check 10 injects it in-process | |
| 6 | 9 | ***Start your agent***: which agent, the setup shown once, the prompt, the tool's own layer | **Mock mode, after BP's sittings 6 and 7** (`/mcp` through the edge; `x-manifest-alongside` since its sitting 5), with BP's Task 1 block *"For the front end — word for word"* as its Task 8 Step 4 corrected it | |
| 7 | 10 | **The acceptance**: `check-together.sh` in mock mode; the whole-branch review; the walk on 7100 with a real Claude Code; **Rich's click, with BP's**. **Alone, and last** | **Edge mode**, in **BP's sitting 8b** window (BP splits its sitting 8: 8a its own acceptance, 8b the shared clicks), at Rich's word. **Its prerequisites** (BF-M3, X7): **a fresh vulnerability database** (Rich's `make refresh-vulndb`, the network on, within seven days of the window), and **a launched fixture**, `launch-app`, launched by `make demo-production` green that day on driver 1 | |

**F7 is executed when sitting 7 is done.**

**Nothing that names `/mcp` lands before BP's sitting 6** (the edge serves `/mcp`): the setup and the prompt are untrue before it
(design §9). **Sitting 4 lands before BP's Task 6b**, by BP's gate: if it has not landed when BP's 8a opens, BP's acceptance runs with
`AGENTS.md` whole and 6b waits (agreed with BP). Sittings 1–3 are true of today's platform — agents act over `/v1`, and today's mint takes a preset — and may run as soon as
Rich places this plan, before any of BP's. **None of their code reads a field A1's 1.9.0, B's 1.10.0 or FE-32's 1.11.0 changes**, save A1's
instance events (Task 1: a deploy is one act across a set of instances, and a new one each time the place changes hands; `instance.exited`,
A1's sitting 5, is not an act).

**Every sitting starts** with `pgrep -fl vitest`, `ListAgents` (tell a live coordinator and the platform's live session our name and
ports: 7102 our mock, 7105 our server), and **Step 0** (*Adopting what lands*). **Every Vitest run is gated on the platform's flag in the
same command** (ORIENTATION, *First, always*). **Every sitting ends as F6b's did:**
1. the four gates, `pnpm test` twice; and, when it touched our server, the seven acceptance scripts in mock mode from a fresh dev database
   (`check-seeing.sh` first; `check-together.sh`, then `check-keeping.sh`, last), and `check-clocks.sh`;
2. a dated entry in *What executing this plan found*;
3. this table;
4. ORIENTATION's *Where things stand*, replaced, and the roadmap (or, while a coordinator holds them, the lines sent to it);
5. `pgrep -fl vitest` again.

**Every walk uses `scripts/walk/`** (headless Chrome, its README, `self-test.ts`) at 1440 and 375, answers `GET
/api/apps/:projectId/keeping` as kept (`page.rewrite`, ORIENTATION §7, m72), and **answers `…/their-agents` and `listTokens` from a
fixture** where the mock's own cannot show an agent of theirs (the mock's events are its one person's, `BY_ME`, with no token).

**Adopting what lands (Step 0).** At each sitting's start: re-read `openapi.json` (version, operations, codes, the `x-manifest-alongside`
extension once BP's sitting 6 lands); `pnpm typecheck`; `pnpm test`; record any landing in `api-findings.md` the same day; **restart
`pnpm mock`** when its fixtures moved. **Sitting 4's Step 0 adopts BP's toolkits** (its Task 6a: `Blueprint.toolkits`,
`getToolkitKnowledgePack`) and records the packs' sizes (Task 5). **Sitting 5's Step 0 adopts the rest of BP's contract so far** (its
sittings 2–4): `MintTokenRequest.rateLimit` (unsent, D7.8), `Token.usage`, `Token.revokedBy`, `token.revoked`, `429 TOKEN_QUOTA_EXHAUSTED`,
`RATE_LIMITED`'s `limit`. Every such name is BP's, and ours (marked **(BP)** below) are renamed to match, test-first, before the task.
**Sitting 6's Step 0 reads BP's Task 1 README block** (its *"For the front end — word for word"*, as its Task 8 Step 4 corrected it from the
real edge, X4's three answers in it) and **corrects Task 9's strings to it, each marked (S6)**.

---

## Decided by Rich: build them, do not re-open them

The design's answers (manifest `3fe5299`, 2026-10-13 ~20:56 PDT), in one line each:
- **Q1. Their tool's language, in mono, only once they ask** (§1 A): our sentences stay ours and never say *MCP*, *server*, *endpoint*,
  *header*, *bearer*, *token*, *config* or *environment variable*; what they copy is their tool's own form exactly as BP's Task 1 measures
  it, in mono with [Copy], never explained, shown once after [Make it] in the key's card; **the laptop's certificate never on the screen**.
- **Q2. Both preset layers** (§2b): Manifest's — ***Build and try it out* first and chosen** (`project:read`, `source:write`,
  `build:create`, `release:create`, `release:deploy`, `output:read`), *Only look at it* (`project:read`, `output:read`), *Choose for
  yourself* (the eleven, nothing ticked) — **replacing F6b's *"nothing ticked"***; and the agent tool's own rule letting Manifest's read
  tools run without asking, derived from the contract by BP's rule, **never the whole server**, offered only if BP's Task 1 finds the
  client takes one.
- **Q3. A row and a page in our words** (§5 (a)): a row per agent of theirs in *Conversations*, its own page in our words and **never its
  own commit messages**, and *"<Name>'s agent '<name>' is working on it too."* beside our line while its key was used in the last five
  minutes — **never holding our line; ours never waits for it**.
- **Q4. The rest, as written**: §0, §3, §4 (the prompt), §6 (an owner's [Revoke] on a colleague's agent, *"We'll tell <Name>."*, the
  maker emailed; the rate neither set nor shown; the last day's counts and a spent quota with its time), §7, §8–§13; **FE-61 as (b)**.
- **X1 (a)** (manifest `327ca2f`, ~21:32 PDT, at BR's review): **F7 gains one small task** — our building agent reads each
  `Blueprint.toolkits` pack beside the blueprint's (Task 5) — and **BP's Task 6 change to node-ts-mongo's `AGENTS.md` waits for it to
  land**; the design's §4 (BP's) *"points to a toolkit for the rest"* stands. *Rejected:* `AGENTS.md` left whole with copies held equal by a
  test; as written.
- **Carried, binding:** only faculty build (FE-39, F4a's D7); a step-up is the platform's page; the five states; C3; *we*, everywhere;
  every refusal says what is still true; ours are told from theirs by the ids we keep (F6b D5); an owner answers an agent's question, a
  helper reads *"An owner answers this."* (FE-50).

### Words proposed for Rich

The design's §11 table stands. **New here** (each in `words.ts`, or `keeping/words.ts` for the email):

| Where | Words |
|---|---|
| *Conversations* | *"We couldn't read what other agents have done just now."* (their read refused; ours still listed) |
| An agent's page | *"We haven't seen it do anything yet."* · *"What it has done"* (the link on *Agents* and the row) · *"Back to Agents"* · *"Let your students have the version from <day>."* (a deploy to production after an owner's yes, D7.3) · *"Tried to let your students have the version from <day>. It never answered."* · *"It was revoked on <day>."* / *"<Revoker> revoked it on <day>."* · *"It stopped working on <day>."* |
| Revoking | *"We can't tell right now whether you can revoke it."* (the reader's role unknown, as m114's for answering) |
| The email | subject *"<App>: <Revoker> revoked your agent"* · body *"<Revoker> revoked your agent '<name>' on <App>. It can't do anything on <App> now. You can let another in on Agents:"*, the link, and F6's last line |
| A stopped round's email | *"Your change to <App> stopped because <Revoker> revoked the agent working on it. You can read where we got to in the conversation:"* · *"Building <App> stopped because <Revoker> revoked the agent working on it. …"* |
| The setup | *"Made. Now start <agent> with it:"* (replacing *"Made. Give your agent this key:"* where an agent is chosen) · *"Copy this into your terminal, in the folder you'll start Claude Code from:"* (where its scope is per directory, D7.14) · *"and this in the same terminal, before you start Codex:"* (**replacing the design's §3 *"and this to your terminal's settings:"***, which would keep the key in a profile past its token: BR's X4) |

---

## What the contract says (read 2026-10-13, manifest at `3fe5299`, contract 1.8.0)

- **`EventActor`**: `{ name, asAdministrator, reason, token: { id, name } | null }` — `token` is *"the delegated token that acted, when the
  person's agent did — `name` is then the person who minted it"*. The platform reads it from the request's acting context
  (`observability/events.ts:349`), which **follows the request into a build's end and a deploy's health** (`observability/acting.ts:10`),
  so `build.succeeded`, `build.failed`, `instance.healthy` and `instance.failed` name the agent that started them.
- **Each event's detail** (the fields Task 1 reads; every one read as `unknown`): `repository.committed` `{ commitSha, tokenId, … }`;
  `build.started` `{ buildId, commitSha }`; `build.succeeded` / `build.failed` `{ buildId, … }`; `instance.healthy` / `instance.failed`
  `{ instanceId, releaseId, environment, … }`; `app_secret.set` / `.cleared` `{ environmentKind, name, tokenId, … }`;
  `pending_action.created` `{ pendingActionId, tokenId, action, object, expiresAt, … }`; `.confirmed` / `.rejected` `{ pendingActionId,
  tokenId, resolvedBy, … }`; `.expired` `{ pendingActionId, tokenId, cause, by }`; `repository.secret_refused` `{ findings }` (its token by
  the actor alone); `agent_session.started` `{ sessionId, tokenId, … }`.
- **`Token`**: `id`, `projectId`, `name`, `mintedBy`, `capabilities`, `rateLimit`, `expiresAt`, `expired`, `revokedAt`, `lastUsedAt`,
  `createdAt`. **`lastUsedAt` is stamped at most once a minute** (`tokens/actor.ts`, `TOUCH_INTERVAL_MS = 60_000`).
- **`CommitSummary.madeThrough`**: `{ kind, name, tokenName }`, no id (**FE-61**, (b): we read history instead).
- **`MintTokenRequest`**: `name` (1–64), `capabilities` (at least one), `expiresInDays` (1–365); since BP, an optional `rateLimit`.
- **`listProjects`** with a token answers its one project (`docs/api/agents.md:7`): the prompt names the app, never an id.

**What BP's plan names** (`1ae8c70` and after; not yet reviewed or approved; its tasks build them):
- **`Token.usage: TokenUsage[]`**, `TokenUsage = { counts: 'builds' | 'deploys' | 'commits' | 'resolutions', used, allowed, resetsAt }`
  (`resetsAt` null when `used` is 0) — its Task 3, sitting 2.
- **`token.revoked { tokenId, tokenName, mintedBy, revokedBy }`**, published by **every `revokeToken`**, the minter's own included (its
  Decision 8); a removal's revokes are said by `member.removed`, an archive's by `project.archived`, as today. **`Token.revokedBy: uuid |
  null`**, stamped by every revoke path — its Task 4, sitting 3. **`revokeToken`** is widened to the minter, an owner or an administrator.
- **`/mcp`** on the origin the API is on — through the edge from its Task 8, sitting 6.
- **The tool set, published** (X3, agreed with BP): the document's **`x-manifest-alongside`** carries the `/mcp` entry `{ method: 'POST',
  path: '/mcp', servedBy: 'manifest-mcp', why, notTools: [{ operationId, why }], composites: [{ name, readOnly: true, why }] }` from its
  Task 7, sitting 5. **A tool** is an operation whose effective `security` admits `delegatedToken`, that is not a WebSocket
  (`x-manifest-websocket`), and that is not in `notTools`; plus the composites. **A read tool** is such an operation whose method is `GET`,
  plus the composites. `notTools` is `streamProjectEvents` (a WebSocket), `startAgentSession` (it answers a model key) and
  `getOpenApiDocument` (1.2 MB); `composites` are `waitForBuild` and `waitForPerson`. Every `GET` and both composites `readOnlyHint`.
- **Toolkits** (its Task 6a, sitting 4): `listToolkits`, `getToolkit`, `getToolkitKnowledgePack` (`ToolkitKnowledgePack = { toolkit,
  files: KnowledgePackFile[] }`), any credential; **`Blueprint.toolkits: string[]`** (`node-ts-mongo@1` → `['cwl@1', 'models@1']`); the
  mock's toolkit fixtures in the same commit. **Its Task 6b** slims the blueprint's `AGENTS.md` (each CWL and model library rule keeps its
  heading and one sentence, pointing to the toolkit) **only once our Task 5 has landed** (Rich's X1 (a)).
- **Task 1's README block, *"For the front end — word for word"***: each client's exact command or table with `$MANIFEST_TOKEN` for the
  token, where it stores the header per scope, its CA setting, how a person lets read tools run without asking (the rule, the tools as the
  client spells them), its tool timeout, **and X4's three**: how each client's form keeps the key out of `~/.zsh_history` (or that it
  cannot); which scope and which directory the person runs it in (Claude Code's local scope is per directory, and an agent working only
  through Manifest's tools has no app folder); whether Codex's variable can be per session rather than in a profile. Corrected from the
  real edge at its Task 8 Step 4. **BP's belief, unmeasured**: `claude mcp add
  --transport http manifest https://app.manifest.internal/mcp --header "Authorization: Bearer $MANIFEST_TOKEN"` (default scope local);
  Codex's `[mcp_servers.manifest]` with `url` and `bearer_token_env_var = "MANIFEST_TOKEN"`; the laptop's `NODE_EXTRA_CA_CERTS`.
- **The mock**: `Token.usage` (one fixture with a spent `builds` and its `resetsAt`), `Token.revokedBy`, `rateLimit` echoed and
  `TOKEN_QUOTA_EXHAUSTED`'s switch arrive **with BP's sittings 2–4** (BR's BP-I4); **a scripted `token.revoked`** on the project's stream
  when it answers `DELETE /v1/tokens/{id}`, `revokedBy` the mock's session user and `mintedBy` another for the collaborator's fixture token,
  with **its Task 9, sitting 7** (X5, agreed with BP).

---

## Decisions this plan makes, and why

1. **D7.1 Their agents' work is read from our history, never from the platform's lists.** `listCommits` names an agent by its token's
   name (FE-61), and builds, releases and deploys name none: only events carry the token's id. *Rejected:* joining `listCommits` by
   `tokenName` (a name a person could copy, F6b D5). *Cost:* a gap while our watch was down is a gap, and the page says *"everything we've
   seen it do"*.
2. **D7.2 Ours are every id our server keeps, expired included** (`oursOn`, from `minted` but its `agent` rows, the watch, every watch
   ever handed over). **(S1, the review's I1:** someone taken off keeps their conversations' and privacy answers' ids as ours —
   `forgetMintedOf` forgets their own agents' alone, amending F6b's *"their `minted` rows forgotten"*; for Rich's review.**)** A
   conversation's token expires; its old commits are still ours. An id our store lost (a fresh database) reads as
   theirs, exactly as on *Agents* today (ORIENTATION §7, item 7: `together-7100.ts tidy` before a click).
3. **D7.3 A deploy is one act per version, place and run** (BR's BF-M2), across a set of instances (A1). **A run starts** when an
   `instance.healthy` or `instance.failed` names, for its place, a release other than the one that place last answered with in history
   (anyone's, ours and persons' included); **the instances of one run are one act**, at its first; within a run an `instance.failed`
   is an act only when no `instance.healthy` follows it. So the same release put back in a place after another (a rollback, a restore)
   is a new act. A1's replacement of an exited member carries no token, so it is no act of theirs. **(S1, the review's I2:** a run
   continues only for **whoever began it** — its token, else the person — or an instance naming nobody, A1's replacement: a set fails
   or answers whole, so the same release put on by someone else is their own deploy, a new run; *"a release other than the one that
   place last answered with"* is read as *the release of the place's current run*, healthy or failed.**)** **Production is a place too** (*"Let
   your students have the version from …"*): their agent reaches it only by a retry after an owner's yes, and the design's §5b table did not
   list it. *Rejected:* one act per instance (A1's sets make several); one per `(release, place)` for ever (BF-M2: a rollback is lost).
4. **D7.4 The token of an act** is `actor.token.id`, and else `detail.tokenId` where its type carries one (`repository.committed`,
   `app_secret.*`, `agent_session.started`, `pending_action.*`). An answer (`pending_action.confirmed`/`.rejected`/`.expired`) is no act of
   its own: it completes its question's act by `pendingActionId`, naming who answered by the answer's `actor.name`.
5. **D7.5 *At work* is decided on the page**, from `listTokens` read in the person's session (`lastUsedAt` within five minutes of now, the
   token active), **or a build of its that `getBuild` answers `running`** — read for each `building` act's `buildId` at each read (BR's
   BF-M1): history's *"no end"* alone is never enough, because a gap in our watch would keep it on for ever. A failed `getBuild` is not at
   work (never *working* on a guess). **Re-read every minute while the page is open** (m175's rule for a detail card). The *Conversations*
   chip's `working` follows the same rule. *Rejected:* our server deciding it (it cannot read `listTokens`); a bound on the build's age (the
   platform states no builder bound to read; `getBuild` is exact).
6. **D7.6 An agent's page lives under *Agents***, `/apps/:slug/agents/:tokenId` (route `app-agent`): one place for every agent with
   access; *Conversations*' row and *Agents*' row both link there. A token id that is neither in our answer nor in `listTokens` is the
   page's *not found* (`words.notFound`).
7. **D7.7 The read tools are a list kept in the page** (`screens/agents/tools.ts`, `READ_TOOLS`), **held by a test that derives it from
   `@manifest/contract/openapi.json`'s `x-manifest-alongside` `/mcp` entry** (X3): its `notTools` and `composites`, published by BP, and
   **no exception of our own** — so a new non-tool or a new `GET` moves BP's gate and our test together, and the rule never names a tool
   `/mcp` does not serve. *Rejected:* importing `openapi.json` into the bundle (its size, for one list); hard-coding *"less
   `streamProjectEvents`"* (BR's X3: `startAgentSession` and `getOpenApiDocument` are non-tools too).
8. **D7.8 No `rateLimit` at mint** (design §6b; BP's answer 3: absent is the maximum, 600). A test holds the mint's body to exactly
   `{ name, capabilities, expiresInDays }`.
9. **D7.9 *Choose for yourself* starts with nothing ticked** (F6b's rule, kept inside that choice); switching back to a preset forgets the
   ticks. **[Make it] waits for a choice of agent** once Task 9 lands (the name is filled from it); before Task 9 the form has no such
   choice.
10. **D7.10 The revoke's email is one per `token.revoked`, to its maker alone, never when `revokedBy === mintedBy`**, and only to a kept
    member (the address is theirs). Its key is the event's id, so a replay sends nothing again. The *What happened* line is every
    member's, as F6's lines are; the revoker is named by the event's `actor` (Q10's words for an administrator who is no member).
11. **D7.11 A round stopped by a revoke** is said so only when history holds a `token.revoked` naming a token kept for that conversation
    whose `revokedBy` is not the conversation's person. **`StoppedWhy` gains `{ kind: 'revoked'; by: string }`** beside the three strings.
12. **D7.12 The last day's counts say only what is not zero**, in the order *changes to its code* (`commits`), *builds*, *versions put on
    your draft or trying-out address* (`deploys`), *new pieces added* (`resolutions`); **a spent one** is `used >= allowed`, said with its
    `resetsAt` in the person's zone (`whenOf`); a spent one with `resetsAt` null (none expected) says no time.
13. **D7.13 Our agents read one text: the blueprint's pack, then each toolkit's** (Rich's X1 (a), Task 5). `platformProjects.knowledgePack`
    reads `getBlueprint` for `Blueprint.toolkits`, then `getKnowledgePack`, then `getToolkitKnowledgePack` for each toolkit in that order,
    each file under `## toolkit <ref>: <path>` after the blueprint's `## <path>`s. **One cap over the whole, `PACK_CHARS = 24,000`** (F3's,
    for a small model), cut at its end with today's line. **The sitting's Step 0 records the real sizes** (the blueprint's `AGENTS.md` is
    13,015 characters at manifest `3fe5299`, before 6b); **if the three together are over the cap, it stops and asks Rich** rather than cut a
    toolkit's rules (X1's defect again) or raise F3's cap on its own. A blueprint that names no toolkits (an older contract, or the mock
    before BP's sitting 4) reads as today. **A toolkit pack refused refuses the read**, as the blueprint's refusal does today: a plan is
    never written without the rules. Its signature is unchanged, so the planner (`agents/plan.ts`), the lead (`build/round.ts`) and the
    privacy answers' agent (`api/assessment.ts`) all read the toolkits with no change of their own. *Rejected:* a cap per pack (a toolkit's
    rules cut while the blueprint's are whole); the toolkits before the blueprint (its pack names the skeleton the toolkits assume).
14. **D7.14 The setup's sentences follow the block** (X4). **Claude Code**: *"Copy this into your terminal, once:"* where its scope is the
    person's (user); ***"Copy this into your terminal, in the folder you'll start Claude Code from:"*** where it is per directory (local).
    **Codex**: its variable **per session** — ***"and this in the same terminal, before you start Codex:"*** — never *"to your terminal's
    settings"*, which would keep the key in a profile past its token's end; **if the block finds Codex's variable can live only in a
    profile, Codex is not offered** (*Another agent* stays). **The shell's history**: the copy is the block's form that keeps the key out of
    `~/.zsh_history`; where the block says a client's form cannot, that residual is recorded for Rich at sitting 6's close, never worked
    around by a form of ours. These replace the design's §3 *"and this to your terminal's settings:"* (a departure, for Rich, below).
15. **D7.15 An agent-run client never touches Rich's own configuration** (X2). Every Claude Code a sitting's walk runs uses a throwaway
    `CLAUDE_CONFIG_DIR` under the session's scratchpad, removed at the step's end; a Codex, a throwaway `CODEX_HOME`. **Only Rich's own click
    uses his configuration, by his hand.**

---

## Findings written with this plan

None new. **FE-61** (the design's §10) is in `api-findings.md` (`e2d4d4b`), approved as (b). Three asks the design would have filed were
answered in BP's plan instead (the revoke event and its token's name, `Token.revokedBy`, `Token.usage`'s `resetsAt`).

## What waits on the platform

- **BP's sitting 4** (its Task 6a: the toolkits served, with the mock's): F7's sitting 4. **And BP's Task 6b waits on F7's sitting 4.**
- **BP's sittings 2–4** (`Token.usage`; FE-11 (b), `token.revoked` and `Token.revokedBy`; the mock's fixtures with each): F7's sitting 5.
- **BP's sittings 5–7** (`x-manifest-alongside` with `notTools` and `composites`; `/mcp` through the edge; the mock's `token.revoked` frame;
  its Task 1 block corrected): F7's sitting 6.
- **BP's sitting 8b** (the shared clicks, after its 8a): F7's sitting 7, in the same window, with its two prerequisites.
- **Nothing else.** Sittings 1–3 need no platform change.

## What the review found, and where it went

BR's fresh review (manifest `1fa72d6`), read whole: §2 (BF), *Cross-plan* and *Safety*. **Every finding of ours is fixed; none argued.** X6
is `manifest-coord3`'s (two other plans' version lines), not ours.

| Finding | What it said | Where it went |
|---|---|---|
| **BF-M1** (Minor) | A build whose end the watch missed reads *working* for ever | **Fixed**: D7.5 — `building` is at work only while `getBuild` answers `running`; Task 3's `at-work.test.ts` gains the case (a build with no end in history that `getBuild` answers `succeeded` → not at work; its read failing → not) and Task 2's chip follows it |
| **BF-M2** (Minor) | A deploy deduped per `(release, place)` for ever loses a rollback | **Fixed**: D7.3 — one act per version, place and **run**; Task 1 gains the case (r1, then r2 by a person, then r1 again → two acts) |
| **BF-M3** (Minor) | The click's production step needs a launched app, and its prerequisites are unnamed | **Fixed**: Task 10 and sitting 7 name them — a fresh vulnerability database (Rich's `make refresh-vulndb`, the network on, within seven days) and `launch-app`, launched by `make demo-production` green that day on driver 1. **The fixture differs from BR's *"make demo-launch's"***, agreed with BP: `launch-app` is one fixed slug its owner `instructor` keeps, where `demo-launch` makes a new `launchpath-*` slug each run, so both plans' clicks meet on one app |
| **BF-M4** (Minor) | The design's §6a lists three fields of `token.revoked` | **Fixed**: the design annotated under §6a (not rewritten): four fields, with `tokenName` |
| **BF-M5** (Minor) | Layer 2's rule lets every read run unasked, personal data included | **Fixed**: Review Focus 6, one line; no product change |
| **X1** (Important) | BP's Task 6 moves CWL and model know-how out of the one pack our building agent reads | **Fixed at Rich's (a)** (`327ca2f`): **Task 5**, sitting 4, alone (D7.13); agreed with BP: its Task 6 splits — 6a (sitting 4) serves the toolkits with the mock's; 6b (the slimming) is gated on our Task 5 having landed, at the open of BP's 8a or after |
| **X2** (Important) | Agent-run Claude Code writes a token into Rich's own configuration | **Fixed**: D7.15; Task 10 Step 3 uses a throwaway `CLAUDE_CONFIG_DIR` under the scratchpad, removed after; only Rich's click uses his |
| **X3** (Important) | The read-tool set must come from one list | **Fixed**: D7.7 and Task 9's test derive it from `x-manifest-alongside`'s `/mcp` entry (`notTools`, `composites`), agreed with BP, no exception hard-coded |
| **X4** (Minor) | Task 1's block lacks shell history, directory and Codex's per-session answers | **Fixed**: BP's block gains the three; D7.14 consumes them (the folder, a per-session variable, Codex not offered if only a profile works, the history residual for Rich) |
| **X5** (Minor) | Sitting 4 (now 5) waits on fixtures BP's Task 9 does not list | **Fixed**: the sittings table's waits; agreed with BP: fixtures with its sittings 2–4, a scripted `token.revoked` in its Task 9 |
| **X7** (Minor) | *"One click proves both plans"* needs one window, named | **Fixed**: sitting 7 in BP's 8b window, agreed with BP; the prerequisites named in both plans |

## Global Constraints

- Everything in F1's to F6b's *Global Constraints*, which stand: no token or key reaches a model; our server and the lead never deploy
  anywhere but the sandbox; no dependency is added; no infrastructure words (C3); every problem shown carries a support reference.
- **The key**: shown once, in the key's card, inside the setup; **never in the prompt, never stored, never sent to our server**, gone at
  [Done] or a reload (F6b Review Focus 4; the no-credential scan reads every table, unchanged).
- **Our server calls no platform operation for F7**; its one new route reads our own `history`.
- **`machineryIn(text())` empty** on every new screen, **and over the prompt including its mono** (its words are read by the person);
  the setup's copies, in mono, are their tool's language and excluded, as hostnames are.
- **Our sentences never say** *MCP*, *server*, *endpoint*, *header*, *bearer*, *token*, *config* or *environment variable* (Q1): a test
  over `words.agents` holds it.
- **Five states only; *we*, everywhere**; a duration only when real (*"working on it too"* has none).
- **Never a commit message, a build's reason or an event's `humanMessage` on a screen** (Q3; C3).
- **Nothing that names `/mcp` or BP's tools lands before BP's sitting 6** (sitting 6 alone draws them).
- **An agent-run client never touches Rich's own configuration** (D7.15): a throwaway `CLAUDE_CONFIG_DIR` or `CODEX_HOME` under the
  scratchpad, removed at the step's end.

## Review Focus

1. **The key in a copy it must not be in.** After [Make it]: [Copy the prompt] copies no `mft_`; the prompt's text on screen holds none;
   `sessionStorage`, `localStorage` and every request to our server hold none; after [Done], and after a reload, no `mft_` is in the page.
   **Pinned in Task 9.**
2. **Our own work read as theirs.** A conversation token whose minted row is kept, expired or not, and every watch ever handed over, never
   appear in `…/their-agents`; a privacy answers' token neither. Only an id our store never kept appears (D7.2). **Pinned in Task 1.**
3. **A stranger, or someone taken off the app, reading another's agent.** `…/their-agents` answers `404 NOT_FOUND` to anyone our kept
   members do not name, while kept members exist (F6b's sharing rule); its answer holds no raw `detail`, no `humanMessage`, no commit
   message, no secret's name. **Pinned in Task 1.**
4. **A deploy across a set of instances, a partial failure, and a rollback** (A1, BF-M2): three `instance.healthy` for one release and
   place are one act; an `instance.failed` then an `instance.healthy` for the same pair is *put on*, never *never answered*; the same
   release put back after another is a second act; an `instance.exited` (A1's sitting 5) is no act. **Pinned in Task 1.**
5. **An owner revoking a colleague's agent while its question waits.** The revoke ends the question (FE-52); the card goes at the re-read;
   `colleague` gets one email saying it was revoked (never *"your agent is asking something"* after it); the owner who revoked is emailed
   nothing; revoking one's own agent emails nobody. **Pinned in Tasks 6 and 7.**
6. **The read rule lets personal data run unasked** (BR's BF-M5). Layer 2's rule, when BP's block offers one, lets every read tool run
   without asking — `listMembers` (the app's people: names, emails, PUIDs) and `getInstanceOutput` among them — into the agent's provider.
   **That is the person's choice when they copy it**, and the flow BP's policy section's P1 and P2 put to UBC; no product change. **Pinned in
   Task 9** only as far as a test can: the rule names no write, and is offered beside its sentence alone.
7. **A plan written without a toolkit's rules** (X1). Once BP's 6b lands, a lead or planner that reads the blueprint's pack alone keeps a
   rule's name and loses how to obey it (*Never write an origin into `auth.callback`*). The pack read refuses rather than drop a toolkit, and
   the cap never cuts a toolkit while the blueprint is whole. **Pinned in Task 5.**

---

## File Structure

```
packages/server/src/
  keeping/their-work.ts        theirWorkOf: their agents' acts from history, pure                     Task 1
  api/their-agents.ts          GET /api/apps/:projectId/their-agents, kept members alone              Task 1
  api/minted.ts                oursOn(store, projectId): every id kept as ours (exported)             Task 1
  api/progress.ts              AgentAct, TheirAgent; Happening 'agent-revoked'                        Tasks 1, 7
  app.ts                       registerTheirAgents                                                    Task 1
  platform/project.ts          knowledgePack: the blueprint's pack, then each toolkit's, one cap      Task 5
  keeping/{happenings,emails,words,keeper}.ts   token.revoked: the line, the maker's email, a stop   Task 7
packages/web/src/
  ours/api.ts                  theirAgents(projectId)                                                 Task 2
  router.ts  app.tsx           app-agent: /apps/:slug/agents/:tokenId                                 Task 2
  screens/agents/their-work.ts actWords, whoseAgent: pure                                             Task 2
  screens/agents/agent.tsx     an agent's page; who revoked it; the last day's counts                 Tasks 2, 6, 8
  screens/change/conversations.tsx   their agents' rows                                               Task 2
  screens/agents/at-work.ts    atWorkOf: pure                                                         Task 3
  screens/agents/working-too.tsx   AtWork: "… is working on it too", read every minute  (S2: not at-work.tsx)  Task 3
  screens/change/{conversations,waiting,ask}.tsx   AtWork drawn                                       Task 3
  screens/agents/presets.ts    PRESETS, capabilitiesOf: pure  (S3: Task 4's Interfaces, not presetOf)  Task 4
  screens/agents/agents.tsx    the presets, the powers line; [Revoke] by role; the counts; the setup  Tasks 4, 6, 8, 9
  screens/agents/model.ts      Capability exported; mayRevoke, usageWords: pure                       Tasks 4, 6, 8
  screens/keeping/lines.ts     'agent-revoked' in What happened                                       Task 7
  screens/agents/tools.ts      READ_TOOLS (held to x-manifest-alongside by its test)                  Task 9
  screens/agents/setup.ts      setupOf, promptOf: pure                                                Task 9
  screens/agents/setup.tsx     Setup: the numbered copies in the key's card                           Task 9
  words.ts
scripts/check-together.ts      their agents' read; token.revoked's one email                          Tasks 1, 7, 10
scripts/walk/byoa-7100.ts      the walk on 7100 with a real agent                                      Task 10
docs/agents.md               what our agents read: the toolkits' packs beside the blueprint's         Task 5
docs/walkthrough.md          Throughout's An agent of their own: the design's §12                     Tasks 2, 4, 6, 9
```

---

## Task 1: Their agent's work, on our server (sitting 1)

**Files:**
- Create: `packages/server/src/keeping/their-work.ts`, `their-work.test.ts`; `packages/server/src/api/their-agents.ts`,
  `their-agents.test.ts`
- Modify: `packages/server/src/api/minted.ts` (export `oursOn`; `/minted` built on it, its answer unchanged), `api/progress.ts`,
  `app.ts`, `scripts/check-together.ts`

**Interfaces:**
- Consumes: `store.historyOf(projectId): HistoryEntry[]` (`store/keeping.ts`), `store.members(projectId): KeptMember[]`,
  `store.mintedOn`, `store.watchOf`, `store.watchedOn` (as `/minted` reads them), `guard(config)`.
- Produces:

```ts
// api/progress.ts
/** F7 TASK 1 (design §5b): one act of an agent of theirs, from history; the page words it. */
export type Place = 'draft' | 'trying-out' | 'students' // sandbox, staging, production
export type AgentAct =
  | { kind: 'changed'; at: string }
  | { kind: 'building'; at: string; buildId: string } // started, no end yet
  | { kind: 'built'; at: string; buildId: string }
  | { kind: 'build-failed'; at: string; buildId: string }
  | { kind: 'deployed'; at: string; releaseId: string; place: Place }
  | { kind: 'deploy-failed'; at: string; releaseId: string; place: Place }
  | { kind: 'secret-set' | 'secret-cleared'; at: string; place: Place }
  | {
      kind: 'asked'
      at: string
      pendingActionId: string
      action: string
      /** The platform's object (FE-5 (a)), as the card reads it; null for an older question. */
      object: unknown
      expiresAt: string | null
      answer: { said: 'yes' | 'no' | 'stopped'; by: string | null; at: string } | null
    }
  | { kind: 'secret-refused'; at: string }
  | { kind: 'ai-started'; at: string }
/** F7 TASK 1 (design §5a): an agent of theirs that has acted on the app. */
export interface TheirAgent {
  tokenId: string
  /** The token's name, as its newest event gave it (`actor.token.name`). */
  name: string
  /** Its maker's name, as its newest event gave it (`actor.name`). Whose it is, the page tells by `Token.mintedBy`. */
  maker: string
  lastAt: string
  /** A build it started has no end in history. */
  building: boolean
  /** One of its questions is still waiting: no answer, not past its `expiresAt`. */
  asking: boolean
  /** Newest first. */
  acts: AgentAct[]
}
// keeping/their-work.ts — pure
export function theirWorkOf(history: HistoryEntry[], ours: ReadonlySet<string>, now: Date): TheirAgent[] // newest lastAt first
// api/minted.ts
export function oursOn(store: Store, projectId: string): Set<string>
// api/their-agents.ts
export function registerTheirAgents(app: FastifyInstance, deps: { config: Config; store: Store }): void
// GET /api/apps/:projectId/their-agents → 200 TheirAgent[] | 404 { error: { code: 'NOT_FOUND' } }
```

- [x] **Step 1: Tests, failing first** (`their-work.test.ts`, entries built with a small `entry(type, detail, actor)` helper; `actor` is
  `{ name: 'Sam Helper', asAdministrator: false, reason: null, token: { id: T, name: 'Claude Code' } }`):
  - **Ours left out:** an entry whose `actor.token.id` is in `ours` is no act; one with `actor.token: null` (a person) is no act; one
    with `actor` absent (an event kept before version 8, or ours: `keeping.*`) is no act.
  - **Each act** (D7.4): `repository.committed` → `changed`; `build.started` `{ buildId: 'b1' }` alone → `building` and `building: true`;
    then `build.succeeded { buildId: 'b1' }` → one `built` and `building: false` (the `building` act gone); `build.failed` → `build-failed`;
    `app_secret.set { environmentKind: 'staging' }` → `secret-set`, `trying-out`; `repository.secret_refused` → `secret-refused`;
    `agent_session.started` → `ai-started`; `repository.committed` whose `actor` is a person but whose `detail.tokenId` is `T` → `changed`
    for `T` (D7.4's fallback).
  - **A deploy** (D7.3, Review Focus 4): three `instance.healthy { releaseId: 'r1', environment: 'staging' }` → one `deployed`
    `trying-out` at the first's `at`; `instance.failed` then `instance.healthy` for `r1`/`sandbox` → one `deployed` `draft`;
    `instance.failed` alone → `deploy-failed`; `production` → `students`; `instance.exited` → nothing; an unknown `environment` → nothing;
    **a rollback** (BF-M2, D7.3): `T`'s `r1` healthy on `staging`, then a person's `r2` healthy there (no act of `T`'s), then `T`'s `r1`
    healthy there again → **two** `deployed` acts for `T`, each at its run's first instance.
  - **A question:** `pending_action.created { pendingActionId: 'p1', tokenId: T, action: 'release:promote', object: {…}, expiresAt }` →
    `asked`, `answer: null`, `asking: true` while `now` < `expiresAt`, `false` after; then `pending_action.confirmed { pendingActionId: 'p1' }`
    with `actor.name: 'Alex Owner'` → `answer: { said: 'yes', by: 'Alex Owner' }` and `asking: false`; `.rejected` → `no`; `.expired` →
    `stopped`. An answer is no act of its own.
  - **The agent:** `name` and `maker` from its newest entry (a renamed maker: the newest name); `lastAt` its newest act's; `acts` newest
    first; two agents ordered by `lastAt`, newest first; **an unknown type is skipped** and a detail missing a field it needs is no act,
    never a throw (`happenings.ts`'s rule).
  - **The route** (`their-agents.test.ts`, the test platform's ALICE and BOB): a kept member gets the answer; **a stranger `404`**, and
    someone taken off (kept members that no longer name them) `404` (Review Focus 3); no kept members: `404` (no app the keeper keeps
    has a history to read); **ours left out by `oursOn`**: a kept conversation token's commit, an expired one's, a watch's, a privacy
    answers' — none appear (Review Focus 2); **the answer holds no `detail`, no `humanMessage`, no `commitSha`, no secret's `name`**
    (`JSON.stringify` of the answer holds none of the fixture's strings for them); the no-credential scan unchanged.
  - **`check-together.ts` gains check 9** **(S1: check 12** — the script already had 13; the credential scan and Mailpit's cleanup
    became 13 and 14, so *together* is 10 + 14; and the run's checks 6 and 8 hear two asking agents of theirs, so the check finds the
    agent it drove and holds the others to *asked* alone**)**, in-process: the keeper hears a `repository.committed`, a `build.started`, a `build.succeeded`
    and an `instance.healthy` (staging) from a token our server never kept, and one `repository.committed` from a kept conversation token;
    `GET …/their-agents` as a member answers one agent with three acts (`deployed`, `built`, `changed`), none of ours.
- [x] **Step 2: Run them; red** (`[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ] && pnpm vitest run
  packages/server/src/keeping/their-work.test.ts packages/server/src/api/their-agents.test.ts`): `theirWorkOf` and the route do not exist.
- [x] **Step 3: Implement.** `theirWorkOf` folds `history` in order (`historyOf` is ordered by `at`, then insertion): a `Map` per token
  of acts, a `Map` of builds by `buildId` (started → `building`; an end replaces it), a `Map` of the release each place last answered with (every actor's) and a `Map` of runs by `${environment} ${run}` (D7.3),
  a `Map` of questions by `pendingActionId`; every field read as `unknown` through `happenings.ts`'s `text()` pattern (copied into the
  file, as each fold there keeps its own). `oursOn` is `/minted`'s set, made a function (the minted rows but `agent`, `watchOf`, every
  `watchedOn` row **without** its expiry filter, D7.2); `/minted` keeps its own expiry filter for its answer. The route guards as
  `/minted` does (`kept`), then answers `theirWorkOf(store.historyOf(projectId), oursOn(store, projectId), new Date())`.
- [x] **Step 4: Green; controls** — each red on its own test, then restored: `oursOn` without the watches (a watch's act appears); the
  deploy keyed by `instanceId` (three acts); the deploy keyed by `(release, place)` without its run (the rollback's second act lost); the
  route without its guard (the stranger answered). `pnpm typecheck`, `pnpm lint`.
- [x] **Step 5: Commit** `feat(server): their agents' work — what each agent of theirs did, read from our history, for the app's members`.

## Task 2: Their agents in *Conversations*, and each one's page (sitting 2)

**Files:**
- Create: `packages/web/src/screens/agents/their-work.ts`, `their-work.test.ts`; `packages/web/src/screens/agents/agent.tsx`,
  `agent.test.tsx`
- Modify: `ours/api.ts` (+ its fake in tests), `router.ts` (+ `router.test.ts`), `app.tsx`, `screens/change/conversations.tsx` (+
  `change.test.tsx`), `screens/agents/agents.tsx` (*What it has done* on their rows), `words.ts` (`agents.work`), `docs/walkthrough.md`
  (*Throughout*: their agent's work is shown, the design's §12)

**Interfaces:**
- Consumes: Task 1's `TheirAgent`, `AgentAct`, `Place` (from `@manifest-app/server/progress`); `platform.listTokens`,
  `platform.getRelease`; `whenOf`, `dayWords` (as *Agents* imports them); F6b's question words (`words.agents.question`).
- Produces:

```ts
// ours/api.ts
theirAgents(projectId: string): Promise<TheirAgent[]>         // GET /api/apps/:projectId/their-agents
// router.ts
| { name: 'app-agent'; slug: string; tokenId: string }         // /apps/:slug/agents/:tokenId (D7.6)
// screens/agents/their-work.ts — pure
// Whose is progress.ts's own ('yours' | { name: string | null }), as m129's card reads it
export function whoseAgent(agent: Pick<TheirAgent, 'tokenId' | 'maker'>, tokens: Schemas['Token'][], meId: string): Whose
export function agentTitle(whose: Whose, name: string): string // "Your agent '…'" / "Sam Helper's agent '…'" / "An agent '…'"
/** One act in our words; a version by its release's day where it was read, else "a version". */
export function actWords(act: AgentAct, app: string, versions: ReadonlyMap<string, string | null>, timeZone?: string): string
export function releasesOf(agents: TheirAgent[]): string[]     // each deploy's releaseId, once
// screens/agents/agent.tsx
export function AgentPage(props: { platform: Platform; ours: Ours; project: Schemas['Project']; me: Pick<Schemas['Me'], 'id'>;
  tokenId: string; expire: () => void; now?: () => Date; timeZone?: string }): JSX.Element
```

- [x] **Step 1: Tests, failing first.**
  - **`actWords`** (the design's §5b words, each exactly): `changed` → *"Changed its code."*; `building` → *"Building it now."*; `built` →
    *"Built it."*; `build-failed` → *"Tried to build it. It didn't build."*; `deployed` `trying-out` with `r1` read as 3 October 2:10pm →
    *"Put the version from 3 October, 2:10pm on your trying-out address."*; `draft` → *"…on your draft address."*; `students` → *"Let your
    students have the version from …"* (D7.3); `deploy-failed` → *"Tried to put the version from … on your draft address. It never
    answered."*; a release not read → *"a version"*; `secret-set` → *"Set one of its secrets for your trying-out address."*;
    `secret-cleared` → *"Took one of its secrets away from your trying-out address."*; `asked` → F6b's *"asked to …"* (its object read as
    the card reads it) then *"Alex Owner said yes."* · *"…said no."* · *"It stopped waiting."*; `secret-refused` → *"Tried to put a key in
    the app's code. Manifest stopped it, and nothing was saved."*; `ai-started` → *"Started using AI on your allowance."*;
    `machineryIn` empty over every one.
  - **`whoseAgent`**: `mintedBy === meId` → `'yours'`; another's → the members' name from `TheirAgent.maker`; a token absent from the
    list → `TheirAgent.maker`. **`agentTitle`**: *"Your agent 'Claude Code'"*, *"Sam Helper's agent 'Claude Code'"*, and `{ name: null }`
    → *"An agent 'Claude Code'"* (m129's words).
  - **The router**: `/apps/reading/agents/<uuid>` → `app-agent`; `/apps/reading/agents` stays `app-agents` (its `?then=` kept).
  - ***Conversations*** (recording fakes; `ours.conversationsOn`, `ours.theirAgents`, `platform.listTokens`): their agents' rows **among
    ours by time**, newest first (an agent's `lastAt` against a conversation's `updatedAt`); each row *"Sam Helper · Their agent 'Claude
    Code'"*, the reader's own *"Rich Tape (you) · Your agent 'Claude Code'"*, the title a link to `/apps/<slug>/agents/<tokenId>`; **its chip**:
    `asking` → `attention` *"It's asking something"* (a helper reads *"Needs an owner"*), at work by Task 3's `atWorkOf` → `working`
    (D7.5: a `building` act counts only while `getBuild` answers `running`), else none and the row's time from `lastAt`; a revoked token (`revokedAt`) → *"… · revoked"*, an expired one → *"… · stopped working"*; **their read refused
    keeps ours listed** with *"We couldn't read what other agents have done just now."*; no agent of theirs → the list exactly as today.
  - **The agent's page**: *"What your agent 'Claude Code' has done"* / *"What Sam Helper's agent 'Claude Code' has done"*; *"It works on
    Reading responses directly, not through us. This is everything we've seen it do."*; acts newest first under *Today*, *Yesterday*, a day
    (the person's zone), each *"2:14pm · <words>"*; a revoked one *"It was revoked on 13 October."* (who did it waits for Task 6's
    `revokedBy`, **(BP)**); an expired one *"It stopped working on 13 November."*; an agent with no acts but
    listed → *"We haven't seen it do anything yet."*; an id in neither → not found; **every release a deploy names read once with
    `getRelease`**, a failed read *"a version"*, signed out the shell's; **no button on the page** (revoking stays on *Agents*) and *"Back to
    Agents"*; `machineryIn` empty.
  - ***Agents***: each of their rows gains *"What it has done"*, linked to its page; ours gain nothing.
- [x] **Step 2: Red. Step 3: Implement** (*Conversations* gains a `platform` prop, passed by `app.tsx`, and takes its chip's *at work* from
  Task 3's `atWorkOf` once Task 3 lands in the same sitting; the merged list is a local union
  `{ kind: 'ours'; row: AppConversation } | { kind: 'theirs'; agent: TheirAgent; whose: Whose; token: Schemas['Token'] | null }`).
- [x] **Step 4: Green; controls:** a commit's message drawn on the page (a fixture whose `detail` carries one: red on `machineryIn` and on
  the no-message test); their rows before ours whatever their time (red). Each restored. **Walk it** (1440, 375; their read and
  `listTokens` answered from a fixture): the row, its chip, its page, the way back.
- [x] **Step 5: Commit** `feat(web): their agents beside ours — a row in Conversations and a page of what each has done, in our words`.

## Task 3: *"… is working on it too"* (sitting 2)

**Files:**
- Create: `packages/web/src/screens/agents/at-work.ts`, `at-work.test.ts`; `packages/web/src/screens/agents/at-work.tsx` **(S2: `working-too.tsx`
  and `working-too.test.tsx` — `./at-work.js` cannot reach both an `at-work.ts` and an `at-work.tsx`)**,
  `at-work.test.tsx`
- Modify: `screens/change/{conversations,waiting,ask}.tsx` (+ `change.test.tsx`), `words.ts` (`agents.work.atWork`, `.both`)

**Interfaces:**
- Consumes: Task 2's `whoseAgent`, `agentTitle`, `ours.theirAgents`; `platform.listTokens`, `platform.getBuild`; `activeOf`
  (`screens/agents/model.ts`).
- Produces:

```ts
// screens/agents/at-work.ts — pure (D7.5)
export const AT_WORK_MS = 5 * 60_000
/** Each `building` act's build as `getBuild` answered it at this read; absent when its read failed. */
export type Builds = ReadonlyMap<string, Schemas['Build']['status']>
export function atWorkOf(agents: TheirAgent[], tokens: Schemas['Token'][], builds: Builds, now: Date): TheirAgent[]
// at work: its token active (activeOf) and lastUsedAt within AT_WORK_MS of now, or a `building` act whose build reads `running`
// (BF-M1); newest lastUsedAt first
export function buildsAsked(agents: TheirAgent[]): string[]   // each `building` act's buildId, once
// screens/agents/at-work.tsx (S2: working-too.tsx, which also exports useTheirWork, the one read Conversations shares, and WorkingToo)
export function AtWork(props: { platform: Platform; ours: Ours; project: Schemas['Project']; me: Pick<Schemas['Me'], 'id'>;
  starting?: boolean; expire: () => void; now?: () => Date }): JSX.Element | null
// reads ours.theirAgents, platform.listTokens and getBuild for buildsAsked, then every minute while mounted; draws nothing when none is
// at work
```

- [x] **Step 1: Tests, failing first.**
  - **`atWorkOf`**: `lastUsedAt` 4m59s ago → at work; 5m01s → not; never used and not building → not; a `building` act whose build reads
    `running`, `lastUsedAt` an hour ago → at work; **a `building` act whose build `getBuild` answers `succeeded` or `failed` → not** (the
    watch missed its end, BF-M1); **its `getBuild` failed (absent from `builds`) → not**; a revoked or expired token used a minute ago →
    not; ours never (they are not in `theirAgents`).
  - **`AtWork`**: one at work → *"Sam Helper's agent 'Claude Code' is working on it too."* with **[See what it's done]** (a link to its
    page) and the `working` state's dot, **no duration and no elapsed count**; the reader's own → *"Your agent 'Claude Code' is working on
    it too."*; two → two lines; none → nothing drawn; `starting` (the change box) adds *"If you both change the same thing, we read its
    changes first and carry on."*; **a minute later it reads again** (fake timers) and the line goes when the agent has stopped; its reads
    refused → nothing drawn, never an error on a page that has its own work to show; unmounted → no read after.
  - **Where it is drawn**: at the top of *Conversations*; on a waiting conversation beside our holder line (`waiting.tsx`); in the change
    box (`ask.tsx`) with `starting`. **It never changes our line**: a conversation waits on our holder alone, and a person may start a
    change while their agent is at work (the press is not disabled; the test presses it).
- [x] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `AT_WORK_MS` at an hour (the 5m01s test red); `building` counted
  without `getBuild` (BF-M1's case red); the press disabled while one is at work (red). Each restored. **Walk it** (1440, 375).
- [x] **Step 5: Commit** `feat(web): an agent of theirs at work is said beside ours, and never holds our line`.

## Task 4: Preset permissions, Manifest's layer, and the powers line (sitting 3)

**Files:**
- Create: `packages/web/src/screens/agents/presets.ts`, `presets.test.ts`
- Modify: `screens/agents/agents.tsx` (+ `agents.test.tsx`), `words.ts` (`agents.make.presets`, `agents.make.powers`),
  `docs/walkthrough.md` (*Throughout*: the presets, replacing *"nothing ticked"*)

**Interfaces:**
- Consumes: `MINTABLE`, `CAPABILITY_WORDS` (`screens/agents/model.ts`); `Capability` is `Schemas['MintTokenRequest']['capabilities'][number]`,
  as `model.ts` declares it (exported from there by this task).
- Produces:

```ts
// screens/agents/presets.ts — pure
export type PresetKey = 'build' | 'look' | 'choose'
export const PRESETS: { key: PresetKey; capabilities: readonly Capability[] | null }[] = [
  { key: 'build', capabilities: ['project:read', 'source:write', 'build:create', 'release:create', 'release:deploy', 'output:read'] },
  { key: 'look', capabilities: ['project:read', 'output:read'] },
  { key: 'choose', capabilities: null }, // the eleven boxes, nothing ticked (D7.9)
]
export const FIRST: PresetKey = 'build'
/** What [Make it] sends: the preset's set, or the boxes ticked, each in MINTABLE's order. */
export function capabilitiesOf(preset: PresetKey, ticked: ReadonlySet<string>): Capability[]
```

- [x] **Step 1: Tests, failing first.**
  - **`PRESETS`**: every capability of every preset is in `MINTABLE`; none is `members:manage`, `release:promote`, `secret:read` or
    `quota:set`; *Build and try it out* holds exactly the six (Q2) and leaves out `agent:session`, `secret:write`, `project:write`,
    `launch:draft`, `approval:request`; `capabilitiesOf('choose', …)` is the ticked boxes in `MINTABLE`'s order, `[]` when none.
  - **The form**: three choices, *"Build and try it out"* **first and chosen**, each with its sentence (*"It may read the app, change its
    code, build it, make a version, put a version on the draft or trying-out address, and read what it printed."*; *"It may read the app and
    what it printed."*); *"Choose for yourself"* shows the eleven boxes, nothing ticked; back to a preset, the ticks are forgotten (D7.9);
    [Make it] ready with a name and *Build* chosen; **`mintToken`'s body is exactly `{ name, capabilities, expiresInDays }`** with the six
    (D7.8: no `rateLimit`); *Choose for yourself* with nothing ticked is not ready.
  - **The powers line**, above [Make it]: *"Whatever you choose, it never lets your students have a new version, or changes who's on Reading
    responses, by itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours."*; `machineryIn`
    empty; **no word of Q1's list** (*MCP*, *server*, *endpoint*, *header*, *bearer*, *token*, *config*, *environment variable*) in any
    string of `words.agents` (a test over the object, every string and every function's output for a sample).
- [x] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `agent:session` added to *Build* (red); `rateLimit: 600` sent (red).
  Each restored. **Walk it** (1440, 375): the three choices, a mint with *Build*, the key.
- [x] **Step 5: Commit** `feat(web): Agents — three preset choices, Build and try it out first, and what always comes back as a question`.
  **(S3, the review's I2):** [Make it] is described by the powers line (`aria-describedby`), so someone tabbing to it hears it.

## Task 5: Our building agent reads each toolkit's pack (Rich's X1 (a)) (sitting 4, alone; BP's sitting 4 landed)

**Why here, and alone.** BP's Task 6b slims node-ts-mongo's `AGENTS.md`: each CWL and model library rule keeps its heading and one sentence,
and its detail moves to `toolkits/{cwl,models}/agents/*.md`. **Our lead, our planner and our privacy answers' agent read
`getKnowledgePack` alone** (`platform/project.ts`), so without this task they would keep a rule's name and lose how to obey it — *Never
write an origin into `auth.callback`* (`AGENTS.md:31`), the class of defect `ask-my-notes` found. **BP's 6b is gated on this task having
landed on our `main`** (agreed with BP); it needs BP's 6a (the toolkits served, with the mock's fixtures in the same commit).

**Files:**
- Modify: `packages/server/src/platform/project.ts` (`platformProjects.knowledgePack`), `platform/adapters.test.ts` (its
  *knowledgePack* describe), `docs/agents.md` (what the lead, the planner and the privacy answers' agent are given: the toolkits' packs)

**Interfaces:**
- Consumes **(BP)**: `getBlueprint` → `Blueprint.toolkits: string[]`; `getToolkitKnowledgePack` (`/v1/toolkits/{toolkitRef}/knowledge-pack`,
  as BP's route names it) → `{ toolkit, files: KnowledgePackFile[] }`; `getKnowledgePack`, as today.
- Produces: **`Projects.knowledgePack(token, blueprint): Promise<string>` — the signature unchanged** (D7.13), so `agents/plan.ts`,
  `build/round.ts` and `api/assessment.ts` change nothing. Its text: the blueprint's files as today (`## <path>`, `AGENTS.md` first as the
  platform sends it), then each toolkit's in `Blueprint.toolkits` order (`## toolkit <ref>: <path>`), joined by blank lines, **one cap
  over the whole** (`PACK_CHARS = 24_000`, today's `CUT` line at its end).

- [ ] **Step 0: Measure the packs.** Record, in the sitting's entry, the size in characters of the blueprint's pack and of each toolkit's,
  as the mock's fixtures answer them and as manifest's files hold them (`blueprints/node-ts-mongo/agents/`, `toolkits/*/agents/`, read,
  never changed; 13,015 for `AGENTS.md` at `3fe5299`, before 6b). **If the three together are over 24,000, stop and ask Rich** (D7.13):
  never cut a toolkit's rules, and never raise F3's cap on our own.
- [ ] **Step 1: Tests, failing first** (`adapters.test.ts`, its fake platform, as the describe's existing cases):
  - **Two toolkits**: `getBlueprint('node-ts-mongo@1')` answers `toolkits: ['cwl@1', 'models@1']` → the reads, in order: the blueprint
    (`/v1/blueprints/node-ts-mongo%401`), its pack (`…/knowledge-pack`), `cwl@1`'s pack, `models@1`'s pack (`fake.seen`'s URLs, each with the
    conversation's own token); the text: `## AGENTS.md` and its content first, then `## toolkit cwl@1: CWL.md`, then `## toolkit models@1:
    MODELS.md`.
  - **No toolkits** (`toolkits: []`, or the field absent: an older contract) → today's text exactly (the existing case unchanged), and no
    toolkit read.
  - **One cap over the whole** (Review Focus 7): a blueprint pack of 20,000 characters and a toolkit's of 10,000 → 24,000 in all, ending
    in *"(The rest is left out.)"*, the blueprint's text whole; a blueprint of 1,000 and two toolkits of 1,000 → nothing cut.
  - **A refusal refuses the read**: `getToolkitKnowledgePack` `404` or `503` → the read throws `refusalFrom`'s refusal, as the blueprint's
    pack's refusal does (the existing case's shape), and so does a refused `getBlueprint`; never a text without that toolkit.
  - `machineryIn` is not asked of it: the pack is context for our agents, never shown (as today).
- [ ] **Step 2: Run them; red** (`[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ] && pnpm vitest run
  packages/server/src/platform/adapters.test.ts`): no toolkit is read.
- [ ] **Step 3: Implement** in `platformProjects.knowledgePack`: `getBlueprint`, then `getKnowledgePack`, then each
  `getToolkitKnowledgePack` in order (sequential: three small reads, once per plan or round); the parts joined, then today's cut.
- [ ] **Step 4: Green; controls** — each red on its own test, then restored: the toolkits appended before the blueprint (the order case
  red); the cap applied per pack (the cap case red); a toolkit's refusal swallowed (the refusal case red). `pnpm typecheck`, `pnpm lint`.
  **The acceptance scripts in mock mode** (`check-describing.sh` and `check-building.sh` read a plan and a round on the mock's blueprint, now
  with its toolkits).
- [ ] **Step 5: Commit** `feat(server): our building agent reads each toolkit's pack beside its blueprint's (Rich's X1 (a), FE-19)`.
  **Then tell BP**, through a live coordinator, the commit's sha: **BP's Task 6b may land.**

## Task 6: An owner revokes any agent on the app (FE-11 (b)) (sitting 5; BP's sitting 3 landed)

**Files:**
- Modify: `screens/agents/model.ts` (+ `model.test.ts`), `screens/agents/agents.tsx` (+ `agents.test.tsx`), `screens/agents/agent.tsx`
  (+ `agent.test.tsx`: who revoked it), `words.ts` (`agents.theirs`), `docs/walkthrough.md` (*Throughout*: *its maker, or an owner*)

**Interfaces:**
- Consumes: `Row` (`model.ts`), `role: 'owner' | 'helper' | 'unknown'` (as *Agents* has it), `Token.revokedBy` **(BP)**.
- Produces:

```ts
// screens/agents/model.ts
export type MayRevoke = 'yes' | 'maker-or-owner' | 'unknown'
export function mayRevoke(row: Row, meId: string, role: 'owner' | 'helper' | 'unknown'): MayRevoke
// yes: its maker, or an owner; maker-or-owner: a helper on another's; unknown: role unknown on another's
```

- [ ] **Step 1: Tests, failing first.**
  - **`mayRevoke`**: the reader's own → `yes` whatever the role; another's, an owner → `yes`; a helper → `maker-or-owner`; role
    `unknown` → `unknown`.
  - ***Agents***: an owner sees **[Revoke] on a colleague's agent**; its confirm reads *"Revoke Sam Helper's agent 'Claude Code'? It stops
    working at once, and that can't be undone. We'll tell Sam Helper."* (one's own keeps F6b's *"Revoke it? It stops working at once, and
    that can't be undone."*); a helper on another's reads *"Only Sam Helper, or an owner, can revoke it."* (*"Only an owner, or the person
    who made it, can revoke it."* when the members do not name the maker), no press; role unknown: *"We can't tell right now whether you
    can revoke it."*, no press; **a `404` or `403` at the press** says the helper's line and re-reads (the role moved under them);
    `revokeToken` is called with the token's id and a fresh key, nothing else; ours stay unrevocable, unchanged.
  - **The agent's page names who revoked it** (`Token.revokedBy` **(BP)**, named by `listMembers`, read with the page): *"Alex Owner
    revoked it on 13 October."*; `revokedBy` absent or unnamed → Task 2's *"It was revoked on 13 October."*.
  - **(BP)** the platform's refusal for a collaborator is `403` (BP's Review Focus: *"A collaborator revoking the owner's token: 403"*),
    where today it is `404`: both are held, by code.
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** [Revoke] for a helper on another's (red); the confirm without *"We'll
  tell …"* for a colleague's (red). Each restored. **Walk it** as `instructor` and with the mock's collaborator's fixture token (BP's).
- [ ] **Step 5: Commit** `feat(web): Agents — an owner revokes any agent on the app, and its maker is told (FE-11 (b))`.

## Task 7: `token.revoked`, heard (sitting 5; BP's sitting 3 landed)

**Files:**
- Modify: `packages/server/src/keeping/{happenings.ts,emails.ts,words.ts,keeper.ts}` (+ tests), `api/progress.ts` (`Happening`),
  `packages/web/src/screens/keeping/lines.ts` (+ `lines.test.ts`), `words.ts` (`keeping`), `scripts/check-together.ts`

**Interfaces:**
- Consumes: `token.revoked { tokenId, tokenName, mintedBy, revokedBy }` **(BP)** and its `actor`; `store.members`; `store.mintedOn`
  (a conversation's kept token); F6's `emailsFor` and `deliver`; the keeper's `stoppedBecause` (m69).
- Produces:

```ts
// api/progress.ts: Happening gains
| { kind: 'agent-revoked'; tokenId: string; tokenName: string; mintedBy: string; by: string | null }
// keeping/emails.ts
export type StoppedWhy = 'switched-off' | 'deleted' | 'taken-off' | { kind: 'revoked'; by: string } // D7.11
export function revokedEmail(happening: Extract<Happening, { kind: 'agent-revoked' }>, context: Context): Outgoing[] // D7.10
```

- [ ] **Step 1: Tests, failing first.**
  - **The happening**: `token.revoked` → `agent-revoked` (every field read as `unknown`; one missing → no happening); its *What happened*
    line *"Alex Owner revoked Sam Helper's agent 'Claude Code'."*, *"Alex Owner revoked their agent 'Claude Code'."* when `revokedBy ===
    mintedBy`, and Q10's *"Operator One, a Manifest administrator, revoked Sam Helper's agent 'Claude Code', and said: '…'"*.
  - **The email** (D7.10, Review Focus 5): one, to the maker, *"Sam Helper"*'s kept address, subject *"Reading responses: Alex Owner revoked
    your agent"*, body *"Alex Owner revoked your agent 'Claude Code' on Reading responses. It can't do anything on Reading responses now. You
    can let another in on Agents:"*, the link to `/apps/<slug>/agents`, F6's last line; **none when the maker revoked it**; none to the
    revoker; none to anyone else; a replay sends nothing again (keyed by the event's id); a maker no kept member names → none.
  - **A stopped round** (D7.11): a round held for *we need you* whose conversation's kept token a `token.revoked` names with `revokedBy`
    not its person → `stoppedEmail({ kind: 'revoked', by: 'Alex Owner' }, …)`: *"Your change to Reading responses stopped because Alex Owner
    revoked the agent working on it. You can read where we got to in the conversation:"* (a first build's *"Building …"*), never *"we need
    you"*; the same event naming another conversation's token → the old rule.
  - **With FE-52**: the question that agent had waiting ends in the same act (`pending_action.expired`, `cause: 'token_revoked'`): the band
    forgets it, and the maker gets the revoke's email alone, never the question's.
  - **`check-together.ts` gains check 10**, in-process: `token.revoked` with `revokedBy` the owner and `mintedBy` the helper → one email in
    Mailpit to the helper, our subject; then one with `revokedBy === mintedBy` → none.
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** the email to the revoker (red); `revokedBy === mintedBy` emailed (red).
  Each restored.
- [ ] **Step 5: Commit** `feat(server,web): a revoked agent is said — its maker emailed, What happened, and a round it stopped`.

## Task 8: The last day's counts, and a spent quota (sitting 5; BP's sitting 2 landed)

**Files:**
- Modify: `screens/agents/model.ts` (+ `model.test.ts`), `screens/agents/agents.tsx`, `screens/agents/agent.tsx` (+ their tests),
  `words.ts` (`agents.usage`)

**Interfaces:**
- Consumes: `Token.usage: TokenUsage[]` **(BP)**; `whenOf`.
- Produces:

```ts
// screens/agents/model.ts — pure (D7.12)
export function usageWords(usage: Schemas['TokenUsage'][] | undefined, now: Date, timeZone?: string):
  { counts: string | null; spent: string[] }
```

- [ ] **Step 1: Tests, failing first.**
  - **`usageWords`**: `commits` 40, `builds` 6, `deploys` 3, `resolutions` 0 → *"In the last day: 40 changes to its code, 6 builds, 3
    versions put on your draft or trying-out address."*; one → *"1 change to its code"*, *"1 build"*, *"1 version put on …"*; all zero or
    `usage` absent (a token from before) → `counts: null`; `builds` 100 of 100 with `resetsAt` 4:12pm → `spent` *"It has built it as many
    times as Manifest allows an agent in a day. It can build again from 4:12pm."*; `deploys` → *"It has put versions on your draft or
    trying-out address as many times as …"*; `commits` → *"It has changed its code as many times as …"*; `resolutions` → *"It has added as
    many new pieces to the app as …"*; `resetsAt` tomorrow → *"…from 4:12pm tomorrow"* (`whenOf`'s day); `resetsAt` null when spent → the
    first sentence alone (D7.12); an unknown `counts` → skipped; **never *"of 500"*** (the allowed number never in the text).
  - ***Agents*** draws `counts` on each of their rows (after *Last used*), `spent` beneath, no chip; ours draw none. **The agent's page**
    draws them under its lead. **The walk** reads the mock's fixture with a spent `builds` (BP's).
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `allowed` drawn (red); a zero drawn (red). Each restored.
- [ ] **Step 5: Commit** `feat(web): Agents — what each agent of theirs did in the last day, and when a spent limit lifts`.

## Task 9: *Start your agent*: which agent, the setup shown once, the prompt (sitting 6; BP's sittings 6 and 7 landed)

**Files:**
- Create: `packages/web/src/screens/agents/tools.ts`, `tools.test.ts`; `setup.ts`, `setup.test.ts`; `setup.tsx`, `setup.test.tsx`
- Modify: `screens/agents/agents.tsx` (+ `agents.test.tsx`), `words.ts` (`agents.start`), `docs/walkthrough.md` (*Throughout*: *Start
  your agent*, the design's §12)

**Interfaces:**
- Consumes: BP's Task 1 block (read at Step 0, its strings corrected here **(S6)**, X4's three answers in it); `@manifest/contract/openapi.json`
  (in the test alone: its `x-manifest-alongside` `/mcp` entry, X3); `CopyButton` (`screens/preview/try-it-as.tsx`); Task 4's form.
- Produces:

```ts
// screens/agents/tools.ts (D7.7)
/** Every Manifest read tool, by its operationId, and the composites: held to x-manifest-alongside's /mcp entry by tools.test.ts. */
export const READ_TOOLS: readonly string[]
// screens/agents/setup.ts — pure
export type Client = 'claude-code' | 'codex' | 'another'
/** The clients BP's Task 1 found connecting, and Codex only with a per-session variable (S6, D7.14); 'another' always. */
export const CLIENTS: readonly Client[]
export interface Copy { said: string; text: string; copyName: string }  // our sentence, their tool's text (mono), the copy's name
export function setupOf(client: Client, context: { origin: string; key: string }): Copy[]
export function promptOf(app: string): string
export const NAME_OF: Record<Client, string>  // 'Claude Code', 'Codex', '' (the name field's start)
// screens/agents/setup.tsx
export function Setup(props: { client: Client; origin: string; secret: string; app: string }): JSX.Element
```

- [ ] **Step 1: Tests, failing first.**
  - **`READ_TOOLS`** (`tools.test.ts`, Node, importing `@manifest/contract/openapi.json`; X3, D7.7): equals, as a set, every operation
    whose effective `security` (its own, else the document's) admits `delegatedToken`, that is not `x-manifest-websocket`, **that is not in
    the `/mcp` entry's `notTools`**, and whose method is `get` — **plus the entry's `composites` marked `readOnly`**. No operation id is
    named in the test as an exception. So `getOpenApiDocument` and `streamProjectEvents` are absent (BP's `notTools`), `waitForBuild` and
    `waitForPerson` present, never `createCommit`, `deploy` or any `DELETE`. A document whose entry gains a non-tool, or a contract with a new
    `GET`, turns it red until the list is updated (its control: delete one name, red).
  - **`setupOf`, each client exactly as BP's block says (S6)**, `origin` `https://app.manifest.internal` and key `mft_x_y`:
    - `claude-code`: `[0]` **D7.14's sentence for its scope** — *"Copy this into your terminal, once:"* (user scope) or *"Copy this into your
      terminal, in the folder you'll start Claude Code from:"* (local) — and the block's command, **in the block's form that keeps the key
      out of the shell's history**, the key in place of `$MANIFEST_TOKEN` exactly where the block puts it; `[1]`, **only if the block gives a
      read rule**, *"So it reads without asking you each time, and asks before it changes anything:"* and the rule naming `READ_TOOLS` as the
      block spells them (`mcp__manifest__getTree` …), **never `mcp__manifest` whole**; then *"Then paste this into Claude Code:"* and
      `promptOf(app)`.
    - `codex`: *"Add this to Codex's settings:"* (the table), ***"and this in the same terminal, before you start Codex:"*** (the key's
      variable, for that session alone: D7.14), the read rule if any, *"Then paste this into Codex:"*; **absent from `CLIENTS`** if the block
      says *"not measured"*, or that its variable lives only in a profile.
    - `another`: *"It reaches Manifest's tools at"* `https://app.manifest.internal/mcp`; *"and sends this with every request:"*
      `Authorization: Bearer mft_x_y`; the prompt.
    - **Every copy's address is `origin` + `/mcp`**; in mock mode `http://127.0.0.1:7105/mcp`; **the laptop's certificate in none** (Q1);
      the key in exactly the copies the block puts it in, **never in the prompt** (Review Focus 1); **no copy says *"terminal's settings"***
      or writes the key into a profile (D7.14).
  - **`promptOf`**: exactly the design's §4 words for *Reading responses*; a name with `"` kept as typed; **no `mft_`, no id, no project id**;
    `machineryIn(promptOf(app))` empty **including mono**; none of *blueprint*, *knowledge pack*, *sandbox*, *staging*.
  - **The form**: *Start your agent* (the heading) and *"For an agent you run yourself, such as Claude Code or Codex."*; the three choices
    (or two, per `CLIENTS`), none chosen; choosing fills *What do you call it?* with `NAME_OF` (a name typed first is kept); [Make it] ready
    with a choice, a name and a preset (D7.9).
  - **The card** after [Make it]: *"Made. Now start Claude Code with it:"*, the key and its [Copy] as built, *"This is the only time we can
    show it. Keep it somewhere safe."*, then `Setup`'s numbered copies, each `said` in our words and `text` in mono with [Copy]
    (*"Copy the command"*, *"Copy the prompt"*…); *"If it can't use Manifest's tools"* for *Another agent* holds today's two addresses;
    [Done] forgets it all. **Review Focus 1**: [Copy the prompt] writes no `mft_` to the clipboard (a fake `navigator.clipboard`);
    `sessionStorage` and `localStorage` empty; `ours.keepAgent` sent `{ tokenId, name, expiresAt }` alone; after [Done] and after a
    re-render from a reload, no `mft_` anywhere in the document; **a refused mint** says F6b's *"We couldn't make it just now. Nothing has
    changed."* and draws no setup. **Review Focus 6**: the read rule's copy is drawn only beside its sentence, and names no write.
  - **At 375**: every copy's block wraps inside its card (`overflow-wrap: anywhere`; the walk measures no sideways scroll).
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** the key in the prompt (red on Review Focus 1's tests); `mcp__manifest`
  whole in the rule (red); a `notTools` entry left in `READ_TOOLS` (red); the certificate's line in a copy (red); Codex's variable in a
  profile (red). Each restored. **Walk it** (1440, 375) against the mock with BP's fixtures: each client, each copy, [Done].
- [ ] **Step 5: Commit** `feat(web): Start your agent — which agent, its setup in its own words shown once, and a prompt without the key`.
- [ ] **Close note:** where BP's block says a client's form **cannot** keep the key out of the shell's history, the sitting's entry records
  it for Rich as a residual (D7.14), in one line, with the client and what the block says.

## Task 10: The acceptance (sitting 7, alone; BP's sitting 8b window)

- [ ] **Step 0:** the platform's landings (BP's sittings 1–8a's contract, the mock's fixtures and its scripted `token.revoked`, its Task 8
  Step 4's corrected block); re-read `openapi.json`; restart `pnpm mock`. **The prerequisites, checked before the window opens** (BF-M3,
  X7): **the vulnerability database refreshed within seven days** (Rich's `make refresh-vulndb`, the network on: his to run); **`make
  demo-production` green that day on driver 1**, so `launch-app` is launched and its owner is `instructor`. Either missing: the window waits,
  said to Rich.
- [ ] **Step 1: Against the mock and Mailpit.** `scripts/check-together.sh` and `.ts`, checks 1–10 (9: their agents' read; 10:
  `token.revoked`'s one email), and the mock's own scripted `token.revoked` heard by our keeper (BP's Task 9). **Negative controls, each red
  on its own check**: a kept conversation token's commit listed as theirs; an email to the revoker.
- [ ] **Step 2: The whole-branch review** (a fresh reviewer, the most capable model, read-only, dispatched at the sitting's start), its
  findings fixed test-first.
- [ ] **Step 3: On the real platform** (at Rich's word, in BP's sitting 8b window, after BP's fix wave and its own clicks; our server in edge
  mode, said; `instructor` and `colleague`). **Every client this step runs is a throwaway's** (D7.15, X2): Claude Code with
  `CLAUDE_CONFIG_DIR=<scratchpad>/claude-config` (and Codex, if offered, with `CODEX_HOME=<scratchpad>/codex-home`), the laptop's
  `NODE_EXTRA_CA_CERTS` set in that shell alone, **all of it removed at the step's end**; **Rich's own configuration is never touched**. A
  walk, `scripts/walk/byoa-7100.ts` (built as `together-7100.ts` is, step by step, its first run its proof; `tidy` first, ORIENTATION §7
  item 7), **on `launch-app`**: as `instructor`, the app opened in our page (our watch minted); on *Agents*: *Claude Code*, *Build and try
  it out*, [Make it]; **the copied command run in the throwaway shell and the copied prompt given to that Claude Code** with a small change
  asked; *Conversations* shows *"Your agent 'Claude Code'"* and *"… is working on it too"* while it works; its page says *changed*,
  *built*, *put … on your trying-out address*; it asks to let students have it — the card names the version; *[Yes, once]* with the step-up
  (typed by the walk at Rich's word); it retries once and it goes through (*"Let your students have the version from …"* on its page); as
  `colleague`, an agent of their own made; as `instructor`, it revoked; `colleague`'s email in Mailpit word for word; the last day's counts
  on its row.
- [ ] **Step 4: Rich's click, with BP's**, by his hand and in his own configuration (the design's §0 *Success*, steps 1–4, on `launch-app`).
- [ ] **Close:** the gates twice; the dated entry; this table; ORIENTATION; the roadmap. **F7 is executed only when Step 4 is done.**

---

## What this plan does not build

The design's §13, whole: anything of Phase 5; an agent thinking on a Manifest key; stopping their agent short of revoking it; their
agent's own words on any screen, and its acts in *What happened* or *Since you were last here* (but its revoke, Task 7); the rate at mint,
and quotas a person sets; revoking our own agents from *Agents*; a downloadable settings file; a prompt carrying the key. **And here:** a
table of their agents' acts (history is one, D7.1); `madeThrough.tokenId` (FE-61, (b)); **a toolkit our agents choose by themselves** (Task 5
reads exactly what `Blueprint.toolkits` names).

---

## What executing this plan found

### 2026-10-14 — Sitting 3: the presets and the powers line (`manifest-app-f7-s3`, the third coordinated run, mock mode only)

**Who asked:** `manifest-coord5`, at Rich's *"F7 sitting 3"* (manifest `6c9949a`, his answer 2 for the third run; his delegation
continues) and F7's place, *"1-3 early, the rest with BP"* (`2b3dd6d`). Worktree `manifest-app-f7-s3`, branch `f7-s3` from `main`
`ea5f5a3`. **Step 0** (19:19 PDT, FREE): contract **1.9.0** (76 operations), nothing in manifest's `packages/contract` or
`packages/mock` since `59a540f`; typecheck clean; 3710 tests in 124 files. No landing to record.

**Built** (`d584690`): **`presets.ts`** (pure): `PRESETS` — *Build and try it out* (`project:read`, `source:write`, `build:create`,
`release:create`, `release:deploy`, `output:read`), *Only look at it* (`project:read`, `output:read`), *Choose for yourself* (`null`:
the boxes) —, `FIRST = 'build'`, and `capabilitiesOf(preset, ticked)`, what [Make it] sends, in `MINTABLE`'s order (a stray tick is
never sent under a preset); `model.ts` exports `Capability`. ***Let an agent of your own in*** (`agents.tsx`): *What may it do?* is a
radio group of the three, *Build and try it out* first and chosen, each preset with its sentence (the design's §11); *Choose for
yourself* shows the eleven boxes, nothing ticked, their group named for it; any switch forgets the ticks (D7.9); once made, the form is
as first drawn. **The powers line**, above [Make it] whatever is chosen, with the app's name: *"Whatever you choose, it never lets your
students have a new version, or changes who's on <App>, by itself: it asks, and an owner answers here. Going live, switching it off and
deleting it stay yours."* The mint's body is exactly `{ name, capabilities, expiresInDays }` (D7.8). A test holds every string of
`words.agents`, and each function's sentence for a sample, free of Q1's words. The walk-through's *An agent of their own* says so.

**Rulings** (the ledger's, each with its cost): the boxes' group is named *"Choose for yourself"* (`Choice`'s `label`), since *"What may
it do?"* now names the presets' group; the powers line sits after *How long should it last?*, the refusal staying straight above the
press; *Choose for yourself* has no sentence of its own (the design gives none); the Q1 guard lives in `agents.test.tsx`. **(S3)** the
File Structure's `presetOf` is Task 4's Interfaces' `capabilitiesOf`.

**The review** (fresh, Opus, read-only, no tests): **no Critical.** **I1** — F6b's `scripts/walk/together-7100.ts` pressed *"read the
app"*, a box *Build* no longer shows, so the 7100 walk would stop at its agent step: it now presses *Choose for yourself* first, keeping
its proven read-only key (the same two presses proved by this sitting's walk in Chrome; 7100 is not this sitting's). **I2** (its Minor 5,
re-graded Important by effect: accessibility is a legal requirement here, and the line is the one sentence saying what the agent never
does alone) — someone tabbing to [Make it] never heard it: [Make it] is now described by it (`aria-describedby`), red first, its control
red (`64931d1`). Its Minor 2 corrected in our own words (*"each one box away"* was untrue under D7.9: each is a box under *Choose for
yourself*). The rest deferred as **m220–m224** ([`../minors.md`](../minors.md)), two from its *declined to judge*.

**The checks.** Negative controls, each red on its own test and restored: `agent:session` in *Build* (4 tests); `rateLimit: 600` sent
(2); the ticks kept across a switch (1); a Q1 word in the powers line (2, the guard among them); the line removed (1); `describedBy`
removed (1). **The gates**, under FREE before GT2's HOLD: typecheck, lint, `format:check`; **`pnpm test` twice: 3731 tests in 125
files** at the fixed tree (19:35, 19:36), 3730 twice at `d584690` (19:27). **The walk** (mock mode; the worktree's server on 7105 with a
fresh database, 7105 given by `manifest-coord5`, main's tree stopped by pid and restarted after; our kept ids answered from a fixture,
as sitting 2's): **49/49 at 1440 and 375** — the three choices and their sentences in Chrome's tree, *Build* chosen, the boxes and their
group, the ticks forgotten, the powers line's words and place, a mint with *Build* sending exactly the six, 30 days and no `rateLimit`,
the form reset, the key in mono and kept nowhere, *Done*, every width fitting, no machinery or Q1 word; its control (the line removed,
`rateLimit` sent) red on exactly its six checks. The fix's `describedBy` was unit-tested, not walked. No seven acceptance scripts (web
only: the plan's rule).

**Ours, for Rich: no new words** beyond the design's §11 (*"Build and try it out"* and its sentence, *"Only look at it"* and its
sentence, *"Choose for yourself"*, the powers line), built as approved. **For his click:** *Choose for yourself* starts with nothing
ticked (Q2, D7.9), so *Build* plus one more power is seven ticks, not the design's *"one box away"*; the boxes are drawn at the presets'
level (m224). **Not seen:** a key minted with *Build* acting on 7100 (sitting 7's walk). **Next:** sitting 4 (Task 5) waits for BP's
sitting 4; sittings 4–7 follow BP's plan, not this run.

### 2026-10-14 — Sitting 2: their agents on the page (`manifest-app-f7-s2`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord4`, at Rich's *"1-3 early, the rest with BP"* (manifest `2b3dd6d`) and its placement under his delegation
(`5fad350`). Worktree `manifest-app-f7-s2`, branch `f7-s2` from `main` `0e9be7b`. **Step 0:** contract **1.9.0** (76 operations), nothing in
manifest's `packages/contract` or `packages/mock` since `59a540f`; no landing to record. **Written under the HOLD** (GT1's measurements): tests
first, then code, as checkpoint commits on the branch; each test checkpoint run red and each code checkpoint green in FREE windows (16:00,
18:15), then squashed into the plan's commits. Rich's laptop slept between the first window and the walk (16:03–17:23).

**Built.** **Task 2** (`3bf03f1`): *Conversations* gains a row per agent of theirs that has acted (`ours.theirAgents`, Task 1's route, with
`listTokens` in the person's session), **merged among ours by time without reordering ours** (S2: our server lists them newest *started*
first, so the plan's *"by time"* is a merge, not a sort): *"Sam Helper · Their agent 'Claude Code'"*, the reader's own *"… (you) · Your agent
'…'"*, *"An agent '…'"* where no event named its maker; its chip *needs you* while one of its questions waits (*"It's asking something"*, a link
to *Agents*; *"Needs an owner"* to a helper, `useRole`), else none, its time its latest act's; a revoked or expired one's row stays (*"… ·
revoked"*, *"… · stopped working"*); their read refused keeps ours listed, said once. **Its page**, `/apps/:slug/agents/:tokenId` (`app-agent`,
a UUID; `AgentPage`, `screens/agents/agent.tsx`): *"What Sam Helper's agent 'Claude Code' has done"*, *"It works on … directly, not through
us. This is everything we've seen it do."*, its acts newest first under *Today*, *Yesterday* or the day, each *"2:14pm · …"* in our words
(`actWords`, `their-work.ts`, pure), a version by its release's day (`getRelease`) else *"a version"*, a question as the card says it
(`saidOf`, moved unchanged from `question.tsx` to `model.ts`); revoked or stopped working on its day; read-only. *Agents*' rows of theirs
gain *"What it has done"*. **Task 3** (`29d1922`): `atWorkOf` (`at-work.ts`, pure, D7.5, BF-M1) and **one shared read**, `useTheirWork`
(`working-too.tsx` — **S2: not the plan's `at-work.tsx`**, which `./at-work.js` cannot reach beside `at-work.ts`: ours, `listTokens`,
`getBuild` for each build history has no end for, again every minute; our server's `404` is no agent of theirs, never a refusal);
*"Sam Helper's agent 'Claude Code' is working on it too."* [See what it's done], the working dot, no duration — at the top of
*Conversations* (whose rows' chip now reads *working*), beside our holder line on a waiting conversation, and in the change box with
*"If you both change the same thing, we read its changes first and carry on."*, on the shell's clock; it never changes our line, and the
press is never held for it. The walk-through's *An agent of their own* says so (design §12).

**Rulings** (the ledger's, each with its cost): the route a UUID alone; *"Asked to …"* on the agent's page, a login inlined (m213);
*"Someone said yes."* / *"Asked an owner something."* where nothing names who or what; `releasesOf` also reads a deploy question's release
when it is this app's; Conversations reads the role itself; the asking chip a link to *Agents*; a token no event named takes the list's
name; ours refused still lists theirs, and *"Nothing has been asked here yet."* is never said for what our server could not answer; the
agent's page's `404` is not found, any other refusal *Try again*; a later refused read keeps what was read (but its builds, the review's I2);
the line's places (above). **Found at FREE:** the waiting screen's and change box's line read the real clock (the shell's now reaches
them); an agent seen doing nothing has no maker named, so its heading is m129's *"What an agent '…' has done"* (m219).

**The review** (fresh, Opus, read-only): **no Critical; no Important as it graded**, ten Minor. **Re-graded by their effect, and fixed**
(`87fba50`, each red first): **I1** (its Minor 3) — in the change box the line came and went between their words and [Ask for it], moving
the press under the pointer, where a misclick on [See what it's done] would leave and lose what they typed: it now sits above the field;
**I2** (its Minor 2) — a later read refused kept the last read's builds, so the line held on a build's old *"running"* through an outage
(working on a guess, D7.5): it now forgets them, and draws again so a key's last use ages out. The rest deferred as **m211–m218**, with
**m219** found at FREE ([`../minors.md`](../minors.md)); m211 is a plan gap for Rich (*"Building it now."* on the page from history's *"no
end"*: the design's own words, BF-M1 not carried to the page).

**The checks.** Negative controls, each red on its own test and restored: a commit's message drawn on the agent's page; their rows before
ours whatever their time; `AT_WORK_MS` at an hour; a `building` act counted without `getBuild`; the change box's press held; the `404` read
as refused; and the review's I1 and I2 tests on the code before their fix. **The gates:** typecheck, lint, `format:check`; **`pnpm test` twice under FREE** at the head: **3710 tests in 124 files**, both runs (18:17, the load ~130 after GT1's burner run: nothing timed out); at Task 3's tree before the review's fix, 3709 twice (16:02); **at Task 2's own commit `3bf03f1`, 3685 in 122** (the reviewer's ask: its 17:27 run, at a load of ~20, met two 5-s timeouts, both files then 85/85 alone).
**The walk** (mock mode; the worktree's server on 7105 with a fresh database, 7105 given by `manifest-coord4`, main's tree stopped by pid and
restarted after; their read, `listTokens`, the members, our kept ids and the version answered from a fixture): **75/75 at 1440 and 375**
(*Conversations*, both agents' pages, the way back, *Agents*, the change box: words, links, no machinery word, every control named, fits, never
an agent's own words); its first run 71/75 on its own fixture (a release the mock never made: the page rightly said *"a version"*); its control
(a commit's message drawn) red. **No seven acceptance scripts**: the plan's rule runs them when a sitting touches our server, and this one is
web only (agreed with `manifest-coord4`).

**Ours, for Rich — new words** (the design's §11 and the plan's *Words proposed* cover the rest): *"Their agent '<name>'"* (the row, after its
maker's name); *"Asked to <the card's act>."*, *"Asked an owner something."*, *"Someone said yes."* / *"Someone said no."*; *"Set one of its
secrets for your students' address."*, *"Took one of its secrets away from your students' address."*, *"Tried to let your students have
<version>. It never answered."*; *"What it has done"*, *"Back to Agents"*; the page's days *"Today"*, *"Yesterday"*, *"Thursday 8 October"*
(its year when not this year's). **For Rich:** a revoked agent's build still running reads *"… is working on it too"* (D7.5 as written; the
reviewer declined it as his); the line's places (above the change box's field; beside the holder line on a waiting conversation; under
*Conversations*' lead). **Not seen:** a real agent's events (sitting 7's walk); a waiting conversation in the walk (mock mode holds none
beside an agent of theirs: unit-tested). **Next:** sitting 3 (Task 4, the presets), mock mode, at the coordinator's word.

### 2026-10-14 — Sitting 1: their agent's work, on our server (`manifest-app-f7-s1`, the second coordinated run, mock mode only)

**Who asked:** `manifest-coord4`, at Rich's *"1-3 early, the rest with BP"* (manifest `2b3dd6d`) and its own placement beside W8 under his
delegation (`5fad350`, ~13:26 PDT). Worktree `manifest-app-f7-s1`, branch `f7-s1` from `main` `c92def2`. **Step 0:** contract **1.9.0**
(76 operations, 146 codes), nothing in manifest's `packages/contract` or `packages/mock` since `56c0a03`; 3576 tests in 118 files under
FREE. No landing to record.

**Built** (`adf65e5`): **`theirWorkOf`** (`keeping/their-work.ts`, pure), a fold over the keeper's `history` into each agent of theirs —
any token there our server does not keep as ours — and its acts typed as the design's §5b; **`oursOn`** (`api/minted.ts`): every minted
row but an agent's, the watch, every watch ever handed over, expired included (D7.2); **`GET /api/apps/:projectId/their-agents`**
(`api/their-agents.ts`) for the app's kept members alone, else `404`, never an event's words, a commit's id or message, or a secret's
name, storing nothing; `AgentAct`, `TheirAgent`, `Place` in `api/progress.ts`; `check-together.ts`'s **check 12** (S1, above). Red first;
the plan's four negative controls each red on its own test (`oursOn` without the watches; a deploy keyed by `instanceId`; by `(release,
place)` without its run; the route without its guard).

**Rulings** (the ledger's, each with its cost): the check numbered 12; `/minted` not rebuilt on `oursOn` (its answer needs each id's
purpose, title and its own expiry filter); D7.3's *"last answered with"* read as the current run's release (else each failing instance of
one failed set would be its own act); `asking` for a question from before FE-53 waits a day from when it was heard, as the band's
`questionsOf` (the act's `expiresAt` stays null as sent); the `asked` act's `object` is the platform's as sent (the card's own input), not
`asksOf`'s summary; `name` is `''` where no event named the token; an `instance.*` entry with no actor still moves its place's run, and a
build's end with no actor still ends a build of theirs we saw start (found reading the fold; red first).

**The review** (fresh, Opus, read-only): **no Critical**; **I1** — `forgetMintedOf` forgot a removed person's conversation and privacy
rows, so what our lead did with their tokens read for good as *their agent* (Review Focus 2; *Agents* hides it, since it lists active
tokens and `removeMember` revokes them): **fixed** (`1bf8195`), only their own agents' ids are forgotten — **a ruling amending F6b's plan
item 5, for Rich's review** (recorded by `manifest-coord4`); `build.test.ts`'s F6b Task 4 case follows it. **I2** — a deploy's run went
on for whoever put the same release on next, so their failure became someone else's success, and their put-on of a release that failed
for us or a person was lost: **fixed** (`1bf8195`), a run continues only for whoever began it, or an instance naming nobody. Each red
first. Seven Minor: six deferred as **m205–m210** in [`../minors.md`](../minors.md); the seventh (check 12 not yet run) met by the
acceptance. **A note on the plan**: D7.4's fallback (a person's actor with the detail's `tokenId`) serves a case the contract says cannot
happen, while an event kept before store version 8 that names its token is excluded (the plan's own test); it stands.

**The acceptance** (13:53–14:00, mock mode, the worktree's fresh database; 7105 given by `manifest-coord4`, W8's edge-mode server
stopped for it and left down; 7102 restarted at `drafted` with a request log for `check-clocks.sh`, then in its default stage): seeing
8/8, going-live 8/8, slice 8/8, describing 18/18, building 12/12, **together 10 + 14** (check 12 first failed on its own expectation —
the run's checks 6 and 8 hear two asking agents of theirs, rightly listed — fixed in `2fa01e9`; its control, `oursOn` without the
conversations' tokens, red on 12 alone), keeping 8 + 12, `check-clocks.sh` 9/9. Our server's log held no `FOREIGN KEY` or `INTERNAL`.
Kept as `app-f7-s1-acceptance.sqlite` in the main checkout's `.data`. **The gates:** 3616 tests in 120 files twice under FREE before the
rebase; **rebased onto W8's `bee8c9e`** (`minors.md` its one conflict: W8 took m204, ours renumbered m205–m210), 3635 in 120 twice under
FREE, typecheck, lint, `format:check`.

**Ours, for Rich: no new words** (our server only; the page words the acts at sitting 2). **For Rich's review:** I1's ruling, above.
**Not seen:** a real agent's events (mock mode's are its one person's, `BY_ME`, with no token): sitting 7's walk. **Next:** sitting 2
(Tasks 2 and 3, the page), mock mode, at the coordinator's word.

### 2026-10-13 — The plan revised to BR's review (session `manifest-app-byoa-plan`, the BYOA planning run's BF, documents only)

Revised from 21:37 PDT to BR's fresh review (manifest `1fa72d6`: approve with the fixes) and Rich's X1 (a) (`327ca2f`). **Ten tasks in seven
sittings** (nine in six before): **Task 5**, our building agent reading each toolkit's pack, is new, its own sitting 4; Tasks 5–9 became 6–10
and sittings 4–6 became 5–7. **Eleven findings fixed, none argued** (*What the review found, and where it went*); BF-M3's fixture is
`launch-app` (`make demo-production`'s), agreed with BP, where BR named `make demo-launch`'s. **Agreed with BP** (`manifest-byoa-plan`,
~21:40): its Task 6 splits into 6a (sitting 4: the toolkits served, the mock's fixtures with them) and 6b (the slimming, gated on our Task 5
having landed, at the open of its 8a or after); `x-manifest-alongside`'s `/mcp` entry publishes `notTools` (`streamProjectEvents`,
`startAgentSession`, `getOpenApiDocument`) and `composites` from its Task 7 (sitting 5); the mock's `Token.usage` and `revokedBy` with its
sittings 2–4 and a scripted `token.revoked` with its Task 9; the shared window is its 8b with our sitting 7, on `launch-app`. **One departure
for Rich**: the design's §3 *"and this to your terminal's settings:"* becomes *"and this in the same terminal, before you start Codex:"*
(D7.14: a profile would keep the key past its token), and Claude Code's line names the folder where its scope is per directory. The design
is annotated under §6a (BF-M4), not rewritten. **No code changed; no Vitest ran.** Next: Rich approves both plans.

### 2026-10-13 — The plan written (session `manifest-app-byoa-plan`, the BYOA planning run's BF, documents only)

Written from the design Rich approved whole (`3fe5299`), with BP's plan read at `1ae8c70` and its answers of ~20:50 and ~21:00 (the
revoke event's `tokenName`, added at BF's asking). Read for it: our server's `api/minted.ts`, `api/apps.ts` (the app's conversations),
`api/line-state.ts`, `keeping/{keeper,happenings,emails,words}.ts`, `store/keeping.ts`; the page's `screens/agents/`, `screens/change/`,
`ours/api.ts`, `router.ts`; the contract at 1.8.0 (`EventActor`, each event's detail, `Token`, `CommitSummary`); the platform's
`observability/{events,acting}.ts`, `tokens/actor.ts`, `releases/build.ts`; the mock's `script.ts` (`BY_ME`). **No code changed; no Vitest
ran.** Next: BR's review (`manifest-byoa-review`), then this plan revised to it, then Rich's approval and his choice of how it runs.
