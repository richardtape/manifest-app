# F7 — Start your agent: the design

> **ITS PLAN APPROVED BY RICH, 2026-10-13, ~21:50 PDT** (manifest `2b3dd6d`): [`2026-10-13-f7-start-your-agent.md`](./2026-10-13-f7-start-your-agent.md)
> as revised (`28e9659`), **native**; sittings 1–3 the front end's next job after the second run's W4/W5, sittings 4–7 with BP's plan;
> its one departure from this design approved with it (§3's Codex line: *"and this in the same terminal, before you start Codex:"*).
>
> **APPROVED WHOLE BY RICH, 2026-10-13, ~20:56 PDT** — every question on its recommendation, the rest as written:
> manifest's [`docs/superpowers/2026-09-30-decisions.md`](../../../manifest/docs/superpowers/2026-09-30-decisions.md), *"Rich's
> decisions — 2026-10-13, 20:56 PDT (session manifest-byoa-coord, the BYOA planning run: BF's F7 design)"* (manifest `3fe5299`).
> Drafted at `e72bc00`. Written 2026-10-13 from 20:46 PDT by `manifest-app-byoa-plan` (job BF of the bring-your-own-agent planning
> run; its brief, [`2026-10-13-byoa-planning.md`](./2026-10-13-byoa-planning.md), approved as written). **It rests on** Rich's answer 3
> of 20:15 (manifest `0b17f87`: *"All of it, after BP's design"* — the panel, preset permissions, and their agent's work shown
> beside ours) and his approval of BP's design whole at 20:31 (`c5df7db`). **What the platform will offer** is BP's approved design,
> manifest `docs/superpowers/plans/2026-10-13-byoa-on-the-laptop-design.md` (`3dfc096`, marked approved `e5a0c08`), and three things
> BP's plan (manifest `1ae8c70`, not yet reviewed by BR or approved by Rich) names at BF's asking, each quoted as *"BP's plan
> names"*. It is grounded in F6b's design and *Agents* as built (`packages/web/src/screens/agents/`, at `33b09e4`), the
> walk-through's *An agent of their own* ([`../walkthrough.md`](../walkthrough.md), l. 1121), manifest's
> `design/system/10-language.md` and `20-states.md`, and FE-5, FE-51 and FE-53.
>
> **This is the design, not the plan.** The plan, [`2026-10-13-f7-start-your-agent.md`](./2026-10-13-f7-start-your-agent.md), was
> written from it with superpowers:writing-plans, reviewed (manifest `1fa72d6`) and approved (`2b3dd6d`).

| § | Section | Status |
|---|---|---|
| 0 | What F7 is for | APPROVED (`3fe5299`) |
| 1 | C3 and the setup: the tension, settled | APPROVED — **A, their tool's language in mono, our sentences ours** |
| 2 | *Start your agent* on *Agents* | APPROVED — **both layers; *Build and try it out* first and chosen**, replacing F6b's *"nothing ticked"* |
| 3 | The setup, shown once | APPROVED as written |
| 4 | The prompt to paste | APPROVED as written |
| 5 | Their agent's work, beside ours | APPROVED — **(a), a row and a page in our words; *"working on it too"* never holds our line** |
| 6 | What BP's design makes newly showable | APPROVED as written |
| 7 | Our server | APPROVED as written |
| 8 | How we will know it works | APPROVED as written |
| 9 | What runs against the mock, and what waits for BP | APPROVED as written (its contract versions said, after A1) |
| 10 | Findings | APPROVED — **FE-61, option (b) now** (`api-findings.md`, `e2d4d4b`) |
| 11 | Words for Rich | APPROVED as written — all ours, his to change at his click |
| 12 | Departures, from the walk-through and from F6b | APPROVED as written |
| 13 | What F7 does not build | APPROVED as written |

---

## 0. What F7 is for

A faculty member who already runs a coding agent of their own — Claude Code, Codex, or another that speaks MCP — **starts it on
their app from *Agents* in a couple of minutes, without reading a guide written for developers**: they say which agent, and what it
may do; they copy one setup into their terminal and one prompt into their agent; and their agent builds through Manifest's own tools
(BP's `/mcp`). From then on **everyone on the app sees what that agent has done, beside our own agents' work**, and **an owner can
stop any agent on the app**.

**For the few who run one.** The walk-through keeps it a side path (*"For the few who run one"*, l. 1121), and so does F7: it
lives on *Agents* alone. Nothing on *Your apps*, the Overview or a conversation invites anyone to start an agent.

**Success** is Rich's click on the laptop once BP's plan has landed — **the same click as BP's §8** (*"a real Claude Code … configured
from the front end's Agents screen, asked to build a small app — watched in the front end"*), so one click proves both plans:
1. as `instructor`, on *Agents*: *Claude Code*, *Build and try it out*, [Make it]; the setup into his terminal, the prompt into
   Claude Code, with a small change asked for after it;
2. Claude Code changes the code, builds it and puts it on the trying-out address; *Conversations* lists *"Your agent 'Claude
   Code'"* beside our conversations, and its page says what it did, in our words; while it works, *"… is working on it too"*;
3. asked to let students have it, it asks: F6b's card on *Agents* names the version; *[Yes, once]*; it tries once more and it
   goes through;
4. as the owner, **revoking `colleague`'s own agent** on the same app; `colleague` is emailed who did it.

**What F7 assumes** (correct any): the agent runs on the same laptop as the platform (BP §7: reach is Phase 5's, not planned); the
person is faculty (FE-39, unchanged); the agent thinks with its own provider (BP §5.2 (a)); every word a faculty member reads is
ours, for Rich, and C3 holds.

---

## 1. C3 and the setup: the tension, settled

**The tension.** An agent the platform did not write needs four things in the platform's own language: an address (`/mcp`), a way
to send the key (`Authorization: Bearer mft_…`), the key, and on this laptop the laptop's certificate (BP §5.4). C3 says a faculty
member is never shown infrastructure. Four ways to meet both:

**A. Their tool's own language, in mono, only once they ask for it — RECOMMENDED.**
- **Our sentences stay ours**: *"Copy this into your terminal, once."*, *"Then paste this into Claude Code."* Our words never say
  *MCP*, *server*, *endpoint*, *header*, *bearer*, *token*, *config* or *environment variable*.
- **What they copy is in their tool's own form** — Claude Code's command, Codex's settings table, exactly as BP's Task 1 measures
  them — in mono, with [Copy], **never explained**. It is the tool's language, not the platform's: a person who runs Claude Code
  already types commands like it. Hostnames are allowed in mono (C3, ORIENTATION §3), and our C3 check (`machineryIn`) already
  reads a screen with its mono removed.
- **Shown once, only after [Make it]**, inside the card that shows the key: someone who opens *Agents* and never starts an agent
  sees none of it.
- **The laptop's certificate is never on the screen.** It is a path on Rich's machine, true only on the laptop, gone at Phase 5's
  public certificate (BP §5.4's divergence). It belongs to the laptop's own setup — BP's agents guide and our plan's click steps —
  never to a faculty member's.
- *For:* the few get exactly what their tool takes; the product's own voice is unchanged; C3's purpose (no platform machinery in
  the product's story) holds. *Against:* a block of mono a person must trust and copy; we cannot make a terminal friendlier.

**B. One prompt that sets the agent up itself**, the key inside it. *Rejected:* the key enters the model's context, which BP's §1
chose `/mcp` to prevent — a model can echo it into a log or a commit.

**C. A settings file to download** (`.mcp.json`, `config.toml`), the key in it. *Rejected:* a key on disk in *Downloads* or the
app's folder is one commit from GitHub (BP §5.1's scanner is a safety net, not a guarantee), and placing the file is a terminal job
anyway.

**D. Today's two addresses and the platform's guide** (F6b's *How an agent uses it*). *Rejected:* the person reads a guide written
for developers to do what the brief asks us to do for them. **Kept** inside A, for *Another agent* that cannot use tools (§3).

**Question 1** (for Rich): A (recommended) / B / C / D. *Cost of changing course:* A → D is deleting the setup's blocks; nothing
else depends on them.

---

## 2. *Start your agent* on *Agents*

*Agents* keeps its order (F6b §4, as built): the questions, *Our agents*, *Your agents*, then the section that lets one in. **That
section becomes *Start your agent***, with one line under its heading: *"For an agent you run yourself, such as Claude Code or
Codex."* It is one short form, then the setup (§3).

**2a. Which agent.** A choice of three: **Claude Code** · **Codex** · **Another agent**. It picks the setup §3 shows and fills
*What do you call it?* with the agent's name (*"Claude Code"*, *"Codex"*; empty for another), which the person may change (1–64
characters, as built). **A choice is offered only for a client BP's Task 1 found connecting** (its README's *"For the front end —
word for word"* block, BP's plan names); one it did not measure is not offered, and *Another agent* stays.

**2b. What it may do — preset permissions, in two layers (Question 2).** *"Preset permissions"* means two different things, and F7
offers both:
- **Layer 1, what the key may do on Manifest** (the capabilities at mint, Manifest's own control). Three choices, the first chosen:
  - ***Build and try it out*** — *"It may read the app, change its code, build it, make a version, put a version on the draft or
    trying-out address, and read what it printed."* (`project:read`, `source:write`, `build:create`, `release:create`,
    `release:deploy`, `output:read`; FE-32's `resolveDependencies` under whatever capability FE-32's plan gives it, expected
    `source:write`.)
  - ***Only look at it*** — *"It may read the app and what it printed."* (`project:read`, `output:read`.)
  - ***Choose for yourself*** — the eleven boxes, as built, nothing ticked.
  - **Left out of *Build and try it out*, each on purpose:** *use AI on your allowance* (`agent:session`: an outside agent thinks
    with its own provider, BP §5.2 (a), and this spends the person's own month); *set its secrets* (`secret:write`: a value is
    theirs to give); *change its settings* (`project:write`); *draft its launch records* and *ask for a Manifest administrator's
    sign-off* (`launch:draft`, `approval:request`: going live is the person's own, *"Ours never asks"*, l. 1151). Each is one box
    away under *Choose for yourself*.
  - **This replaces F6b's ruling *"nothing ticked"*** (sitting 5, approved in the backlog), which is why it is Rich's question.
- **Layer 2, what the agent's own tool asks the person before doing** (the client's permission settings, which BP's tool hints
  serve: every read `readOnlyHint`, every `DELETE` `destructiveHint`). **If Task 1 finds the client asks before every Manifest tool
  and takes a rule to let some run unasked**, the setup (§3) gains one more copy, *"So it reads without asking you each time, and
  asks before it changes anything:"* — the client's rule naming the read tools (`mcp__manifest__getTree` …, as Task 1 spells them).
  **The read tools are derived from the contract we build against** (`@manifest/contract/openapi.json`: every operation whose
  security admits a delegated token and whose method is `GET`, **less the event stream** (`streamProjectEvents`, a WebSocket and no
  tool), plus `waitForBuild` and `waitForPerson`; BP's rule, its plan's Decision 10), held by a test, so the list grows with the
  contract. **Never `mcp__manifest` whole**, which would allow every write. Not found
  measurable, Layer 2 is left out and nothing else changes.

**2c. How long.** 7, 30 or 90 days, 30 chosen (as built).

**2d. Which powers come back as a question** — the rule explained at the moment it bites (`10-language.md`), one line above
[Make it]: ***"Whatever you choose, it never lets your students have a new version, or changes who's on Reading responses, by
itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours."*** D24's other two
(`secret:read`, `quota:set`) are not named: no operation raises them today (FE-5's note), and a sentence about what never happens
is noise. **FE-51's retry** is explained twice where it bites: to the person by F6b's card (*"Yes lets it try that one request
once."*, unchanged), and to the agent by the prompt (§4).

**2e. [Make it].** `mintToken` with the name, the preset's capabilities and the days — **no `rateLimit`** (§6b) — then
`POST /api/apps/:projectId/agents` hands our server its id, name and expiry, exactly as built (never the key). The key is then in
the page's state alone, shown once (§3), as F6b's Review Focus 4 holds today.

*Rejected:* a step-by-step wizard (three short fields need no pages); a separate *Start your agent* page outside *Agents* (one place
for every agent with access, F6b §4); asking which agent *after* the key is made (the name field is filled from it).

---

## 3. The setup, shown once

After [Make it], the card F6b shows (*"Made. Give your agent this key:"*, the key in mono, [Copy], *"This is the only time we can
show it. Keep it somewhere safe."*) **gains the setup for the agent chosen**, numbered:

**Claude Code**
1. *"Copy this into your terminal, once:"* — BP's Task 1 command, word for word, the key in it (BP's belief, unmeasured: `claude mcp
   add --transport http manifest https://app.manifest.internal/mcp --header "Authorization: Bearer mft_…"`). [Copy the command].
2. *(Layer 2, if Task 1 found one)* *"So it reads without asking you each time, and asks before it changes anything:"* — the
   client's rule. [Copy].
3. *"Then paste this into Claude Code:"* — the prompt (§4). [Copy the prompt].

**Codex** — the same three, in Codex's form (BP's belief: a `[mcp_servers.manifest]` table with `url` and `bearer_token_env_var`,
and the key in that variable): *"Add this to Codex's settings:"*, *"and this to your terminal's settings:"*, *"Then paste this into
Codex:"*.

**Another agent**
1. *"It reaches Manifest's tools at"* `https://app.manifest.internal/mcp` *"and sends this with every request:"* `Authorization:
   Bearer mft_…` (each in mono, [Copy]).
2. The prompt.
3. Inside *"If it can't use Manifest's tools"* (F6b's disclosure, kept): today's two addresses, `…/v1` and `…/v1/docs/agents`, as
   Rich ruled at F6b sitting 5 (*"two addresses, not a link"*).

**The rules every setup keeps** (each held by a test):
- **The address is the page's own origin's** (`location.origin` + `/mcp`; BP: *"`/mcp` on the origin the API is on"*, declared in
  the contract's `x-manifest-alongside`, BP's plan names). In mock mode it reads `http://127.0.0.1:7105/mcp`, where nothing
  answers: mock mode is ours, and its banner already says so.
- **The key is in the setup and nowhere else**: never in the prompt, never stored, never sent to our server (the no-credential
  scan, as built). [Done] forgets it, as built.
- **Task 1's form is chosen to keep the key out of the app's folder** (Claude Code's default *local* scope, never `--scope project`'s
  `.mcp.json`, which lives in the code), **and out of the shell's history where the client allows** (a key typed inline lands in
  `~/.zsh_history`). That is BP's measurement to weigh; our copy quotes whatever its block says, and §8's test holds us to it.
- **At 375 pixels** every block wraps inside its card (no sideways scroll); what [Copy] copies is exact.
- **A refused mint** says what it says today (*"We couldn't make it just now. Nothing has changed."*), and no setup is shown.

---

## 4. The prompt to paste

**Its words** (ours, for Rich; in the person's own voice, because they paste it as theirs — *we* is ours, and this is not ours to
say):

> *I'd like your help with my app "Reading responses" on Manifest, using the Manifest tools. Read Manifest's guide for agents before
> you change anything. Some things come back to me as a question first, such as letting my students have a new version: tell me
> what you asked, wait for my answer, and if I say yes, send exactly the same request once more. Never put a key, or your Manifest
> settings, in the app's code. What I'd like:*

**Its rules:**
- **No key and no id.** BP's instructions tell the agent that `listProjects` finds its one project (BP's answer 6), so the app is
  named by its name alone.
- **No machinery**: `machineryIn` holds the prompt **including** its mono, since the person reads every word of it. *Guide for
  agents* is the platform's own name for it; *blueprint*, *knowledge pack*, *sandbox* and *staging* are left to the guide and to
  BP's `instructions`, which the agent reads first.
- **FE-51's retry, for the agent**: *"send exactly the same request once more"* — the platform matches the method, path and body
  from the same token, whatever its key (FE-51 (a), landed), and BP's `waitForPerson` waits for the answer.
- **It ends open** (*"What I'd like:"*) so the person types their ask after it.
- **The app's name is the only thing in it that varies**; a name with a quotation mark in it is quoted as the person typed it.

*Rejected:* MCP prompts (BP §2: *"the paste prompt is BF's"*, and not every client shows them); a longer prompt carrying the guide's
rules (the guide is the platform's, versioned with it; a copy here drifts).

---

## 5. Their agent's work, beside ours

**5a. What we know of it, and how.** Every event since the faculty-ready Task 10 says who acted (`EventFrame.actor`), and when a
person's agent acted, **which token** (`actor.token: { id, name }`); the platform's acting context follows a request into a build's
end and a deploy's health (`observability/acting.ts`), so a build started or a version put out by their agent carries its token.
**Our keeper already keeps every event with its actor** (store version 8, `history.actor`). Ours are told from theirs **by the ids
our server keeps** (F6b D5): a conversation's, the watch's, the privacy answers'. So **an agent of theirs is any token in the app's
history that is not one of ours** — one let in on our page, the console's, or one made over the API. No new read of the platform
is needed. **The honest limit:** history holds what our watch heard; a gap while the watch was down (refused, switched off, past
the stream's 50-event replay, FE-7) is a gap, so the page says *"everything we've seen it do"* and no more.

**5b. Its acts, in our words** (from history; any other type is not shown, as `happenings.ts` treats an unknown one):

| From | Said |
|---|---|
| `repository.committed` | *"Changed its code."* |
| `build.started`, then no end | *"Building it now."* (working) |
| `build.succeeded` / `build.failed` | *"Built it."* / *"Tried to build it. It didn't build."* |
| `instance.healthy` (draft or trying-out), once per version and place | *"Put the version from 3 October, 2:10pm on your trying-out address."* |
| `instance.failed` (the same) | *"Tried to put the version from … on your draft address. It never answered."* |
| `app_secret.set` / `app_secret.cleared` | *"Set one of its secrets for your trying-out address."* / *"Took one of its secrets away …"* |
| `pending_action.created`, then its answer | F6b's *"asked to …"* words (FE-5 (a)), then *"Alex said yes."* · *"Alex said no."* · *"It stopped waiting."* |
| `repository.secret_refused` | *"Tried to put a key in the app's code. Manifest stopped it, and nothing was saved."* |
| `agent_session.started` | *"Started using AI on your allowance."* |

**Never its own words**: a commit's message is the agent's, and may say *"bump express in package.json"* to a colleague who never ran
an agent (C3). The maker reads their agent's words in their own terminal.

**5c. *Conversations*.** The app's list (F6b §3, everyone's, newest first) **gains a row per agent of theirs that has acted**, placed
by its latest act among ours by theirs: *"Sam · Their agent 'Claude Code'"*, or *"Rich (you) · Your agent 'Claude Code'"*; *"An agent
'Claude Code'"* where the maker is no member we can name (m129's rule). Its chip is one of the five states, or none:
- **needs you** — one of its questions waits (*"It's asking something"*, linking to *Agents*; *"Needs an owner"* to a helper);
- **working** — a build it started has no end yet, or its key was used in the last five minutes (§5e);
- **none** — quiet: the row's time says when it last did something. A revoked or expired agent's row stays, as a removed member's
  conversations stay readable (*"… · revoked"*, *"… · stopped working"*).

**5d. Its page**, `/apps/:slug/agents/:tokenId`, linked from its row here and from its row on *Agents* (*"What it has done"*):
- *"What Sam's agent 'Claude Code' has done"* (*"What your agent …"* for its maker);
- *"It works on Reading responses directly, not through us. This is everything we've seen it do."*;
- after BP lands, the last day's counts (§6c);
- its acts, newest first, grouped by day (*Today*, *Yesterday*, *Friday 10 October*), each *"2:14pm · Put the version from …"*;
- read-only, for every member (F6b D3's *see all*); nothing to press here — revoking stays on *Agents*, one place.

**5e. Who is working on it.** Where our line says who holds the app (*"Sam is working on it: Add a word count."* [See it], F6b §3),
and at the top of *Conversations*, **an agent of theirs at work is said beside ours**: ***"Sam's agent 'Claude Code' is working on it
too."*** [See what it's done].
- **At work** means its key was used in the last five minutes (`Token.lastUsedAt`, read in the person's session with `listTokens`;
  the platform stamps it at most once a minute, `tokens/actor.ts`'s `TOUCH_INTERVAL_MS`), or a build it started has no end in
  history. **Working**, with no duration: we cannot know one, and `10-language.md` says *a real duration or none*.
- **Where a person starts a change while one is at work**, one more line, the rule at the moment it bites: *"If you both change the
  same thing, we read its changes first and carry on."* — which is what our round already does (F3's Decision 7: a `SOURCE_CONFLICT`
  reads the tree again; after three, *needs you*: *"Someone else changed the app while we worked. Nothing of yours is lost."*).
- **It never holds our line, and ours never waits for it.** We cannot hold their agent, and a guess at when it has finished would
  stall a person's change behind a machine that may have stopped an hour ago. *Rejected:* their agent holding the line for a window
  after its last act.

**5f. Not shown elsewhere.** F6's *What happened* and *Since you were last here* keep their own happenings (an agent's question is
already there, F6b); its many small acts would drown them. Its page holds them.

**Question 3** (for Rich): (a) the row, its page in our words and never its own, and *"working on it too"* that never holds our line
(recommended) / (b) the same, with its commit messages quoted on its page as its own words / (c) only *"working on it too"*, no row
and no page.

---

## 6. What BP's design makes newly showable

**6a. An owner stops any agent on the app (FE-11 (b), Rich's answer 2 of `c5df7db`).**
- **On *Agents***, an owner sees **[Revoke] on every agent of theirs**, a colleague's too; a helper on their own alone. The line
  under another's that a helper reads changes, because the old one becomes untrue: *"Only Sam, or an owner, can revoke it."* (and
  *"Only an owner, or the person who made it, can revoke it."* where we cannot name its maker). The confirm, for a colleague's: *"Revoke
  Sam's agent 'Claude Code'? It stops working at once, and that can't be undone. We'll tell Sam."*
- **Our own stay unrevocable here**: they end with their conversation, or with the app (F6b §4). The platform now lets an owner
  revoke one elsewhere (the console, the API): a round whose key is revoked stops as a round stopped from outside does today
  (F6's m69 family), and with BP's event it names who: *"Your change to Reading responses stopped because Alex revoked the agent
  working on it."*
- **The colleague is told.** BP's plan names a new event, **`token.revoked { tokenId, mintedBy, revokedBy }`**, published only by
  `revokeToken` (a removal's revokes stay `member.removed`'s, an archive's `project.archived`'s). Our keeper hears it and, when the
  revoker is not the maker, **emails the maker once**: *"Alex revoked your agent 'Claude Code' on Reading responses. It can't do
  anything on Reading responses now. You can let another in on Agents:"* and the link. An administrator who is no member is named
  as Q10 names one (*"Operator One, a Manifest administrator, revoked …, and said: '…'"*). F6's *What happened* gains the line
  *"Alex revoked Sam's agent 'Claude Code'."*
- **`Token.revokedBy`** (BP's plan names it, stamped by every revoke path) is read only on the agent's page (*"Alex revoked it on
  13 October."*); *Agents* lists the active alone, as built.

> *Annotated 2026-10-13, after BR's review (manifest `1fa72d6`, BF-M4), not rewritten:* `token.revoked` carries **four** fields, `{ tokenId,
> tokenName, mintedBy, revokedBy }` — BP added `tokenName` at BF's asking (its plan's Decision 8), so our keeper names the agent in its email
> with no fallback — and is published by **every** `revokeToken`, the minter's own included. The plan's *What the contract says* has it
> (`2026-10-13-f7-start-your-agent.md`).

**6b. The rate: neither set nor shown.** BP's §3a lets a person set requests a minute at mint (absent, the maximum of 600). A
faculty member cannot act on requests a minute (`10-language.md`, *Numbers*), the quotas (6c) bound what is shared, and BP confirms
nothing is gained by sending one (its answer 3). *Rejected:* a *"how fast"* choice at mint; the rate on the row. *Cost of changing
course:* one field in the mint, if Rich ever wants one.

**6c. The last day's counts, and a spent quota.** BP's plan names **`Token.usage`**: per counted act (`builds`, `deploys`,
`commits`, `resolutions`), `used`, `allowed` and `resetsAt` (when the oldest counted act leaves the rolling 24 hours).
- **On each agent-of-theirs row and its page**, the counts that are not zero, in our words: *"In the last day: 40 changes to its
  code, 6 builds, 3 versions put on your draft or trying-out address."* Nothing when all are zero (the row's *Last used …* stays).
  Never *"40 of 500"*: a ceiling nobody reaches by hand is noise until it bites.
- **A spent one**, when `used` reaches `allowed`: *"It has built it as many times as Manifest allows an agent in a day. It can build
  again from 4:12pm."* — a fact, with no state chip: nobody can act on it but the clock, and the person's own session is never
  counted (§20). The other three in the same shape; a resolution is *"…added as many new pieces to the app as …"*.
- **The agent learns it from its own refusal** (`429 TOKEN_QUOTA_EXHAUSTED`, its `limit` naming the same facts) and tells its person.

---

## 7. Our server

Small, because the page makes every platform call in the person's session (F6b D5's approach A) and the keeper already keeps what
§5 reads.
- **`GET /api/apps/:projectId/their-agents`**: for a kept member of the app (F6b D3's `mayRead`; a stranger `404`), each token in
  the app's history that is not ours — its id, its name, its maker's name as the event gave it, its latest act, whether a build of
  its is running, and its acts typed as §5b's (`changed`, `built`, `build-failed`, `deployed` with the release and the place, …),
  never an event's raw detail and never a secret. A pure fold over history (`theirWorkOf`), beside `happenings.ts`.
- **The keeper hears `token.revoked`** (once BP lands): the maker's email (§6a), once, unless they revoked it themselves; the
  happening for *What happened*; a round of ours whose key it names stops with its words.
- **Nothing new is stored**: no table, no store version. *Rejected:* a table of their agents' acts (history is already one);
  proxying `listTokens` (a person's session read, the page's).

---

## 8. How we will know it works

- **Pure:** each preset's capabilities, every one within the eleven a person may mint and none of D24's four; the setup's text per
  client from the origin and a key, exactly BP's Task 1 block; the prompt free of the key and of machinery words, mono included; the
  read tools derived from the contract document by BP's rule, with every `GET` a token may call but the event stream; `theirWorkOf` (ours left out by
  kept id; a deploy once per version and place across a set of instances, A1's; an unknown type skipped); *at work* from
  `lastUsedAt`; the usage words.
- **Our server:** the route's guard (a stranger `404`), no secret and no raw detail in its answer (the no-credential scan);
  `token.revoked` emailing once, never the revoker themselves.
- **Screens, against recording fakes** (what was sent, never what the mock answered): the mint sends no `rateLimit` and exactly the
  preset; the key shown once and kept nowhere; [Revoke] for an owner on a colleague's agent, and the helper's line; the
  *Conversations* row and chip; the agent's page; *"working on it too"*.
- **Mock mode** (`check-together.sh` and the walk at 375 and 1440): the mock's events are all its one person's (`BY_ME`, no token),
  so their agent's work is shown from a history our test platform seeds, and the setup's address reads 7105's; the walk copies the
  prompt and the command and checks them.
- **On 7100, after BP lands:** a real Claude Code (and Codex if Task 1 found it connects) configured from *Agents* and watched in
  *Conversations*, then **Rich's click** (§0), with BP's.

---

## 9. What runs against the mock, and what waits for BP

| Part | Against the mock, on the contract on `main` at its sitting's Step 0 (1.8.0 when written; **1.9.0 or later** once A1's sitting 4 is adopted) | Needs BP's plan landed (contract ~1.12.0: A1 1.9.0, B 1.10.0, FE-32 1.11.0, then BP) |
|---|---|---|
| Their agent's work (§5): the route, the row, its page, *"working on it too"* | **Yes** — agents act over `/v1` today, and history has their tokens | — |
| The presets and the powers line (§2b Layer 1, §2d) | **Yes** — true of today's mint | — |
| The setup and the prompt (§2a, §2b Layer 2, §3, §4) | Built, **not landed until BP lands**: it names `/mcp` and BP's tools, and shown before they exist it is untrue | BP's Task 1 block (word for word), `/mcp` served |
| FE-11 (b)'s [Revoke], `token.revoked`'s email, `revokedBy` (§6a) | — | Yes |
| `Token.usage` (§6c) | — | Yes |
| The walk on 7100 and Rich's click | — | Yes, with BP's acceptance |

---

## 10. Findings

**FE-61 — a commit names its agent by the token's name, not its id** (in `../api-findings.md` since `e2d4d4b`, applied by `manifest-coord3`; **approved by Rich as (b) now**, `3fe5299`).
- **Screen and moment:** an agent's page (§5d) and *Conversations*' row: which agent changed the code.
- **What we would call:** `listCommits`, whose `CommitSummary.madeThrough` is `{ kind: 'agent', name, tokenName }`.
- **What is missing:** the token's **id**. A name is free text a person could copy (F6b D5 rejected telling agents apart by it), so
  a commit cannot be tied to one agent, ours or theirs, outside the history our watch heard.
- **Why it matters:** little today — §5 reads history, where `actor.token.id` is exact. It matters for a gap: commits made while
  our watch was down are missing from the agent's page, and `listCommits` could fill them only by id.
- **Options:** (a) `madeThrough.tokenId` beside `tokenName`, additive; (b) leave it, and the page says *"everything we've seen it
  do"*, as §5a does.
- **When:** any platform sitting; **nothing of F7 waits on it.** Our recommendation: (b) now, (a) if the platform touches
  `CommitSummary` anyway.

*Not findings* (BP's plan names each, at BF's asking, ~20:50): the revoke event and who revoked (§6a); when a spent quota lifts
(§6c); each client's setup word for word (§3).

---

## 11. Words for Rich

*All ours, proposed; each his to change at his click.*

| Where | Words |
|---|---|
| The section | *"Start your agent"* · *"For an agent you run yourself, such as Claude Code or Codex."* · *"Claude Code"* · *"Codex"* · *"Another agent"* |
| What it may do | *"Build and try it out"* · *"It may read the app, change its code, build it, make a version, put a version on the draft or trying-out address, and read what it printed."* · *"Only look at it"* · *"It may read the app and what it printed."* · *"Choose for yourself"* |
| The powers | *"Whatever you choose, it never lets your students have a new version, or changes who's on <App>, by itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours."* |
| The setup | *"Copy this into your terminal, once:"* · *"So it reads without asking you each time, and asks before it changes anything:"* · *"Then paste this into Claude Code:"* · *"Add this to Codex's settings:"* · *"and this to your terminal's settings:"* · *"It reaches Manifest's tools at"* · *"and sends this with every request:"* · *"If it can't use Manifest's tools"* · *"Copy the command"* · *"Copy the prompt"* |
| The prompt | §4, whole |
| Their work | *"<Name> · Their agent '<name>'"* · *"<Name> (you) · Your agent '<name>'"* · *"It's asking something"* · *"Needs an owner"* · *"… · revoked"* · *"… · stopped working"* · *"What <Name>'s agent '<name>' has done"* · *"It works on <App> directly, not through us. This is everything we've seen it do."* · §5b's acts · *"<Name>'s agent '<name>' is working on it too."* · *"See what it's done"* · *"If you both change the same thing, we read its changes first and carry on."* |
| Revoking | *"Only <Name>, or an owner, can revoke it."* · *"Only an owner, or the person who made it, can revoke it."* · *"Revoke <Name>'s agent '<name>'? It stops working at once, and that can't be undone. We'll tell <Name>."* · the email (§6a) · *"<Revoker> revoked <Name>'s agent '<name>'."* · *"<Revoker> revoked it on <day>."* · *"Your change to <App> stopped because <Revoker> revoked the agent working on it."* |
| The last day | *"In the last day: 40 changes to its code, 6 builds, 3 versions put on your draft or trying-out address."* · *"It has built it as many times as Manifest allows an agent in a day. It can build again from <time>."* (and its three siblings) |

---

## 12. Departures, from the walk-through and from F6b

To carry into [`../walkthrough.md`](../walkthrough.md)'s *An agent of their own* with the plan:
- ***Theirs, minted on this screen*** becomes ***Start your agent***: which agent, three preset choices, the setup for that agent and
  a prompt to paste — replacing F6b's *"nothing ticked"* (Question 2) and widening *How an agent uses it* (Rich's *"two addresses,
  not a link"* kept for *Another agent*).
- ***Only the person who made a token may revoke it*** becomes ***its maker, or an owner*** (FE-11 (b)), and the maker is emailed.
- **Their agent's work is shown** in *Conversations* and on its own page, and *"working on it too"* beside our line; the walk-through
  had their agent only in its questions.

---

## 13. What F7 does not build

- **Anything of Phase 5** — reach beyond the laptop, a public certificate, MCP's own sign-in over CWL (BP §7): every agent here runs on
  the laptop.
- **An agent thinking on a Manifest key** (BP §5.2 (a)): the setup configures Manifest's tools, never the agent's model.
- **Stopping their agent mid-task** short of revoking it, or pausing it (BP §3c's (c), rejected there).
- **Their agent's own words** on any screen (§5b), and its acts in *What happened* or *Since you were last here* (§5f).
- **The rate at mint** (§6b), and per-agent quotas set by a person (BP §8: not built).
- **Revoking our own agents** from *Agents* (F6b §4, unchanged).
- **A downloadable settings file** and **a prompt carrying the key** (§1's C and B).

---

## Questions for Rich

*Each with its options, our recommendation first. The rest of the design, as written, is for his approval with them.*

1. **C3 and the setup (§1):** **A — their tool's own language, in mono, only once they ask for it; our sentences stay ours; the
   laptop's certificate never on the screen (recommended)** / B — one prompt that sets the agent up, the key inside it / C — a
   settings file to download / D — today's two addresses and the guide.
2. **Preset permissions (§2b):** **both layers — Manifest's three choices with *Build and try it out* first and chosen, and the
   agent's own "reads without asking" rule when Task 1 finds one (recommended)** / Manifest's choices only / the agent's rule only,
   the eleven boxes as built / neither, as built.
3. **Their agent's work (§5):** **a row in *Conversations* and its own page in our words, never its own; *"working on it too"*, never
   holding our line (recommended)** / the same, with its commit messages quoted as its own words / only *"working on it too"*.
4. **The rest, as written** (§0, §3, §4, §6–§13): approve as written (recommended) / approve with changes / hold it.
