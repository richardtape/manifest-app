# Adopting contract 1.9.0 (A1, production instances) — what moves on our side, and FE-4's overlap

*Written 2026-10-14 by `manifest-app-190`, job W4 of the second coordinated run
([`plans/2026-10-13-coordination-2.md`](../plans/2026-10-13-coordination-2.md)), coordinated by `manifest-coord3` under Rich's
decisions of 2026-10-13 (manifest `c0f969e`: answer 7 places W4; `40c0f82`, `71928a2`: FE-59 and FE-60 in A1's sitting 5;
`60ec46e`: `Incident.cause` published, decided by `manifest-coord3` under his delegation `028bb94`; `676e872`: his overnight
word). Built in the worktree `manifest-app-w4`, branch `w4-contract-190`, from our `95bc574`, against manifest `5d2fa93`
(contract **1.9.0, 76 operations**, unchanged in count from 1.8.0). Mock mode only: nothing here touches 7100. **This is the
job's Step 0**, written before any code, as the U1 adoption's was ([`2026-10-08-u1-adoption.md`](./2026-10-08-u1-adoption.md)).*

## What the platform did

A1, *production instances by audience* (manifest `docs/superpowers/plans/2026-10-03-production-instances.md`), sittings 4–6:
`163f42c` (Task 5, contract **1.9.0**), `68274fa` and its fix `cef3421` (Task 6), `59a540f` (Task 7), `1d40042` (Task 8b);
close-outs `33dd89f`, `ab82e35`, `56c0a03`. As the platform stated it at sitting 6's close, and as `openapi.json` reads:

1. **`Environment.instances`**, required: every instance the hostname reaches, oldest first (`createdAt`, then `id`).
   Production runs its audience's count (`solo` 1, `class` 2, `large_course` and `public` 3); sandbox and staging 1; `[]` before
   a deploy. **`Environment.instance` is kept as the set's FIRST**, and may be a `failed` member awaiting replacement: read
   `instances` for what serves.
2. **`InstanceSummary.serving`**: `listInstances` marks every member of the set serving.
3. **`deploy`'s answer** is one Instance: the member that failed, if any, else the set's first. A failed member fails the
   whole deploy (one Incident, on it); every member of one deploy ends in the same state, written together
   (`release.ts:1033`). `instance.healthy` and `instance.starting` re-described for a set.
4. **`instance.exited`** (new): `{ instanceId, releaseId, environmentId, environment, reason: exited|gone|unhealthy, exitCode,
   attempt, replacement: scheduled|stopped, nextInSeconds: 0|60|240|null }`, one per exit, told once. A later failed or refused
   replacement is an Incident, never a second `instance.exited`.
5. **`Incident.cause`**, required: `deploy` | `exit` | `exit_stopped`; older Incidents read `deploy`.
6. **FE-59**: `iam_registration.recorded` carries `changeRequestedFrom`. **FE-60**: `iam_registration.sent` and `.submitted`
   carry `requestedAttributes`.
7. `drawnFrom`'s comment, the package's warning and `draftIamRegistration`'s description reworded (text only; we never read
   warnings, FE-9).
8. **Fleet**: each environment's `instances` (int); `state` re-described (healthy while any member is). We never read the fleet.
9. **`listProjects`**: a project appears once its repository is made — no `500` mid-create (**FE-58 fixed**).

**The mock** (read at `5d2fa93`): a LAUNCHED `mock-app` (`MANIFEST_MOCK_LAUNCHED=1`, or the `change-with-team` stage) answers
production's set of two, `instances: [PRODUCTION_INSTANCE, …664]`, `instance` the first, `listInstances(production)` both
`serving: true`; FLEET's staging `instances: 1`; the Incident fixture `cause: 'deploy'`. It streams no `instance.exited`.

**What the platform does on an exit, read in its code** (`releases/watch.ts`, the set watcher; every 15 s,
`MANIFEST_SET_WATCH_SECONDS`): only a LAUNCHED, switched-on project's production, only members its own driver started. A
member `gone`, or `exited` (with a code), is an exit at once; one running but failing its health check is an exit after four
passes in a row (a minute). For each exit, in this order: the row `healthy → failed`; **an Incident (`cause: exit`, or
`exit_stopped` when replacing has stopped) and its `incident.opened`**; then **`instance.exited`**. Then, unless stopped, the
set is deployed again (`purpose: 'replacement'`, **naming nobody**: no actor) after 0, 60 or 240 seconds, the attempt counted
in the hour from rows. A replacement that fails is the deploy's own failure (`instance.failed` for its members, then its
Incident, `cause: deploy`, then `incident.opened`); the next pass tries again after the backoff. After three in an hour, or a
replacement refused before it started, an `exit_stopped` Incident is opened **on the member that exited** (no second
`instance.exited`), and nothing more starts until a person deploys.

**The platform's only two `captureIncident` callers** are that watcher and the deploy (`release.ts:1134`), and **the deploy
publishes `instance.failed` for every member before its Incident** (`release.ts:1113–1160`); the watcher never publishes
`instance.failed`. That order is what lets our server tell an exit's Incident from a deploy's without reading it (below).

**Measured by the platform** (A1 sitting 5's F3, through the edge on Docker): a `class` app's member `docker kill`ed under a
100 ms loop — 234 requests, every one answered by the app; `instance.exited` 4.9 s after the kill; two new members answering
6.6 s after it.

## Our readers, line by line (at `95bc574`)

| Where | What it reads | What 1.9.0 does to it | What changes |
|---|---|---|---|
| `web/src/screens/your-apps/model.ts:58` `asServed` | production's `instance`, nulled before a launch unless healthy | after a launch, `instance` may be the set's first, `failed` (exited), while the second serves | **after a launch, production's served instance is the set's first healthy member, else its first** (the platform's own rule for the fleet's `state` and the launch candidate: *"a set's first HEALTHY member"*). Every reader already goes through it except the three below |
| `model.ts:235` (the releases a card reads) | `e.instance` healthy | the first may be failed while the second serves: no version read | through `asServed` |
| `overview/overview.tsx:131`, `:188` (`handOver`'s `serving(students)`) | raw `students.instance` | as above | through `asServed` |
| `overview/students.tsx:88` (`reaches`) | raw `production.instance` | still non-null while any member is listed | unchanged (a set is never emptied by an exit); noted |
| `model.ts:13` `FACTS.failed`, `studentsFact` | a `failed` instance is *"It never answered"* | after a launch, a production `failed` member **in the set** stopped while serving: it answered for weeks | a launched production address with **no healthy member** and its first `failed` reads **"Your students can't reach it"** (attention), never *"It never answered"* |
| `preview/facts.ts:89–145` `attemptFact`, `needsIncidents` | the newest `failed` instance after the serving one is the last attempt, with its Incident | an exited member is `failed`, and is the serving one or shares its `createdAt` | **a failed member the hostname still reaches (`env.instances`) is not an attempt**: a deploy's failed members never get routes, so only an exited one is in the set |
| `trying-out/put.tsx`, `going-live/live.tsx`, `keeping/start-again.tsx` (deploy and watch one new instance) | `deploy`'s answer `state`; `newestAttempt` (the instance not listed at the press) | the answer is one member; every member of one deploy reaches the same state together | unchanged; a test pins *"healthy"* read off any new member of two |
| `keeping/start-again.tsx:406` | `production.instance.releaseId` | one release per set | unchanged |
| `server/src/platform/instances.ts:160`, `build/round.ts:430–445`, `:1356–1418` | the sandbox's `serving`, `instance` | sandbox runs one | unchanged; noted |
| `server/src/keeping/probe.ts:22` | an answer counts when routed (`x-manifest-instance`) | the header now names whichever member answered; a response the EDGE makes (every member down: `503` with checks, `502` without) carries none (`routing/caddy.ts:172–182`) | unchanged; a test pins any member's id as routed |
| `server/src/keeping/happenings.ts:63` (`incident.opened` → *a change didn't go live*) | every production Incident after launch | **an exit's Incident is not a change**: today every exit emails owners *"A change to <App> didn't go live"* and puts [Give this to your agent] on the band | FE-4's overlap, below |
| `happenings.ts:495` `changeWaitsOf` | a `recorded` `change_requested` names no side | `changeRequestedFrom` on the event (FE-59) | **m178**: `active` is UBC's to answer, `submitted` the person's |
| `happenings.ts` `changeWaitsOf`, `web/src/screens/building/asked.ts` `askedOf` | a change with the team or UBC is every stopped round's wait | `requestedAttributes` on `sent` and `submitted` (FE-60); the record had it already | **m177**: a change that does not ask for a round's detail is not that detail's request (below) |
| test fixtures (`live.test.tsx:58`, `start-again.test.tsx:70`, `switching.test.tsx:87`, `facts.test.ts:46`, `:65`, `preview.test.tsx:73`, `put.test.tsx:87`) | `Environment` without `instances`, `Incident` without `cause` | `pnpm typecheck`: 7 errors, these alone | `instances` as the set the fixture's `instance` names; `cause: 'deploy'` |

## FE-4's overlap, measured from both codes

**Our watch** (F6 Decision 8, `keeping/outage.ts`, `keeper.ts`): one look a minute at each launched app's students' address;
**down after two misses in a row** (60–120 s after a fall), told at once to every owner (*"Starting it again usually fixes it,
and you can do that from its page"*), with **[Start it again]** on the band for an owner; answering again after three answers,
told too; a fall within 30 minutes of a recovery, and its recovery, told to nobody. **And `incident.opened` on production after
launch is *"a change didn't go live"***: a line, an email to every owner, and the band's [Give this to your agent].

| Case (the platform's timings above) | What our server does today | Wrong? |
|---|---|---|
| A `class` app, one member exits; the rest serve; replaced in seconds | the address answers: no outage. **The exit's `incident.opened` → *"A change to <App> didn't go live"*** email, line and band need | **yes**: no change was made |
| A `solo` app (or every member) exits once; replaced at once (~7 s) | at most one miss: no outage. The same wrong email, line and need | **yes** |
| A member running but failing its health check | the edge routes around it; with nothing else serving, misses from the first; the platform's exit a minute in, replaced at once: **our *down* (at the second miss) and the platform's replacement land together** | told [Start it again] while the platform is starting it |
| A crash loop: exits replaced at 0, then 60 s, then 240 s | 60 s and 240 s with nothing serving: **down told, [Start it again] offered while a replacement is scheduled**; then the wrong change email for each exit | **yes**, both |
| A replacement that fails (the deploy's own failure) | its `incident.opened` → *a change didn't go live* | **yes**: nobody changed anything |
| Replacing stopped (`exit_stopped`) with nothing serving | *down* told with [Start it again]: right — the platform starts nothing more | no (and it is the moment to say it) |
| Replacing stopped while the rest still serve | the address answers: nothing | as before A1 (For Rich) |

## Decisions (ours)

1. **The platform's exit is told by nothing of its own.** No line, no email, no need for `instance.exited`: the students were
   served by the rest of the set, or a solo app's gap was seconds (under our two-miss rule), and the platform is repairing it
   (C3: a copy restarted is machinery). What a person sees is what students see: our watch's outage. *Rejected:* a line *"It
   stopped, and we started it again"* (untrue of a `class` app whose rest served; a copy is machinery); an email per exit
   (Rich's F6: nobody is emailed for a blip). **For Rich:** whether an exit replaced unnoticed should be a line.
2. **An Incident is a change that didn't go live only when it is a deploy's** — the platform's `cause: deploy` — told by the
   order the platform publishes: **a production `incident.opened` whose instance we heard `instance.failed`**; and, while the
   platform is replacing (below), **not one that names no actor** (a replacement names nobody, §26). Lines, the band's
   `change-failed` and the email all read it, from one pure rule over history. *Why not the record's `cause`:* the keeper's
   watch token is refused a `high` or `very-high` app's staging and production Incidents (`INCIDENT_LOG_CONFIDENTIAL`, S9), and
   an app that keeps students' names is `high`: for most launched apps the keeper cannot read it. **FE-62** asks that
   `incident.opened` carry `cause` (and a replacement's deploy say it is one), so the inference can go. The PAGE reads Incidents
   in the person's session and reads `cause` itself. *Rejected:* (b) the keeper reads `listIncidents` per event (low/medium
   only; `high` falls back anyway: two mechanisms); (c) wait for FE-62 (every exit keeps emailing a wrong *"a change didn't go
   live"*). **Put to `manifest-coord3` with (a) recommended, and DECIDED (a) by it under Rich's delegation, for his review**
   (manifest `67fa118`, ~02:02 PDT), which also **places FE-62 in B's Task 5** (contract 1.10.0) and lets Decisions 1, 3 and 4
   stand. **Open for Rich** (left so in `67fa118`; nothing built for it): a member stopped with replacing stopped while the rest
   of the set still serves is told to nobody, as before A1, though the app runs one copy short until it is deployed again.
3. **While the platform is replacing, our outage offers no redeploy.** *Replacing* is read from history, pure: the newest
   production `instance.exited` says `scheduled`; since it, no production `instance.healthy`, no `instance.exited` `stopped`,
   and no `incident.opened` on an instance we heard exit (the stop said on its member); and no more than **10 minutes** past
   its replacement's start (`at + nextInSeconds`; the longest backoff is 240 s and a deploy ~90 s), so a missed event never
   withholds the offer for ever. While it holds, the band's *down* line says **"We're starting it again."** in place of
   *"Starting it again usually fixes it."* and [Start it again] (or a helper's *"An owner can start it again."*).
4. **And its email waits until replacing ends.** The fall is written to history at once (the line *"Your students couldn't
   reach it"*), but its owners' email is held: told once, **with the offer**, at the first look after replacing ends while it
   is still down (stopped, or the 10 minutes passed); **told to nobody if the replacement brings it back** — its recovery too,
   as a fall within 30 minutes of a recovery already is. A person is never told the same outage twice (the emails' key
   `outage:<from>` already claims once), never told *"start it again"* while the platform does, and never left believing it is
   being repaired once it is not. *Rejected:* an email at the fall saying *"we're starting it again"* (then a second email when
   replacing stops: two emails, and new words for both); the email as today (offers the redeploy the platform is doing).
5. **After a launch, production's served instance is the set's first healthy member** (`asServed`): the platform's own rule
   for the fleet's `state`, the launch candidate and the classification floor. *Rejected:* reading `instance` (the set's first,
   which may be the exited member while the second serves: the card would say *"It never answered"* of an app every student
   is using).
6. **A launched production address with no healthy member, its first `failed`, reads "Your students can't reach it"**: after a
   launch, a `failed` member the hostname still reaches has stopped while serving (a deploy's failed members never get routes),
   and it answered before. The card's own *"…, since 10:03"* follows once our watch says when. *Rejected:* *"It never
   answered"* (untrue: it answered for weeks); *"It stopped"* (new words, and the person's question is whether students reach
   it).
7. **m178 (FE-59):** a `recorded` `change_requested` with `changeRequestedFrom: 'active'` is UBC's to answer (the team filed a
   change with them); `'submitted'` is UBC's questions, the person's; a record before 1.9.0 (no field) stays the person's, as
   before. The page's `askedOf` already reads the record's field.
8. **m177 (FE-60):** a change with the team or UBC is a round's wait only when it asks for that round's detail
   (`requestedAttributes` holds it); a change for another detail still holds the round (the platform refuses a new draft while
   one is out, `LAUNCH_RECORD_SUBMITTED`), so its chip still waits on whoever has it — but **its person is not emailed that UBC
   answered about their detail** when the answer was to another's, and the card does not name the other request as theirs.
   An event before 1.9.0 (no field) reads as before. The words, where any are needed, are written at the task and marked
   ours, for Rich.

## The tasks (test-first, each its own commit)

1. **1.9.0's shapes**: the fixtures; `asServed` by the set; the stopped address's fact; the Preview's attempt; the probe's
   routed member (Decisions 5, 6).
2. **The exit is never a change** (Decision 2): the pure rule over history, read by `linesOf`, `changeFailed` and the
   keeper's email; the mock-free cases from the platform's order of events.
3. **Replacing** (Decisions 3, 4): `replacingOf(history, now)`; the `down` need's `replacing`; the band's words; the held
   email, told at the first look after replacing ends; untold falls' recoveries told to nobody.
4. **m178 and m177** (Decisions 7, 8).
5. **`api-findings.md`**: the 1.9.0 landing (FE-58 fixed; FE-59, FE-60 landed), **FE-62**; `minors.md`: m177, m178 closed, any
   new minors.
6. A fresh review; the gates (`pnpm test` twice under FREE, typecheck, lint, format on our files); the acceptance scripts in
   mock mode under a 7105 grant; this record's *What was built*.

**Words, ours, for Rich (so far):** the band's *"We're starting it again."*; the fact *"Your students can't reach it"* (the
card's ✓ *"…, since <time>"* without its time).

**Not this job's:** the outage's [What happened?] seed (*"Manifest didn't notice it stop, so there's no record of why"*) is
untrue of an exit the platform recorded — a new minor if the review agrees; the Fleet (never read); a walk on 7100 (W5's).
