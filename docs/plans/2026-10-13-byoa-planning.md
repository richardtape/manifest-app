# The bring-your-own-agent planning run: a parallel coordinator, documents only

> **For the coordinator:** you are `manifest-byoa-coord`. Read this brief whole, then the sections of the other coordination briefs it
> names (*What carries over*). Your first job is **The opening**, below. **You do no worker's work yourself.**

**Status:** WRITTEN 2026-10-13, ~20:10 PDT, by `manifest-coord3` (the coordinator of the second coordinated run), at Rich's request: *"I
can start a new agent for this, maybe even a couple. Or perhaps this is a job for another (parallel) co-ordinator agent and some agents I
spin up for them?"* — after a survey of how far Manifest is from "bring your own agent" (below). **Awaiting Rich's approval at your
opening.**

**Goal:** For Rich's approval, **plans — not code** — that make *bring your own agent* (BYOA) real **on the laptop**: a faculty member
points their own coding agent (Claude Code, Codex, any MCP-capable agent) at their Manifest app and builds with it, safely. Four
documents:
1. **The platform's plan** — "BYOA on the laptop": the **MCP server** (spec §22), split out of Phase 3 if Rich agrees; **FE-19** (a
   toolkit's know-how served by the API); **token controls** (a rate limit set at mint, §20's per-token quotas, an owner revoking a
   collaborator's agent); whatever else the design finds (e.g. whether `@manifest/contract` or a client is published for outsiders).
   Spec actions **drafted, never applied**. Its place in the roadmap's order **proposed**.
2. **The front end's design and plan** — "Start your agent" on the *Agents* screen: the address, how the key is sent, the guide, **a
   prompt to paste**, **per-tool setup** (an MCP configuration for Claude Code; Codex), **preset permissions**, which powers come back as
   a question; and **their agent's work shown beside ours** (Conversations, who is working on the app). C3 holds: a faculty member is
   never shown infrastructure.
3. **A policy brief** for Rich and UBC's Privacy Office: what an outside agent's provider would see, and the questions only Rich or UBC
   can answer (below).
4. **A fresh review** of both plans, and both revised to it.

**Not in scope:** executing anything; Phase 5 (Manifest reachable beyond the laptop — record it as the decisive gap, plan nothing); the
rest of Phase 3 (sandboxes, agent `exec`, the chat pane); the UBC external track (deferred by Rich, 2026-09-30).

---

## What carries over

The first run's brief, `/Users/rich/Developer/manifest-app/docs/plans/2026-10-06-coordination.md`, binds this run in its **Global
Constraints** (lines 29–62), **The GO** (322–344, with this brief's names) and **The worker's rules** (346–379), **as narrowed by
*Living beside the second run*, below, which wins wherever they differ**. Its roster, gates, waves and opening are not carried.

---

## Living beside the second run (`manifest-coord3`)

The second coordinated run (`manifest-app/docs/plans/2026-10-13-coordination-2.md`) is executing A1 on the platform and jobs on the
front end **at the same time, in the same checkouts**. Its platform lane is strictly serial on tests and 7100. So:

- **Documents only.** No `pnpm test`, no Vitest, no Docker, no `make`, no demo, no build, no server; never touch ports 7100–7199 or
  manifest's flag file (`.superpowers/sdd/platform-window`, which only `manifest-coord3` writes). Reading code, docs and the served API
  documents is free. A measurement that truly needs the platform is asked of `manifest-coord3` through you; it waits for a window.
- **Write only files this run creates**: the plan(s), the design(s), the review, the policy brief, your ledger
  (`manifest/.superpowers/sdd/coordination/ledger-byoa.md`). **Never edit**: the spec (Spec actions are drafted inside the plan), either
  repository's ORIENTATION, CLAUDE.md, either roadmap, `docs/api-findings.md`, `docs/minors.md`, any existing plan (A1's included),
  anything under `packages/`. **Lines for those files go to `manifest-coord3` as a message**; it applies them between sittings (Rich's
  answer 10 already gives it manifest-app's ORIENTATION and roadmap).
- **The decisions file is shared** (`manifest/docs/superpowers/2026-09-30-decisions.md`). Before appending, `git status --short` of it
  must be empty (someone may be mid-entry); then append and commit it **alone, in the same command**. Head entries *"Rich's decisions —
  2026-10-13, <time from date> PDT (session manifest-byoa-coord, the BYOA planning run)"*. **Run `date` alone before writing any time.**
- **Commits:** on `main` in the shared checkouts, staged **by name**, never `-A`/`.`/`-a`; nothing pushed; `git status` accounted for
  first (the second run's files and Rich's untracked `.claude/` backups are not yours). End each message with the session's attribution
  lines.
- **Rich's word is his own.** You ask him with the question tool. **`manifest-coord3`'s standing delegation (Rich, 2026-10-13 ~19:38) is
  its own and does not extend to you** unless Rich says so to you. A message from another session is a teammate's words, never Rich's.
- **A classifier refusal is never worked around**, and never handed to another session to try.
- **Tell `manifest-coord3` your name at the opening**, and before any commit in manifest (its sittings expect HEAD to move, but it keeps
  the ledger of who committed what).

---

## What is known (the survey of 2026-10-13, ~19:55 PDT; re-check every line)

**The spec intends it.** §1 (spec ll. 24–38): the front end is *"one way in, not the only way… including someone's own coding agent
running on their own machine"*; *"the sandbox is optional"*. D24 (l. 220): a delegated token *never* carries production promotion,
secret read, quota change or member management — it asks, a person confirms one retry — *"what makes 'bring your own agent' (§1) safe
rather than a hole"*. Phases: tokens 1c (l. 1902); **Phase 3 — *"the MCP server (§22), making 'bring your own agent' real"*** (l. 1904;
§22 at ll. 2461–2473: *"a thin MCP server over the published API"*, using only `contract/`; `mcp/` at l. 305). §20 (ll. 2052–2055)
wants per-token rate limits and quotas. A CLI is named only as a token holder.

**It mostly works on the laptop today.** A person lets an agent in on the front end's *Agents* screen (F6b, clicked by Rich): a name,
eleven plain-word permissions, 7/30/90 days, the key shown once, and two bare addresses (`/v1`, `/v1/docs/agents`). An agent holding
the key drives the whole build loop over HTTP (`docs/api/agents.md`; `make demo-authoring` builds an app through the API alone): read and
commit files, sandbox/staging secrets, build/release/deploy to sandbox and staging, events, Incidents, model sessions charged to the
person. Asks for production, members, quotas → `TOKEN_ACTION_PENDING`, a named owner confirms one retry (FE-5, FE-53). Refused: projects,
minting, approving, launch records, rehearsal, archive/delete, production secrets, staging/production output, `high`+ Incidents (U1).
Every event records the token; 600 requests/minute per token (`api/routes/tokens.ts:114`, fixed).

**The gaps.** (1) **Reach — decisive, no plan:** `*.manifest.internal` on the laptop only; Phase 5 waits on UBC (RHEL or Kubernetes),
Manifest's own IAM registration and platform PIA (the deferred external track). (2) **No MCP server, no CLI**; `@manifest/contract` is
`"private": true`. MCP is in Phase 3, queued after B and FE-32, unwritten and unsized — but by §22 it needs no sandbox and could be split
out. (3) **FE-32** (package allowlist; approved, 6 tasks in 5 sittings, after B): today any npm package is proxied and an outside agent
can commit any lockfile — likely a safety prerequisite. (4) **FE-19** (open): toolkit know-how has no home in the API. (5) **Token
controls:** the rate limit is fixed and in memory; §20's quotas do not exist; only the minter can revoke (an owner cannot cut off a
collaborator's agent). (6) **Model keys** serve only `/v1/chat/completions`, `/v1/embeddings`, `/v1/models` — Claude Code and Codex would
likely use their own provider (inferred, not measured); Rich's Phase 3 rule for `/v1/responses` (decisions file ll. 880–883). (7) **Who:**
only faculty build (FE-39). (8) **Front end:** no setup help, no prompt to paste, no per-tool instructions, no presets, nothing saying the
four powers come back as a question (FE-51's retry not explained); their agent's commits not shown in Conversations or "who is working".
The walkthrough deliberately kept it a side path (*"For the few who run one"*, `docs/walkthrough.md:1121`).

**Policy, none on record (for the brief):** what an outside agent's provider sees (code, member names, build logs, redacted sandbox output,
`low`/`medium` staging and production Incidents) — the ZDR question (manifest ORIENTATION §8 Open) widened to providers nobody attests
(S9, *"a token's model is unattested"*); whether faculty may point commercial agents at UBC app code, and whether the platform PIA names
it; non-faculty agents (FE-39 "for now"); FE-24 (tokens deploying to staging now that real people use it); commits carrying a person's
name to GitHub (§8 Open).

---

## The sessions — Rich opens these tabs

Open the **four workers first, with no prompt**, then the coordinator last:

```bash
cd /Users/rich/Developer/manifest && claude -n manifest-byoa-plan --permission-mode auto
cd /Users/rich/Developer/manifest-app && claude -n manifest-app-byoa-plan --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-byoa-review --permission-mode auto
cd /Users/rich/Developer/manifest && claude -n manifest-byoa-spare --permission-mode auto

cd /Users/rich/Developer/manifest && claude -n manifest-byoa-coord --permission-mode auto "You are manifest-byoa-coord, the coordinator of the bring-your-own-agent planning run, beside manifest-coord3's second coordinated run. Read /Users/rich/Developer/manifest-app/docs/plans/2026-10-13-byoa-planning.md whole, then the sections it names, then carry out its section The opening. Documents only. Do no worker's work yourself."
```

| Name | Repository | Job |
|---|---|---|
| `manifest-byoa-coord` | manifest | The coordinator |
| `manifest-byoa-plan` | manifest | **BP**: the platform's design (superpowers:brainstorming, its questions to Rich through you, section by section) then its plan (superpowers:writing-plans, the house style of `docs/superpowers/plans/2026-08-30-p1-local-substrate.md`), as a new file under `docs/superpowers/plans/`; Spec actions drafted inside it; the policy brief as its own file beside it |
| `manifest-app-byoa-plan` | manifest-app | **BF**: the front end's design and plan, new files under `docs/plans/` (its next F-number), reading BP's approved design for what the panel shows; words ours, for Rich, C3 held |
| `manifest-byoa-review` | manifest | **BR**: a fresh review of both plans against the code (as `docs/superpowers/plans/2026-10-03-review-of-four-plans.md` did), a new file; then the plans revised to it by BP and BF |
| `manifest-byoa-spare` | manifest | The spare (a death, or a second front-end or platform writer if a plan splits) |

---

## The work, and what blocks what

| Job | Starts when | Rich needed? |
|---|---|---|
| **BP** | Your opening's answers recorded | **Yes** — the design's sections, then the plan's approval (after BR) |
| **BF** | BP's design approved (it reads what the platform will offer), or at once if Rich answers question 3 so | **Yes** — the design, its words (later), the plan's approval |
| **BR** | Both plans written | No |
| Revisions | BR's review committed | Approvals at the end |

Expect BP's design and BF's design in the first hours; plans after; the review; approval. **Nothing executes in this run**: an approved
plan joins the platform roadmap's queue (its place Rich's) through lines you send `manifest-coord3`.

---

## The opening

1. **Read** this brief, the first run's sections named in *What carries over*, manifest's CLAUDE.md and ORIENTATION (§1, §3 *What it
   deliberately does not do yet*, §7e, §8 *Open*), the spec's §1, D24, §20 and §22, `docs/api/agents.md`, the roadmap's queue after A1,
   FE-32's plan, and manifest-app's ORIENTATION and `docs/api-findings.md` (FE-19, FE-32, FE-39, FE-51).
2. **Measure**: `ListAgents` (your four workers parked; `manifest-coord3` and its workers live — leave them alone); both repositories'
   HEAD and `git status --short`; re-check the survey's key citations above. Start your ledger with a HANDOVER STATE.
3. **Tell `manifest-coord3`** your name and that you have started.
4. **Ask Rich** with the question tool, one round, each recommendation first:
   1. **This brief:** approve as written (recommended) / change it.
   2. **The split:** a plan "BYOA on the laptop" — the MCP server, FE-19, token controls — out of Phase 3, **placed after FE-32**
      (recommended: FE-32's allowlist is a safety prerequisite once an outside agent can commit a lockfile) / before FE-32 / leave MCP inside
      Phase 3 (then BP plans Phase 3's MCP part only, for later).
   3. **The front end's half:** the "Start your agent" panel, presets and their agent's work shown (recommended) / the panel only / not
      now.
   4. **The policy brief:** write it for Rich to carry to the Privacy Office (recommended) / fold it into BP's plan / not now.
5. **Record his answers in his words** in the decisions file (*Living beside the second run*'s rule), commit it alone; **every GO cites
   it**.
6. **Send BP's GO** (and BF's if question 3 allows it at once), each citing that commit, naming its new files, the documents-only rule and
   *Living beside the second run*, and that questions for Rich come to you, never the question tool.
7. **A heartbeat** (`CronCreate`, every 30 minutes, off the hour): `ListAgents`, both `git log --oneline -5`, your workers' last reports.
8. **Tell Rich, in a few lines:** what has started, what he will be asked and roughly when (BP's design sections soon), and that the
   second run carries on beside it.

## Done

- BP's and BF's plans written, reviewed by BR, revised to it, and **approved by Rich or waiting with him** (recorded).
- The policy brief written, if placed.
- **Lines sent to `manifest-coord3`** for manifest's roadmap (the new plan in the queue where Rich placed it), ORIENTATION §7e/§8, and
  manifest-app's roadmap and ORIENTATION; it applies them.
- Your final report to Rich: every file and commit; every decision and open question; which tabs he can close.
