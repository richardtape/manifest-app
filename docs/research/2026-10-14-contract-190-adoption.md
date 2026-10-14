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
   **Changed by the review (Issue 3):** the set watcher also replaces a member that stopped long ago with no new
   `instance.exited` (after a person's deploy resets its count, or after its restart), so a window cannot excuse a replacement:
   **a production Incident that names nobody (`actor` strictly `null`) is never a change**, whatever the window. An event
   kept before store version 8 has no `actor` and reads as named. The cost: a person's deploy the platform finishes after its
   own restart names nobody, and its failure goes untold (FE-62 would mend it).
3. **While the platform is replacing, our outage offers no redeploy.** *Replacing* is read from history, pure: the newest
   production `instance.exited` says `scheduled`; since it, no production `instance.healthy`, no `instance.exited` `stopped`,
   and no `incident.opened` on an instance we heard exit (the stop said on its member); and no more than **10 minutes** past
   its replacement's start (`at + nextInSeconds`; the longest backoff is 240 s and a deploy ~90 s), so a missed event never
   withholds the offer for ever. **And (the review's Issue 3) a production deploy that names nobody starting**
   (`instance.provisioning`, `instance.starting`) opens it too: a replacement with no exit heard. While it holds, the band's *down* line says **"We're starting it again."** in place of
   *"Starting it again usually fixes it."* and [Start it again] (or a helper's *"An owner can start it again."*).
4. **And its email waits until replacing ends.** The fall is written to history at once (the line *"Your students couldn't
   reach it"*), but its owners' email is held: told once, **with the offer**, at the first look after replacing ends while it
   is still down (stopped, or the 10 minutes passed); **told to nobody if the replacement brings it back** — its recovery too,
   as a fall within 30 minutes of a recovery already is. A person is never told the same outage twice (the emails' key
   `outage:<from>` already claims once), never told *"start it again"* while the platform does, and never left believing it is
   being repaired once it is not. *Rejected:* an email at the fall saying *"we're starting it again"* (then a second email when
   replacing stops: two emails, and new words for both); the email as today (offers the redeploy the platform is doing).
   **Changed by the review (Issues 2 and 6):** a recovery whose fall nobody was told is no recovery for the next fall (its row
   says `untold`, and the watch forgets it), or a crash loop whose first fall the replacement healed would make the stop's fall
   `again`, told to nobody for ever; and a look that began while the platform replaced holds its miss, though the replacement
   served before the miss came back.
9. **Once the platform has stopped replacing it, the band and the email say so, never "usually fixes it"** (decided by
   `manifest-coord3` under Rich's delegation, manifest `3a94028`, on W4's question): `stoppedOf(history)` names the Incident that
   said the stop (`exit_stopped`: the exit's own when it stopped at the exit, else the one opened on the member that exited), until
   something on production is healthy, replacing starts again, or a switch-off. The `down` need carries `stopped: { incidentId }`;
   an owner is offered **[Give this to your agent]** (the production fix press, `WhatWentWrong`, with that Incident: the lead reads
   its words, or, at `high`, looks for what would stop it) and then **[Start it again]**; a helper is told who can. *Rejected:*
   keep *"Starting it again usually fixes it"* (untrue after three tries); drop the offer (a person may want it after a fix).
10. **The page reads `Incident.cause` itself** (its session reads a `high` app's Incidents): on the Preview, a member that
    stopped while it served (`exit`, `exit_stopped`) is no failed attempt, and the address's own reads *"The same version. It
    answered, then stopped."*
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

## What was built

- **`6e2cc76` — Task 1, 1.9.0's shapes on the page** (Decisions 5, 6, 10): `asServed` reads the set's answering member;
  `stoppedServing`; `releasesToRead` and the Overview's hand-over through `asServed`; the Preview's `attemptFact` passes over an
  exit's member; seven test fixtures carry `instances` and `cause`; the probe pinned for a set.
- **`2ed4a14` — Task 2, the keeper** (Decision 2): `productionSet`, `replacingOf`, `changeFailedIn` in `keeping/happenings.ts`;
  `linesOf`, the band's `change-failed` and the keeper's email read them.
- **`5716eb8` — Tasks 3, 3b and 4, and the review's fixes** (Decisions 3, 4, 7, 8, 9, and the review's): the `down` need's
  `replacing` and `stopped`; the held fall (`tellFall`), the untold recovery, the look-start hold; `store.emailedAbout`;
  `stoppedOf`; `asksFor` and `freedEmails`; `askedOf`'s `other` and the detail card's lines; the band's and the Overview's
  presses; `check-keeping.ts` in the platform's order. The code was written while a HOLD stood and held as four patches,
  applied one by one once FREE: each set of tests seen red with no patch (33: 26 of our server's, 7 of the page's), and green
  only once its patch was in (server 26 → 24 → 18 → 12 → 0 after the final expectation; page 7 → 4 → 2 → 2 → 0).
- An old card test (`screens.test.tsx`, *"an address that never answered…"*) pinned *"It never answered"* for a launched
  address with a shape the platform never sends; it now reads 1.9.0's truth (Decision 6). Task 1's own run had not included
  that file: found at Task 3's red run.

## The review

A fresh read-only review (a subagent of this session; no tests run, under the HOLD) of the three commits, the uncommitted tests
and the held patches: **2 Critical** — Task 4's patch declared `out` twice (it would not compile); a crash loop ending with
replacing stopped would never be emailed (an untold recovery made the next fall `again`). **3 Important** — a silent
replacement's failure (no `instance.exited`: after a person's deploy, or a restart) would email *"a change didn't go live"*;
`check-keeping.ts`'s check 7 sent a shape the platform never sends; an administrator's direct filing would still read as *"UBC's
identity team asked for a change"*. **7 Minor** — the look in flight (6, fixed), the words after a stop (7: put to
`manifest-coord3`, decided `3a94028`, Decision 9), the Preview's failed replacement (8: m199), two vacuous tests (9, fixed), the
m178 `since` (10, fixed), an administrator's filing names no detail (11: FE-60's note), fixtures and an import (12, fixed). Every
finding was checked in the code before it was acted on; none was argued.

## Negative controls (each broken once, its test seen red, the file restored and `cmp`-equal)

1. `tellFall`'s replacing check gone: green — the look-start hold covers it (two checks, by design); **with the look-start hold
   gone too: the five held tests red.** 2. The untold recovery kept as a recovery: Issue 2's test red. 3. The look-start hold
   gone: Issue 6's test red (a first try left it green: Prettier had split the condition, so the break never applied — seen by
   `cmp`, then applied). 4. The stop never told: the two stop tests red. 5. m177's `theirs` always true: the two freed-email tests
   red. 6. The Overview's press while replacing: green — the band draws a press only where `needWords` offers a button; **with
   `needWords`' replacing branch gone too: both replacing tests red.** 7. `askedOf`'s `other` gone: the two m177 page tests red.
   And Task 2's own (before the HOLD): the replacement's clause, the healthy that ends replacing, the stop said on its member.

## Gates

**`pnpm test` twice under FREE on `5716eb8`: 3550 tests in 118 files, both clean** (05:19:41–54 and 05:19:58–05:20:11 PDT);
`pnpm typecheck` and `pnpm lint` clean; `prettier --check` clean on every file of ours. **The acceptance in mock mode**, at
`manifest-coord3`'s *"7105 is yours"* (05:22, beside A1 sitting 8's demos): main's resting trees stopped by pid; `pnpm mock` and
`pnpm dev:mock` from the worktree at `5716eb8` on a fresh `.data`: **seeing 8/8, going-live 8/8, slice 8/8, describing 18/18,
building 12/12, together 10 + 13, keeping 8 + 12** (05:22:55–05:27:17; `check-keeping.sh`'s check 7 in the platform's order, as
the review's Issue 4 corrected it), then the mock at `drafted` with its request log and **`check-clocks.sh` 9/9** (05:27:44). Our
server's log held no `FOREIGN KEY` or `INTERNAL`. The mock streams no `instance.exited` and no registration event, so FE-4's
overlap, 3b, m177 and m178 are seen in their tests alone (W5's walk on 7100 sees a member killed). Its database is kept as
`app-w4-190-acceptance.sqlite`. Main's mock mode restored from the main checkout (05:28) and both ports handed back.

## Words, ours, for Rich

- The band, while the platform replaces: *"We're starting it again."*
- The band, once it has stopped: *"<App>: your students can't reach it, since <time>. It kept stopping, so we stopped starting it
  again."* and, to an owner, *"Give it to your agent, then start it again once it’s changed."* with [Give this to your agent] and
  [Start it again].
- The email, once it has stopped: *"Your students can't reach <App>, since <time> on <day>. It kept stopping, so we stopped
  starting it again: something in it needs changing first. From its page you can give what happened to your agent, then start it
  again once it's changed:"*
- The fact for a live address none of whose members answers: *"Your students can't reach it"*.
- The Preview's last attempt for a member that stopped while it served: *"The same version. It answered, then stopped."*
- m177's card: *"Another request is with the Manifest team"* / *"…with UBC’s identity team"*, *"This one can be asked for once
  that’s answered."*; its email: *"<App>: you can ask for the new detail now"*, *"UBC's identity team answered another request for
  <App>, not the one for the new detail "<title>" needs. You can ask for it now, from the conversation:"*, and *"The Manifest team
  handed back another request for <App>, …"*.

## For Rich

- **Open (left so in `67fa118`):** a live member that stopped, with replacing stopped, while the rest of the set still serves is told
  to nobody — as before A1 — though the app runs one copy short until it is deployed again.
- **Decided for his review:** `67fa118` (the events' order, FE-62 in B's Task 5), `3a94028` (the words after a stop), and the
  words above.

## Not built, and why

- **m198** (new): the outage fix's lead is told *"Manifest did not notice it stop"*, untrue of an exit the platform recorded
  (model-facing). **m199** (new): the Preview says a failed replacement *"Didn't start"* (FE-62's second half).
- The Fleet (never read); `InstanceSummary.serving` and the deploy's answer (nothing of ours reads them differently); a walk on
  7100 (W5's).

## Addendum: W7, owners told once when their app runs one copy short

*Written 2026-10-14 by `manifest-app-w7`, job W7 of the second coordinated run (a small follow-up of W4's), coordinated by
`manifest-coord3`. Rich's word: manifest `8e04181` (his *"Re: 3: yes"*, 07:31 PDT), on the case `67fa118` left open. Built in the
worktree `manifest-app-w7`, branch `w7-one-short`, from our `2d13b6d`; contract 1.9.0. Mock mode only. **This is the job's Step 0**,
written before any code.*

**Rich's answer, as recorded:** a production member stopped, the platform's replacing stopped, while the rest of the set still
serves — *"the app's owners are told ONCE (an email and a quiet line on the page; no band need), in new words of ours, his to read
after. … the keeper reads instance.exited replacement 'stopped' and the set still serving. Rejected: tell nobody (as before A1)."*

### Decisions (ours)

11. **The stop is the one `stoppedOf` already reads** (Decision 9): an `instance.exited` with `replacement: 'stopped'` (its own
    `exit_stopped` Incident just before it), or an Incident opened on a member heard exiting (replacing stopped after failed
    replacements). The keeper cannot read `cause` at `high` (FE-62), so no third signal. **One stop lasts until something on
    production is healthy, replacing starts again, or a switch-off** — `stoppedOf`'s own ends — and a second exit inside it (a
    `large_course` app's next member) is the same stop: never told twice. It is named by its **first** Incident and dated by
    **its member's exit** (the review's Minor 1: after failed replacements the stop is said minutes after the exit, and the app
    has run short since the exit).
12. **"The rest still serves" is our watch's own answer, never the event's.** No event says how many members are left, and a
    `solo` app's stop leaves nothing serving: at the moment the stop is heard our watch may still read *answering* from a look
    a few seconds old, so the event alone would tell a dead app it is one copy short (then W4's outage email a minute later: two
    emails, one untrue). So it is **decided by the first look begun after the stop was heard** that settles our watch: the look
    answers and our watch is answering — **told**; our watch is down **at a miss of this look's own** (two misses, or down
    already as the stop came) — **never told** as one copy short, since W4's outage path tells it (*"It kept stopping, so we
    stopped starting it again"*); one miss alone settles nothing (the next look decides); switched off (`410`) settles nothing;
    **a watch still down but answering again** (W4's three answers to recover: a restart that read *down* from history, or a
    recovery under way) settles nothing until it recovers or misses (the review's I1). A look begun before the stop was heard
    decides nothing: what it found may predate the exit; and a stop ended while the look was out (a person's deploy) is not
    decided.
13. **The decision is written to history once**, `keeping.short:<projectId>:<the stop's first Incident>`, dated by **the look
    that decided it** (the review's Minor 3: a line dated before it was written could miss *Since you were last here*), `{ from }`
    (the exit) when told and `{ from, untold: true }` when our watch was down (as W4's untold recovery is): so a restart, a replay
    or the next look never decides it again, and a stop told down is never told short after a recovery. A look skips a stop
    already decided (the review's Minor 4). **Told:** one email to
    each owner (D3's `trouble`, keyed `one-short:<from>`, claimed once), and a line in *what happened* — the history and, on the
    Overview and *Your apps*, *Since you were last here* — for every member. **No band need** (Rich: it is not an outage), so no
    press: the words offer none. A helper reads the line alone (`emailsFor`'s owners).
14. **Mock mode tells nothing** (no look: `probing` is false) and the mock streams no `instance.exited` (W4): the keeper's unit
    tests drive it with the platform's events in the platform's order. No finding: nothing here needs the mock to stream it.
    W5's walk on 7100 may meet it (a `class` app's member killed until replacing stops).

### Words proposed (ours, for Rich; C3: *copies*, never *instance*)

- The line: *"One of its copies kept stopping, so we stopped starting it again. Your students could still reach it."* (in the
  past, as a dated line stays true: the review's Minor 2; first drafted in the present, *"Running one copy short: …"*)
- The email's subject: *"<App>: running one copy short"*.
- The email's body: *"Your students can still reach <App>, but since <time> on <day> it has been running one copy short: one of its
  copies kept stopping, so we stopped starting it again. It gets every copy back the next time a version reaches your students.
  What happened is on its page:"* — *a version reaches your students*: any person's deploy to the live address starts its whole
  set again (a new version let through, or *Start it again* once it is down).

### The task (test-first, one commit)

1. `happenings.ts`: `productionSet` keeps the stop's first Incident and its time; `shortSinceOf(history)`; `keeping.short` read
   as `{ kind: 'one-short', from }` (none when `untold`); the `Happening` gains it.
2. `keeper.ts`: the look reads the stop as it begins and, after `observe`, decides it (Decision 12), writing `keeping.short` once
   and telling the owners (`tell`).
3. `emails.ts`, `keeping/words.ts`: the email. `web/src/words.ts`, `screens/keeping/lines.ts`: the line.
4. Tests first, each seen red: `happenings.test.ts` (the stop's first Incident across a second exit; its ends; the line, and
   none when untold), `keeper.test.ts` (told once with the rest serving; a `solo` app's stop told only by W4's outage email;
   one miss then an answer, told; a look begun before the stop decides nothing; a restart tells nothing again; a second exit
   inside the stop tells nothing; a helper is not emailed), `emails.test.ts` (C3, the one link, owners only),
   `lines.test.ts` (the line).
5. A fresh review; `minors.md` and `api-findings.md` if anything is found; the gates (`pnpm test` twice under FREE, typecheck,
   lint, format on our files); the acceptance scripts in mock mode under a 7105 grant; *What was built* below.

### The review (W7)

A fresh read-only review (a subagent of this session, under the HOLD: no tests run) of the held patch and the tests: **no
Critical. One Important** — **I1**: a look that answered while our watch was still *down* (a restart reading *down* from history
after the app recovered unseen, or a recovery under way as the stop came) wrote the stop `untold`, for ever: nobody told though the
rest served. Fixed: only a look that itself missed decides it down (Decision 12). **Minor**: 1, dated by the stop, not the exit
(fixed: Decision 11); 2, the words — the line in the present stays false once read later (fixed: the past), *"one copy"* untrue
when two members stop in one pass (**m200**), *"kept stopping"* untrue for a replacement refused after one exit, as W4's approved
words are (**m201**); *"It gets every copy back the next time a version reaches your students"* checked **true** against the
platform's `watch.ts` (a person's deploy starts a full set; a failed replacement keeps the set before); 3, the line dated before it
was written could miss *Since you were last here* (fixed: Decision 13; W4's fall has the same pattern: **m203**); 4, every look
re-walking history for a stop already decided (fixed); 5, `HistoryEntry`'s comment (fixed). **Tests**: the mid-look re-check, a
`410`, a replacement naming nobody ending the stop, the restart's history row and the band need were untested — each now has one;
the mock-mode test cannot be red (nothing to look at) and guards against telling at the event. **Optional, not built: m202**
(the answer counted as the rest serving could be the exited member itself, if one failing its health check is still running and
routed). **Noted for Rich, as designed:** a person's deploy that fails resets the platform's count, and its replacement (naming
nobody) ends our stop, so a later stop is a new one, told again.

### What was built (W7)

- **`05e7b04` — the one task** (Decisions 11–14, with the review's fixes): `productionSet` keeps the stop's first Incident and
  its member's exit (`stopAt`; `exited` now keeps each exit's time), and `shortSinceOf(history)`; `keeping.short` read as
  `{ kind: 'one-short', from }`, none when `untold`; the keeper's look reads the undecided stop as it begins
  (`undecidedShort`) and settles it after `observe` (`settleShort`), writing `keeping.short` once and telling every owner
  (`tell`, D3's `trouble`, keyed `one-short:<from>`); the email (`mailWords.oneShort`) and the line (`words.keeping.lines.oneShort`,
  `lineWords`). No band need: `needsOn` is untouched. The code was written while a HOLD stood and held as a patch, the tests in
  the worktree alone: **red first under FREE, 23 tests in the five files** (each failing for the missing feature), then green with
  the patch (542 in the five files).

### Negative controls (W7; each broken once, its test seen red, the file restored and `cmp`-equal)

1. I1's guard gone (any *down* settles untold): the recovering watch's test red. 2. The re-check while the look was out gone: the
person's-deploy-mid-look test red. 3. A `410` counted as answering: the switch-off test red. 4. The stop read after the look, not
as it begins: the look-begun-before test red. 5. The stop's first Incident not kept (`since =` the newest): the second-member test
red (told twice). Each red alone, the other twelve of W7's keeper tests green. The tests that say *nothing* is told (the `410`, the
mid-look deploy, mock mode) pass without the patch by their nature; 2 and 3 are their controls.

### Gates and acceptance (W7)

**`pnpm test` twice under FREE on `05e7b04`'s tree: 3576 tests in 118 files, both clean** (08:34:18–58 and 08:34:58–08:35:34
PDT); `pnpm typecheck` and `pnpm lint` clean; `prettier --check` clean on every file of ours. **The acceptance in mock mode**, at
`manifest-coord3`'s *"7105 is yours"* (08:36, beside A1 sitting 8's demos): main's resting trees stopped by pid; `pnpm mock` and
`pnpm dev:mock` from the worktree at `05e7b04` on a fresh `.data`: **seeing 8/8, going-live 8/8, slice 8/8, describing 18/18,
building 12/12, together 10 + 13, keeping 8 + 12** (08:36:49–08:41:41), then the mock at `drafted` with its request log and
**`check-clocks.sh` 9/9** (08:42:09). Our server's log held no `FOREIGN KEY` or `INTERNAL`. The mock streams no `instance.exited`,
and mock mode looks at no address, so W7 is seen in its tests alone (W5's walk on 7100 may meet it). Its database is kept as
`app-w7-one-short-acceptance.sqlite`. Main's mock mode restored from the main checkout (08:43) and both ports handed back.

### Words, ours, for Rich (W7)

- The line: *"One of its copies kept stopping, so we stopped starting it again. Your students could still reach it."*
- The email: *"<App>: running one copy short"* — *"Your students can still reach <App>, but since <time> on <day> it has been running
  one copy short: one of its copies kept stopping, so we stopped starting it again. It gets every copy back the next time a version
  reaches your students. What happened is on its page:"*

### For Rich (W7)

- The words above. **No longer open:** W4's case left open in `67fa118` (his *"Re: 3: yes"*, `8e04181`). New minors m200–m203; m200
  and m201 are words of his to weigh (two copies short; *kept stopping* after a refused replacement, as W4's approved words say).
