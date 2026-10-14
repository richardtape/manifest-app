# F7 — Start Your Agent: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development,
> as Rich chooses at approval) to implement this plan task-by-task, one sitting per session. Steps use checkbox (`- [ ]`)
> syntax for tracking. **Read [`../ORIENTATION.md`](../ORIENTATION.md) first, then the design this plan argues from.**

**Status: WRITTEN 2026-10-13, from 21:03 PDT**, by `manifest-app-byoa-plan` (job BF of the bring-your-own-agent planning run,
coordinated by `manifest-byoa-coord`; its brief [`2026-10-13-byoa-planning.md`](./2026-10-13-byoa-planning.md)), documents only,
from the design **Rich approved whole at ~20:56 PDT**, [`2026-10-13-f7-start-your-agent-design.md`](./2026-10-13-f7-start-your-agent-design.md)
(manifest `3fe5299`): **read it first**. This plan says how to build it, and the decisions only an implementation needs. **Not yet
reviewed** (the run's BR, `manifest-byoa-review`, reviews it beside the platform's plan) **nor approved by Rich.** Nothing in it runs in
this run: an approved plan joins the roadmap's queue where Rich places it.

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

**Tech Stack:** F6b's: TypeScript 5, Node 24, Fastify 5, React 19, Vite 8, Vitest 2.1.9, `zod` 3.25.76 through `zod/v4`, `node:sqlite`,
nodemailer 10.0.13. **No new dependency.**

**Spec:**
- **[`2026-10-13-f7-start-your-agent-design.md`](./2026-10-13-f7-start-your-agent-design.md)**: §0–§13, approved whole (`3fe5299`).
  **This plan argues from it**; where they disagree, the design wins until Rich says otherwise.
- **BP's plan**, manifest `docs/superpowers/plans/2026-10-13-byoa-on-the-laptop.md` (`1ae8c70` and after; not yet reviewed or approved):
  what the platform will offer, each quoted here as *"BP's plan names"*; its design (`e5a0c08`), approved.
- [`../walkthrough.md`](../walkthrough.md), *Throughout*'s *An agent of their own* (l. 1121): the faculty member's words, with the
  design's §12 departures carried into it by the tasks that build them.
- [`../api-findings.md`](../api-findings.md): FE-5 (a), FE-11, FE-49, FE-50, FE-51, FE-52, FE-53 (landed), **FE-61** (written with the
  design, `e2d4d4b`, approved as (b)).
- manifest's `openapi.json` (read 2026-10-13 at **1.8.0**, 65 paths); `design/system/10-language.md`, `20-states.md`; read-only.

---

## How this plan is executed: sittings, one per session

| Sitting | Tasks | Delivers | Builds against | Status |
|---|---|---|---|---|
| 1 | 1 | **Their agent's work, on our server**: `theirWorkOf`, `GET /api/apps/:projectId/their-agents`, `check-together.ts`'s check | **Mock mode**: the contract manifest's tree holds at Step 0 — **1.9.0** (A1's sitting 4, under way 2026-10-13) or later — on a `main` green against it (the second run's W4 adopts 1.9.0) | |
| 2 | 2, 3 | **The page**: their agents' rows in *Conversations* and each one's page; *"… is working on it too"* | Mock mode, as sitting 1 | |
| 3 | 4 | **Preset permissions, Manifest's layer**, and the powers line, on today's form | Mock mode, as sitting 1 | |
| 4 | 5, 6, 7 | **What BP's plan makes showable**: an owner revokes any agent (FE-11 (b)); `token.revoked` heard (the maker's email, *What happened*, a stopped round); the last day's counts (`Token.usage`) | **Mock mode, after BP's sitting 7** (its Task 9: the mock serves `Token.usage`, `revokedBy` and `token.revoked`; contract **~1.12.0**) | |
| 5 | 8 | ***Start your agent***: which agent, the setup shown once, the prompt, the tool's own layer | **Mock mode, after BP's sitting 7**, with BP's Task 1 block *"For the front end — word for word"* as its Task 8 Step 4 corrected it | |
| 6 | 9 | **The acceptance**: `check-together.sh` in mock mode; the whole-branch review; the walk on 7100 with a real Claude Code; **Rich's click, with BP's**. **Alone, and last** | **Edge mode**, in BP's sitting 8 window (its Task 10's clicked half), at Rich's word | |

**F7 is executed when sitting 6 is done.**

**Nothing that names `/mcp` lands before BP's sitting 6** (the edge serves `/mcp`): the setup and the prompt are untrue before it
(design §9). Sittings 1–3 are true of today's platform — agents act over `/v1`, and today's mint takes a preset — and may run as soon as
Rich places this plan, before any of BP's. **None of their code reads a field A1's 1.9.0, B's 1.10.0 or FE-32's 1.11.0 changes**, save A1's
instance events (Task 1: a deploy is one act across a set of instances; `instance.exited`, A1's sitting 5, is not an act).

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
`pnpm mock`** when its fixtures moved. **Sitting 4's Step 0 adopts BP's contract** (its sittings 2, 3 and 7): `MintTokenRequest.rateLimit`
(unsent, D7.8), `Token.usage`, `Token.revokedBy`, `token.revoked`, `429 TOKEN_QUOTA_EXHAUSTED`, `RATE_LIMITED`'s `limit`; their names are
BP's, and ours (marked **(BP)** below) are renamed to match, test-first, before the task. **Sitting 5's Step 0 reads BP's Task 1 README
block** (its *"For the front end — word for word"*, as its Task 8 Step 4 corrected it from the real edge) and **corrects Task 8's
strings to it, each marked (S5)**.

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
| The setup | *"Made. Now start <agent> with it:"* (replacing *"Made. Give your agent this key:"* where an agent is chosen) |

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
- **`/mcp`** on the origin the API is on, declared in the document's **`x-manifest-alongside`** — its Task 8, sitting 6.
- **The tool set**: every operation whose effective `security` admits `delegatedToken`, **less the WebSocket** (`streamProjectEvents`,
  `x-manifest-websocket`), each named by its `operationId`, plus `waitForBuild` and `waitForPerson`; every `GET` and both composites
  `readOnlyHint`, every `DELETE` `destructiveHint` (its Decision 10). At 1.8.0, 33 `GET`s.
- **Task 1's README block, *"For the front end — word for word"***: each client's exact command or table with `$MANIFEST_TOKEN` for the
  token, where it stores the header per scope, its CA setting, how a person lets read tools run without asking (the rule, the tools as the
  client spells them), its tool timeout; corrected from the real edge at its Task 8 Step 4. **BP's belief, unmeasured**: `claude mcp add
  --transport http manifest https://app.manifest.internal/mcp --header "Authorization: Bearer $MANIFEST_TOKEN"` (default scope local);
  Codex's `[mcp_servers.manifest]` with `url` and `bearer_token_env_var = "MANIFEST_TOKEN"`; the laptop's `NODE_EXTRA_CA_CERTS`.
- **The mock** serves `Token.usage`, `rateLimit` echoed, `TOKEN_QUOTA_EXHAUSTED`'s switch and `token.revoked` — its Task 9, sitting 7.

---

## Decisions this plan makes, and why

1. **D7.1 Their agents' work is read from our history, never from the platform's lists.** `listCommits` names an agent by its token's
   name (FE-61), and builds, releases and deploys name none: only events carry the token's id. *Rejected:* joining `listCommits` by
   `tokenName` (a name a person could copy, F6b D5). *Cost:* a gap while our watch was down is a gap, and the page says *"everything we've
   seen it do"*.
2. **D7.2 Ours are every id our server keeps, expired included** (`oursOn`, from `minted` but its `agent` rows, the watch, every watch
   ever handed over). A conversation's token expires; its old commits are still ours. An id our store lost (a fresh database) reads as
   theirs, exactly as on *Agents* today (ORIENTATION §7, item 7: `together-7100.ts tidy` before a click).
3. **D7.3 A deploy is one act per version and place**, across a set of instances (A1): `instance.healthy` for `(releaseId, environment)`
   once, at its first; `instance.failed` for the same pair only when no `instance.healthy` follows it. **Production is a place too**
   (*"Let your students have the version from …"*): their agent reaches it only by a retry after an owner's yes, and the design's §5b
   table did not list it. *Rejected:* one act per instance (A1's sets make several).
4. **D7.4 The token of an act** is `actor.token.id`, and else `detail.tokenId` where its type carries one (`repository.committed`,
   `app_secret.*`, `agent_session.started`, `pending_action.*`). An answer (`pending_action.confirmed`/`.rejected`/`.expired`) is no act of
   its own: it completes its question's act by `pendingActionId`, naming who answered by the answer's `actor.name`.
5. **D7.5 *At work* is decided on the page**, from `listTokens` read in the person's session (`lastUsedAt` within five minutes of now, the
   token active) or a build of its with no end in our answer; **re-read every minute while the page is open** (m175's rule for a detail
   card). *Rejected:* our server deciding it (it cannot read `listTokens`).
6. **D7.6 An agent's page lives under *Agents***, `/apps/:slug/agents/:tokenId` (route `app-agent`): one place for every agent with
   access; *Conversations*' row and *Agents*' row both link there. A token id that is neither in our answer nor in `listTokens` is the
   page's *not found* (`words.notFound`).
7. **D7.7 The read tools are a list kept in the page** (`screens/agents/tools.ts`, `READ_TOOLS`), **held by a test that derives it from
   `@manifest/contract/openapi.json`** by BP's rule, so a contract that adds a `GET` fails the test until the list is updated, as BP's
   coverage gate fails. *Rejected:* importing `openapi.json` into the bundle (its size, for one list).
8. **D7.8 No `rateLimit` at mint** (design §6b; BP's answer 3: absent is the maximum, 600). A test holds the mint's body to exactly
   `{ name, capabilities, expiresInDays }`.
9. **D7.9 *Choose for yourself* starts with nothing ticked** (F6b's rule, kept inside that choice); switching back to a preset forgets the
   ticks. **[Make it] waits for a choice of agent** once Task 8 lands (the name is filled from it); before Task 8 the form has no such
   choice.
10. **D7.10 The revoke's email is one per `token.revoked`, to its maker alone, never when `revokedBy === mintedBy`**, and only to a kept
    member (the address is theirs). Its key is the event's id, so a replay sends nothing again. The *What happened* line is every
    member's, as F6's lines are; the revoker is named by the event's `actor` (Q10's words for an administrator who is no member).
11. **D7.11 A round stopped by a revoke** is said so only when history holds a `token.revoked` naming a token kept for that conversation
    whose `revokedBy` is not the conversation's person. **`StoppedWhy` gains `{ kind: 'revoked'; by: string }`** beside the three strings.
12. **D7.12 The last day's counts say only what is not zero**, in the order *changes to its code* (`commits`), *builds*, *versions put on
    your draft or trying-out address* (`deploys`), *new pieces added* (`resolutions`); **a spent one** is `used >= allowed`, said with its
    `resetsAt` in the person's zone (`whenOf`); a spent one with `resetsAt` null (none expected) says no time.

---

## Findings written with this plan

None new. **FE-61** (the design's §10) is in `api-findings.md` (`e2d4d4b`), approved as (b). Three asks the design would have filed were
answered in BP's plan instead (the revoke event and its token's name, `Token.revokedBy`, `Token.usage`'s `resetsAt`).

## What waits on the platform

- **BP's sittings 2, 3 and 7** (`Token.usage`; FE-11 (b) and `token.revoked`; the mock serving both): F7's sitting 4.
- **BP's sitting 6 and its Task 1 block** (`/mcp` through the edge; each client's setup word for word): F7's sitting 5.
- **BP's sitting 8** (its acceptance, Rich's clicked half): F7's sitting 6, in the same window.
- **Nothing else.** Sittings 1–3 need no platform change.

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
- **Nothing that names `/mcp` or BP's tools lands before BP's sitting 6** (sitting 5 alone draws them).

## Review Focus

1. **The key in a copy it must not be in.** After [Make it]: [Copy the prompt] copies no `mft_`; the prompt's text on screen holds none;
   `sessionStorage`, `localStorage` and every request to our server hold none; after [Done], and after a reload, no `mft_` is in the page.
   **Pinned in Task 8.**
2. **Our own work read as theirs.** A conversation token whose minted row is kept, expired or not, and every watch ever handed over, never
   appear in `…/their-agents`; a privacy answers' token neither. Only an id our store never kept appears (D7.2). **Pinned in Task 1.**
3. **A stranger, or someone taken off the app, reading another's agent.** `…/their-agents` answers `404 NOT_FOUND` to anyone our kept
   members do not name, while kept members exist (F6b's sharing rule); its answer holds no raw `detail`, no `humanMessage`, no commit
   message, no secret's name. **Pinned in Task 1.**
4. **A deploy across a set of instances, and a partial failure** (A1): three `instance.healthy` for one release and place are one act; an
   `instance.failed` then an `instance.healthy` for the same pair is *put on*, never *never answered*; an `instance.exited` (A1's sitting 5)
   is no act. **Pinned in Task 1.**
5. **An owner revoking a colleague's agent while its question waits.** The revoke ends the question (FE-52); the card goes at the re-read;
   `colleague` gets one email saying it was revoked (never *"your agent is asking something"* after it); the owner who revoked is emailed
   nothing; revoking one's own agent emails nobody. **Pinned in Tasks 6 and 7.**

---

## File Structure

```
packages/server/src/
  keeping/their-work.ts        theirWorkOf: their agents' acts from history, pure                     Task 1
  api/their-agents.ts          GET /api/apps/:projectId/their-agents, kept members alone              Task 1
  api/minted.ts                oursOn(store, projectId): every id kept as ours (exported)             Task 1
  api/progress.ts              AgentAct, TheirAgent; Happening 'agent-revoked'                        Tasks 1, 6
  app.ts                       registerTheirAgents                                                    Task 1
  keeping/{happenings,emails,words,keeper}.ts   token.revoked: the line, the maker's email, a stop   Task 6
packages/web/src/
  ours/api.ts                  theirAgents(projectId)                                                 Task 2
  router.ts  app.tsx           app-agent: /apps/:slug/agents/:tokenId                                 Task 2
  screens/agents/their-work.ts actWords, whoseAgent: pure                                             Task 2
  screens/agents/agent.tsx     an agent's page; who revoked it; the last day's counts                 Tasks 2, 5, 7
  screens/change/conversations.tsx   their agents' rows                                               Task 2
  screens/agents/at-work.ts    atWorkOf: pure                                                         Task 3
  screens/agents/at-work.tsx   AtWork: "… is working on it too", read every minute                    Task 3
  screens/change/{conversations,waiting,ask}.tsx   AtWork drawn                                       Task 3
  screens/agents/presets.ts    PRESETS, presetOf: pure                                                Task 4
  screens/agents/agents.tsx    the presets, the powers line; [Revoke] by role; the counts; the setup  Tasks 4, 5, 7, 8
  screens/agents/model.ts      Capability exported; mayRevoke, usageWords: pure                       Tasks 4, 5, 7
  screens/keeping/lines.ts     'agent-revoked' in What happened                                       Task 6
  screens/agents/tools.ts      READ_TOOLS (held to the contract by its test)                          Task 8
  screens/agents/setup.ts      setupOf, promptOf: pure                                                Task 8
  screens/agents/setup.tsx     Setup: the numbered copies in the key's card                           Task 8
  words.ts
scripts/check-together.ts      their agents' read; token.revoked's one email                          Tasks 1, 6, 9
scripts/walk/byoa-7100.ts      the walk on 7100 with a real agent                                      Task 9
docs/walkthrough.md          Throughout's An agent of their own: the design's §12                     Tasks 2, 4, 5, 8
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

- [ ] **Step 1: Tests, failing first** (`their-work.test.ts`, entries built with a small `entry(type, detail, actor)` helper; `actor` is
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
    `instance.failed` alone → `deploy-failed`; `production` → `students`; `instance.exited` → nothing; an unknown `environment` → nothing.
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
  - **`check-together.ts` gains check 9**, in-process: the keeper hears a `repository.committed`, a `build.started`, a `build.succeeded`
    and an `instance.healthy` (staging) from a token our server never kept, and one `repository.committed` from a kept conversation token;
    `GET …/their-agents` as a member answers one agent with three acts (`deployed`, `built`, `changed`), none of ours.
- [ ] **Step 2: Run them; red** (`[ "$(cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window)" = FREE ] && pnpm vitest run
  packages/server/src/keeping/their-work.test.ts packages/server/src/api/their-agents.test.ts`): `theirWorkOf` and the route do not exist.
- [ ] **Step 3: Implement.** `theirWorkOf` folds `history` in order (`historyOf` is ordered by `at`, then insertion): a `Map` per token
  of acts, a `Map` of builds by `buildId` (started → `building`; an end replaces it), a `Map` of deploys by `${releaseId} ${environment}`,
  a `Map` of questions by `pendingActionId`; every field read as `unknown` through `happenings.ts`'s `text()` pattern (copied into the
  file, as each fold there keeps its own). `oursOn` is `/minted`'s set, made a function (the minted rows but `agent`, `watchOf`, every
  `watchedOn` row **without** its expiry filter, D7.2); `/minted` keeps its own expiry filter for its answer. The route guards as
  `/minted` does (`kept`), then answers `theirWorkOf(store.historyOf(projectId), oursOn(store, projectId), new Date())`.
- [ ] **Step 4: Green; controls** — each red on its own test, then restored: `oursOn` without the watches (a watch's act appears); the
  deploy keyed by `instanceId` (three acts); the route without its guard (the stranger answered). `pnpm typecheck`, `pnpm lint`.
- [ ] **Step 5: Commit** `feat(server): their agents' work — what each agent of theirs did, read from our history, for the app's members`.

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

- [ ] **Step 1: Tests, failing first.**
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
    `asking` → `attention` *"It's asking something"* (a helper reads *"Needs an owner"*), `building` → `working`, else none and the row's
    time from `lastAt`; a revoked token (`revokedAt`) → *"… · revoked"*, an expired one → *"… · stopped working"*; **their read refused
    keeps ours listed** with *"We couldn't read what other agents have done just now."*; no agent of theirs → the list exactly as today.
  - **The agent's page**: *"What your agent 'Claude Code' has done"* / *"What Sam Helper's agent 'Claude Code' has done"*; *"It works on
    Reading responses directly, not through us. This is everything we've seen it do."*; acts newest first under *Today*, *Yesterday*, a day
    (the person's zone), each *"2:14pm · <words>"*; a revoked one *"It was revoked on 13 October."* (who did it waits for Task 5's
    `revokedBy`, **(BP)**); an expired one *"It stopped working on 13 November."*; an agent with no acts but
    listed → *"We haven't seen it do anything yet."*; an id in neither → not found; **every release a deploy names read once with
    `getRelease`**, a failed read *"a version"*, signed out the shell's; **no button on the page** (revoking stays on *Agents*) and *"Back to
    Agents"*; `machineryIn` empty.
  - ***Agents***: each of their rows gains *"What it has done"*, linked to its page; ours gain nothing.
- [ ] **Step 2: Red. Step 3: Implement** (*Conversations* gains a `platform` prop, passed by `app.tsx`; the merged list is a local union
  `{ kind: 'ours'; row: AppConversation } | { kind: 'theirs'; agent: TheirAgent; whose: Whose; token: Schemas['Token'] | null }`).
- [ ] **Step 4: Green; controls:** a commit's message drawn on the page (a fixture whose `detail` carries one: red on `machineryIn` and on
  the no-message test); their rows before ours whatever their time (red). Each restored. **Walk it** (1440, 375; their read and
  `listTokens` answered from a fixture): the row, its chip, its page, the way back.
- [ ] **Step 5: Commit** `feat(web): their agents beside ours — a row in Conversations and a page of what each has done, in our words`.

## Task 3: *"… is working on it too"* (sitting 2)

**Files:**
- Create: `packages/web/src/screens/agents/at-work.ts`, `at-work.test.ts`; `packages/web/src/screens/agents/at-work.tsx`,
  `at-work.test.tsx`
- Modify: `screens/change/{conversations,waiting,ask}.tsx` (+ `change.test.tsx`), `words.ts` (`agents.work.atWork`, `.both`)

**Interfaces:**
- Consumes: Task 2's `whoseAgent`, `agentTitle`, `ours.theirAgents`; `platform.listTokens`; `activeOf` (`screens/agents/model.ts`).
- Produces:

```ts
// screens/agents/at-work.ts — pure (D7.5)
export const AT_WORK_MS = 5 * 60_000
export function atWorkOf(agents: TheirAgent[], tokens: Schemas['Token'][], now: Date): TheirAgent[]
// at work: its token active (activeOf) and lastUsedAt within AT_WORK_MS of now, or agent.building; newest lastUsedAt first
// screens/agents/at-work.tsx
export function AtWork(props: { platform: Platform; ours: Ours; project: Schemas['Project']; me: Pick<Schemas['Me'], 'id'>;
  starting?: boolean; expire: () => void; now?: () => Date }): JSX.Element | null
// reads ours.theirAgents and platform.listTokens, then every minute while mounted; draws nothing when none is at work
```

- [ ] **Step 1: Tests, failing first.**
  - **`atWorkOf`**: `lastUsedAt` 4m59s ago → at work; 5m01s → not; never used and not building → not; building with `lastUsedAt` an hour
    ago → at work; a revoked or expired token used a minute ago → not; ours never (they are not in `theirAgents`).
  - **`AtWork`**: one at work → *"Sam Helper's agent 'Claude Code' is working on it too."* with **[See what it's done]** (a link to its
    page) and the `working` state's dot, **no duration and no elapsed count**; the reader's own → *"Your agent 'Claude Code' is working on
    it too."*; two → two lines; none → nothing drawn; `starting` (the change box) adds *"If you both change the same thing, we read its
    changes first and carry on."*; **a minute later it reads again** (fake timers) and the line goes when the agent has stopped; its reads
    refused → nothing drawn, never an error on a page that has its own work to show; unmounted → no read after.
  - **Where it is drawn**: at the top of *Conversations*; on a waiting conversation beside our holder line (`waiting.tsx`); in the change
    box (`ask.tsx`) with `starting`. **It never changes our line**: a conversation waits on our holder alone, and a person may start a
    change while their agent is at work (the press is not disabled; the test presses it).
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `AT_WORK_MS` at an hour (the 5m01s test red); the press disabled while
  one is at work (red). Each restored. **Walk it** (1440, 375).
- [ ] **Step 5: Commit** `feat(web): an agent of theirs at work is said beside ours, and never holds our line`.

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

- [ ] **Step 1: Tests, failing first.**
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
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `agent:session` added to *Build* (red); `rateLimit: 600` sent (red).
  Each restored. **Walk it** (1440, 375): the three choices, a mint with *Build*, the key.
- [ ] **Step 5: Commit** `feat(web): Agents — three preset choices, Build and try it out first, and what always comes back as a question`.

## Task 5: An owner revokes any agent on the app (FE-11 (b)) (sitting 4; BP's sitting 3 landed)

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
  tell …"* for a colleague's (red). Each restored. **Walk it** as `instructor` and as `colleague`'s fixture.
- [ ] **Step 5: Commit** `feat(web): Agents — an owner revokes any agent on the app, and its maker is told (FE-11 (b))`.

## Task 6: `token.revoked`, heard (sitting 4; BP's sitting 3 landed)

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

## Task 7: The last day's counts, and a spent quota (sitting 4; BP's sitting 2 landed)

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
    draws them under its lead.
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** `allowed` drawn (red); a zero drawn (red). Each restored.
- [ ] **Step 5: Commit** `feat(web): Agents — what each agent of theirs did in the last day, and when a spent limit lifts`.

## Task 8: *Start your agent*: which agent, the setup shown once, the prompt (sitting 5; BP's sittings 6 and 7 landed)

**Files:**
- Create: `packages/web/src/screens/agents/tools.ts`, `tools.test.ts`; `setup.ts`, `setup.test.ts`; `setup.tsx`, `setup.test.tsx`
- Modify: `screens/agents/agents.tsx` (+ `agents.test.tsx`), `words.ts` (`agents.start`), `docs/walkthrough.md` (*Throughout*: *Start
  your agent*, the design's §12)

**Interfaces:**
- Consumes: BP's Task 1 block (read at Step 0, its strings corrected here **(S5)**); `@manifest/contract/openapi.json` (in the test
  alone); `CopyButton` (`screens/preview/try-it-as.tsx`); Task 4's form.
- Produces:

```ts
// screens/agents/tools.ts (D7.7)
/** Every Manifest read tool, by its operationId, plus the two composites: BP's rule, held to the contract by tools.test.ts. */
export const READ_TOOLS: readonly string[]
// screens/agents/setup.ts — pure
export type Client = 'claude-code' | 'codex' | 'another'
/** The clients BP's Task 1 found connecting (S5); 'another' always. */
export const CLIENTS: readonly Client[]
export interface Copy { said: string; text: string; copyName: string }  // our sentence, their tool's text (mono), the copy's name
export function setupOf(client: Client, context: { origin: string; key: string }): Copy[]
export function promptOf(app: string): string
export const NAME_OF: Record<Client, string>  // 'Claude Code', 'Codex', '' (the name field's start)
// screens/agents/setup.tsx
export function Setup(props: { client: Client; origin: string; secret: string; app: string }): JSX.Element
```

- [ ] **Step 1: Tests, failing first.**
  - **`READ_TOOLS`** (`tools.test.ts`, Node, importing `@manifest/contract/openapi.json`): equals, as a set, every operation whose
    effective `security` (its own, else the document's) admits `delegatedToken` and whose method is `get`, **less `streamProjectEvents`**
    (`x-manifest-websocket`), **plus `waitForBuild` and `waitForPerson`**; never `createCommit`, `deploy` or any `DELETE`. A contract that adds
    a `GET` turns it red until the list is updated (its control: delete one name, red).
  - **`setupOf`, each client exactly as BP's block says (S5)**, `origin` `https://app.manifest.internal` and key `mft_x_y`:
    - `claude-code`: `[0]` *"Copy this into your terminal, once:"* and the block's command with the key in place of `$MANIFEST_TOKEN` (or,
      if the block keeps the key in a variable, the block's two lines: the variable's, then the command — **as the block says**);
      `[1]`, **only if the block gives a read rule**, *"So it reads without asking you each time, and asks before it changes anything:"*
      and the rule naming `READ_TOOLS` as the block spells them (`mcp__manifest__getTree` …), **never `mcp__manifest` whole**; then *"Then
      paste this into Claude Code:"* and `promptOf(app)`.
    - `codex`: *"Add this to Codex's settings:"* (the table), *"and this to your terminal's settings:"* (the key's variable), the read rule
      if any, *"Then paste this into Codex:"*; **absent from `CLIENTS`** if the block says *"not measured"*.
    - `another`: *"It reaches Manifest's tools at"* `https://app.manifest.internal/mcp`; *"and sends this with every request:"*
      `Authorization: Bearer mft_x_y`; the prompt.
    - **Every copy's address is `origin` + `/mcp`**; in mock mode `http://127.0.0.1:7105/mcp`; **the laptop's certificate in none** (Q1);
      the key in exactly the copies the block puts it in, **never in the prompt** (Review Focus 1).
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
    changed."* and draws no setup.
  - **At 375**: every copy's block wraps inside its card (`overflow-wrap: anywhere`; the walk measures no sideways scroll).
- [ ] **Step 2: Red. Step 3: Implement. Step 4: Green; controls:** the key in the prompt (red on Review Focus 1's tests); `mcp__manifest`
  whole in the rule (red); the certificate's line in a copy (red). Each restored. **Walk it** (1440, 375) against the mock with BP's
  fixtures: each client, each copy, [Done].
- [ ] **Step 5: Commit** `feat(web): Start your agent — which agent, its setup in its own words shown once, and a prompt without the key`.

## Task 9: The acceptance (sitting 6, alone; BP's sitting 8 window)

- [ ] **Step 0:** the platform's landings (BP's sittings 1–8's contract, the mock's fixtures, its Task 8 Step 4's corrected block);
  re-read `openapi.json`; restart `pnpm mock`.
- [ ] **Step 1: Against the mock and Mailpit.** `scripts/check-together.sh` and `.ts`, checks 1–10 (9: their agents' read; 10:
  `token.revoked`'s one email). **Negative controls, each red on its own check**: a kept conversation token's commit listed as theirs; an
  email to the revoker.
- [ ] **Step 2: The whole-branch review** (a fresh reviewer, the most capable model, read-only, dispatched at the sitting's start), its
  findings fixed test-first.
- [ ] **Step 3: On the real platform** (at Rich's word, in BP's sitting 8 window; our server in edge mode, said; `instructor` and
  `colleague`; the laptop's `NODE_EXTRA_CA_CERTS` set in the agent's shell by the walk's own steps, never on a screen). A walk,
  `scripts/walk/byoa-7100.ts` (built as `together-7100.ts` is, step by step, its first run its proof; `tidy` first, ORIENTATION §7 item 7):
  `make` an app (a slug never used; a real repository Rich deletes); as `instructor` on *Agents*: *Claude Code*, *Build and try it out*,
  [Make it]; **the copied command run in a scratch shell and the copied prompt given to a real Claude Code** with a small change asked;
  *Conversations* shows *"Your agent 'Claude Code'"* and *"… is working on it too"* while it works; its page says *changed*, *built*, *put
  … on your trying-out address*; it asks to let students have it (a launched app: `launch`) — the card names the version; *[Yes, once]*
  with the step-up (typed by the walk at Rich's word); it retries once and it goes through; as `colleague`, an agent of their own made;
  as `instructor`, it revoked; `colleague`'s email in Mailpit word for word; the last day's counts on its row.
- [ ] **Step 4: Rich's click, with BP's** (the design's §0 *Success*, steps 1–4).
- [ ] **Close:** the gates twice; the dated entry; this table; ORIENTATION; the roadmap. **F7 is executed only when Step 4 is done.**

---

## What this plan does not build

The design's §13, whole: anything of Phase 5; an agent thinking on a Manifest key; stopping their agent short of revoking it; their
agent's own words on any screen, and its acts in *What happened* or *Since you were last here* (but its revoke, Task 6); the rate at mint,
and quotas a person sets; revoking our own agents from *Agents*; a downloadable settings file; a prompt carrying the key. **And here:** a
table of their agents' acts (history is one, D7.1); `madeThrough.tokenId` (FE-61, (b)).

---

## What executing this plan found

### 2026-10-13 — The plan written (session `manifest-app-byoa-plan`, the BYOA planning run's BF, documents only)

Written from the design Rich approved whole (`3fe5299`), with BP's plan read at `1ae8c70` and its answers of ~20:50 and ~21:00 (the
revoke event's `tokenName`, added at BF's asking). Read for it: our server's `api/minted.ts`, `api/apps.ts` (the app's conversations),
`api/line-state.ts`, `keeping/{keeper,happenings,emails,words}.ts`, `store/keeping.ts`; the page's `screens/agents/`, `screens/change/`,
`ours/api.ts`, `router.ts`; the contract at 1.8.0 (`EventActor`, each event's detail, `Token`, `CommitSummary`); the platform's
`observability/{events,acting}.ts`, `tokens/actor.ts`, `releases/build.ts`; the mock's `script.ts` (`BY_ME`). **No code changed; no Vitest
ran.** Next: BR's review (`manifest-byoa-review`), then this plan revised to it, then Rich's approval and his choice of how it runs.
