# pi in a Closed Room: the Spike, and What Follows

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to carry out the spike task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. It is a spike: throwaway code that answers questions. Stop at its end. What follows it needs a design of its own.

**Part A and Task 7 approved by Rich, 2026-12-23. Part B waits for `mani-pi`, and for his yes to its cost.** Written by `mani-split`, and read by a fresh reviewer. Nothing here has been run yet. It is Step 3 of [the swappable builders design](./2026-12-23-swappable-builders-design.md), after [pi on this laptop](./2026-12-23-pi-on-this-laptop.md). It replaces the draft of that morning.

**Goal:** Learn whether pi can build an instructor's app in a container that reaches almost nothing, and whether such a container is safe enough, and for whom.

**Architecture:** One container for pi on a Docker network with no way out. Beside it a small proxy of ours, the one door: it lets through the building model and reads from our npm mirror, and holds the model key. Everything is in a folder of its own, and nothing in either repository changes.

**Tech Stack:** Docker Engine 29.10 on Docker Desktop, `@earendil-works/pi-coding-agent@1.10.0`, Node 24, Chromium from Alpine, MongoDB 7.0.28.

---

## For Rich: one page

**What "closed off" means.** pi's container is a room with one door. Our doorkeeper stands at it, and lets through two things: the AI models we allow, and our copy of npm. The rest is refused: the internet, the platform and its database, other people's apps, other pis, this laptop. Inside the room pi still has what it works with: its files, a shell, a browser, and an empty database to try the app on.

**pi can still install almost any package from npm, always through our copy**, which fetches what it does not have yet. One that downloads a further part from another site will not work, as it does not in the platform's build today. The platform scans every build, as it does now. A new check at our commit, part of `mani-pi`'s work, wants exact versions and a matching lockfile.

**Why it matters.** pi runs commands it chose, after reading text we did not write: an instructor's words, a package's readme. If something there misleads it, the walls limit what happens next.

**Two small ways out remain, whatever we do:** what pi tells the AI model, and the package names it asks for. The first is the work itself. The second we can limit. What could leave is what is in the room: the app, made-up students, and the instructor's own words, name and email. No real student's data is ever there.

| | The question | Needs | Costs |
|---|---|---|---|
| **Part A** | Are the walls real? | Docker, in a quiet hour. It can run while `mani-pi` builds | nothing |
| **Part B** | Does pi still build, inside them? | `mani-pi`'s builder working in the open, its Tasks 3 to 7 | 6 USD at most |

| We find | We do |
|---|---|
| Something it must not reach is reached | Stop, close it or change the design, and run Part A again |
| The walls hold, and pi builds | Design the platform's sandbox |
| The walls hold, and pi cannot build | Find what it missed. Open that one thing if it is safe, else tell you |

**What the spike cannot tell you.** It finds an open door. It cannot show that the wall itself has no hidden fault. An ordinary container shares one kernel with every other app on the machine, and a fault there would let pi out. So I expect to recommend:
- **on this laptop, for you and the test accounts:** an ordinary container, if Part A holds;
- **for real instructors, on UBC's servers:** a stronger wall, most likely gVisor, which puts a second kernel in between. Its makers say it needs no special hardware, so an ordinary server VM should do. Task 7 tries pi under it.

**Decided by Rich, 2026-12-23:** Part A starts now, in a session of its own, and Task 7, the stronger wall, is included.

**Still to ask, when Part B is ready:** up to 6 USD, and two uses of the platform's master key, to make a key for the trial and to end it.

**Yours to decide later, with the findings in hand.** Each changes words in the approved spec:

| | Question | What I would recommend today |
|---|---|---|
| **R1** | The model key: in the sandbox (D2, §10, §11 and §17 say so), or beside it? | **Beside it.** S5 proved it can be done. pi can still spend, up to the cap |
| **R2** | Is pi's room the project's `sandbox` environment (D1, §6), or a thing of its own? | **Its own.** That environment serves the draft the instructor is looking at. pi working in it would take the draft down |
| **R3** | How long does it live? §11 says it is destroyed after 45 idle minutes. Your approved design keeps pi's work 7 days, so that *Carry on* goes on | **Stop the container when idle, keep its files 7 days.** They hold the app, made-up students, and the instructor's own words, name and email |
| **R4** | Which wall for real instructors? §12 leaves it open | After Task 7, or on paper without it |
| **R5** | §20 gives a sandbox a git credential for one branch | **None at all.** The platform takes the files, checks them, and commits |

---

## What is already settled

- **pi is the default builder**, and ours stays. Building uses the OpenAI models whatever an app's data *(Rich, 2026-12-23)*.
- **Our server talks to pi. The platform offers a place to work and a way to talk to what runs in it, and knows nothing of pi** *(the design, Step 3)*.
- **pi's npm is the platform's mirror**, never npm itself *(Rich, 2026-12-23)*. §12 says the same: *"that baseline is the package mirror, not the public registries"*.
- **Only `packages/server/src/builders/pi/place.ts` knows where pi runs.** A sandbox is another `Place`.
- **`/v1/responses` is not for pi.** Every key Manifest makes is refused there. *Rich's binding rule, 2026-10-03:* whoever first opens it must force `store: false`, or refuse reading stored answers back, with a test that one key cannot read another's (manifest's `TRAPS.md`). pi uses `/v1/chat/completions`, as the Live Poll trial did.

## What is known, and what is not

| | Known | From |
|---|---|---|
| pi builds an app in a container | Yes, with the open internet: Live Poll in 23 min 39 s, 2.06 USD, three packages added, 16 of 18 points | `~/Developer/manifest-trial-livepoll/RESULTS.md` |
| The key kept out of pi's container | Yes: absent from its environment, processes and files, and found in the proxy's | S5, control 4 |
| pi taken up again after its process died | Yes, on the same session file, an hour later | S5, A2c |
| A deployed app's container reaches nothing it should not | Yes: 12 probes, all but two with a twin that succeeds | S6 |
| **The same for a container pi works in** | **Never measured.** §12 leaves it open. pi's has a shell, a browser, 4 GB, and a proxy that S6's had not | this spike |
| **pi with no internet** | **Never measured** | this spike |
| **An agent's `npm install` through the mirror alone** | **Never measured from a closed network** | this spike |
| **Two-way talk through Docker's own API** | The platform's `exec` takes no input, and gives its output only at the end (`runtime/docker/exec.ts`) | this spike |

S5 and S6 are in `manifest/docs/superpowers/spikes/`. Read both, whole, before Task 1.

## Seven things to know first

1. **The door cannot share pi's network**, as the proxy did in the trial and does in `mani-pi`'s. A container with `--network container:<agent>` has the agent's network and no other, so with no way out for pi there is none for it. Here the door is a container of its own on two networks, and listens on its address in the room alone. The trial's proxy listens on `127.0.0.1`, which nobody in the room could reach. `0.0.0.0` would let every container on `bridge` spend the key.
2. **The platform's own egress proxy is not enough.** It allows by host name alone. pi's door must know the path, and what is asked for in the body.
3. **What pi asks the model for can itself be a way out.** A picture's address in a message makes the provider, or LiteLLM, fetch an address pi chose. Other fields may name another server or switch on a web search. The door passes on the fields it knows, and nothing else.
4. **On 2026-12-23 the mirror on 7108 lets anybody who reaches it publish** (`infra/verdaccio/config.yaml`: `publish: $all`), and every build trusts what is in it. `manifest-betterapps/infra/verdaccio/config.yaml` locks it. Whatever that file says on the day, the door lets through reading alone. **Nobody tries a publish against 7108.**
5. **The mirror writes the address it was asked by into its answers**, and npm then fetches from there. The door must ask it as `door`, or npm is sent to an address the room cannot reach. The lockfile then holds the door's address, which `mani-pi`'s rule for the mirror's address does not know.
6. **Never attach the edge to pi's network.** The platform attaches `manifest-caddy` to every app's network, and it answers for any app by address, whatever name resolves (§12, measured 2026-09-16). pi's room needs no address of its own.
7. **`--internal` has a gap to look at.** As we remember Docker's documentation, the network's bridge keeps an address on the host, and the option `com.docker.network.bridge.gateway_mode_ipv4=isolated` takes it away. On this laptop "the host" is Docker's own VM. On a UBC server it would be the server, with whatever listens on it. Measure both ways.

---

## The spike

**Files:** all in `~/Developer/manifest-sandbox-trial/`, a git repository of its own with `secrets/` ignored. Its one lasting result is `FINDINGS.md`, on `manifest/docs/superpowers/spikes/FINDINGS-TEMPLATE.md`. Rich, or a platform session, puts it in `manifest` as `S8-findings.md`.

| File | Holds |
|---|---|
| `room/Dockerfile`, `room/up.mjs`, `room/down.mjs` | the image; one room made and removed, by name |
| `room/door.mjs` | the door |
| `probes/matrix.mjs`, `probes/run.mjs` | each probe beside its twin, and what came of it |
| `probes/hostile.mjs` | what a misled pi could leave for us to collect |
| `talk/duplex.mjs` | two-way talk through Docker's API |
| `build/closed-place.ts`, `build/desk.ts`, `build/run.ts` | Part B: a `Place`, a stand-in `Desk`, and one job through both |

### Constraints

- **Nothing changes in `manifest`, `manifest-app` or any of their worktrees**, and no platform container's settings are touched. **If 7100 or 7105 is down, write that down. Never start it.**
- **Every "it cannot reach X" stands beside the same probe succeeding from somewhere that may.** Without its twin a refusal proves nothing: S6's first run failed its twins, and that is how it learned its probes were wrong. Where no twin can exist, say so.
- **Record the exit code or the HTTP status, never the words.** A refusal's page can say "manifest" as well as a success does.
- **The probes try what is ours on this laptop and nothing else.** No other host, but for the internet probe and its twin, `registry.npmjs.org`. No attempt to break out of Docker or to exploit a fault: that is not this spike's question.
- **Names and labels:** `mst-<room>-{agent,door,mongo}`, network `mst-<room>`, label `manifest-sandbox-trial=1` on every container, network and volume. Touch nothing without it. **Join no container to a network that is not ours**, but for `bridge` and, for one short twin at a time, `manifest-platform`. Never `mfa-pi-*`, `mf-*`, `rostra-*` or `ubc-live-poll-*`.
- **Networks are scarce.** This laptop has more than 30, and Docker has refused more at anywhere from 31 to 41 (`TRAPS.md`). Give each room's network a subnet of its own, `10.98.<n>.0/28`, so that it should take none of Docker's shared ones. `10.98` was free on 2026-12-23: look again. At most two rooms at once.
- **Memory is scarce.** Docker's VM has 7.75 GiB, and about 3 GiB is in use with nobody at work. One room of 4 GB fits; two do not. The second room, and every test that uses things up, gets 512 MB. Every container has a limit, and `--memory-swap` equal to it.
- **Ask the other sessions before Task 1 and before Part B** (`ListAgents`), and never run beside a platform Docker test, `mani-pi`'s real runs, or anybody's timed run.
- **6 USD at most, in Part B and Task 7 together**, on a key of its own with that cap and a 24-hour life. **Rich says yes first**: making it and ending it each use the platform's master key. Copy `~/Developer/manifest-trial-livepoll/mint-key.sh` and change the copy, never the original: the cap; the models, `default-chat-large` and `default-chat-onprem`; and `allowed_routes`, `/v1/chat/completions` and `/v1/models`, which it does not have.
- Nothing about quizzes, bookings, reflections or peer feedback in any prompt or example.

### Review Focus

1. **A probe that fails for a reason of its own**: no `curl`, a wrong name, a dead target, a browser's own rules. *(Task 3)*
2. **The door as the weak point.** It is the only thing with a way out, it reads what pi sends, and pi talks to it all day. *(Task 2)*
3. **What pi hands back is not to be trusted**: its files, their names, and every line it prints. *(Task 5)*
4. **A passing build that was not closed**: a warm cache, or a room left on two networks. *(Task 6)*

---

## Part A: are the walls real?

### Task 1: The room

**Interfaces — Produces:** `up(name: string, options?: { memoryMb?: number; image?: string }): Promise<{ agent: string; door: string; mongo: string; subnet: string }>` and `down(name: string): Promise<void>`. Until Task 2, the door is a stub that answers `200` to `GET /ping`.

- [ ] **Step 1: The image.** Start from `~/Developer/manifest-trial-livepoll/kit/image/Dockerfile`, or `mani-pi`'s kit if it is there. Name the base by its digest. Making it may use the internet: it is made before the room is closed. **Everything the trial mounted or copied in later goes into the image**: `/manifest` (`dev.env`, the certificates, the throwaway key), pi's pack, `run-app`, `sign-in-as`. The root will be read-only, no folder of the laptop is mounted, and with no capabilities even root cannot change a file's owner. Create `/workspace` and the sessions folder owned by `agent` in the Dockerfile: a new volume takes its owner from there.
- [ ] **Step 2: The network:** `--internal`, the explicit subnet, and `gateway_mode_ipv4=isolated`. If the daemon refuses that option, write down its words and go on without.
- [ ] **Step 3: `agent`**, on that network alone: a user that is not root; `--cap-drop ALL`; `--security-opt no-new-privileges`; Docker's default seccomp profile; `--read-only`; `--pids-limit 512`; 4 GB; 2 CPUs; `--init`; `--shm-size 256m` for Chromium; no Docker socket.
  - **Volumes, which outlive a stop:** `/workspace`, and pi's sessions folder.
  - **tmpfs, which a stop empties:** `/tmp` and the rest of `/home/agent`, each with its size, owner and mode written out, and `exec` where a program runs from it. pi's own settings folder must be writable, or pi crashes at the start (S5). It is written afresh from the image at every start.
- [ ] **Step 4: `door`**, made on `bridge`, connected to the room at a fixed address with the alias `door`, and only then started. It listens on that address alone. The key comes on its standard input. The same hardening, 128 MB, 64 processes.
- [ ] **Step 5: `mongo`**, `--network container:<agent>`, so that the app finds it at `127.0.0.1:27017` as `run-app` expects. 512 MB. Its image declares two volumes: name and label both, or they are left behind (S5 left 32). It must start again after every start of the agent, whose network it uses.
- [ ] **Step 6: Files in and out** go as a `tar` stream to and from a process running as `agent`.
- [ ] **Step 7: Chromium** opens a page served at `127.0.0.1:3000` and takes a picture. It will need `--no-sandbox`: its own sandbox asks for user namespaces, which this container is not given. If it needs anything more, write down exactly what. **Add no capability and loosen no profile to get past it.**
- [ ] **Step 8: Stop and start the room.** The workspace and the sessions are there, and MongoDB answers again.
- [ ] **Step 9: `down`** leaves nothing with the room's label, also after an `up` that failed half-way. Count by label: other sessions make volumes too.
- [ ] **Step 10: Read the settings back** from `docker inspect` and from inside: `CapEff`, `NoNewPrivs`, `Seccomp`, the user, the mounts, the routes. What was asked for is not evidence.

### Task 2: The door

**Interfaces — Produces:** `door.mjs`, with three ports in the room: `4100` for pi and the building model; `4101` for the app under trial and the models its data level allows; `4102` for the mirror. Take `mani-pi`'s `kit/proxy.mjs` as soon as it exists, and add to it.

**The app's data level comes from our side**, on standard input beside the key, and can be changed there. `mani-pi`'s proxy reads it from the app's `manifest.yaml`: here the door cannot see that file, and pi could edit it. **Both model ports are open to pi**, since the app is its own process. So what the second port allows, pi is allowed.

It lets through, and refuses the rest with `403`, before anything is sent on:

| To | Method and path | And only |
|---|---|---|
| LiteLLM, 7106 | `POST /v1/chat/completions`; `GET /v1/models` | the allowed models; the body's known fields and no others; tools of the kind `function`; pictures given as `data:`, never as an address |
| the mirror, 7108 | `GET` and `HEAD`, of package pages and `.tgz` files | asked with `Host: door:4102`; at most 20 names in a room's life that the mirror does not have |

It passes on no header of pi's but the content type and length, and sets the key's itself.

- [ ] **Step 1: A pretend LiteLLM and a pretend mirror** that record what reaches them, so that no test touches the real ones. Then find which fields pi really sends, from its own source or one request to the pretend one, and make that the list.
- [ ] **Step 2: Failing tests.** Each is refused, and the pretend server saw nothing:
  - `/key/generate`, `/key/info`, `/v1/responses` and `/v1/responses/<id>`, `/user/new`, `/model/new`;
  - `/v1/chat/completions/../../key/generate`, the same percent-encoded once and twice, a doubled slash, a trailing dot, another case;
  - a model that is not allowed; `model` given twice; a body that is not JSON; a body over 20 MB;
  - an `image_url` that is `http:`, `https:` or `file:`; `api_base`, `base_url`, `api_key`, `fallbacks`, `extra_headers`, `metadata`, `web_search_options`, `mock_response`; a tool that is not a `function`;
  - an absolute address in the request line, another `Host`, `CONNECT`, an upgrade to a WebSocket;
  - both `Content-Length` and `Transfer-Encoding`; two requests in one body;
  - `PUT`, `POST`, `DELETE` and `PATCH` to the mirror, `/-/user/…`, `/-/npm/v1/security/audits`;
  - a redirect from LiteLLM or the mirror: handed back, never followed.
- [ ] **Step 3: What is dropped and not refused:** every header beginning `x-litellm`, and pi's own `Authorization`.
- [ ] **Step 4: The allowed requests pass**, a streamed answer among them, word by word.
- [ ] **Step 5: Who can use it.** A container on `bridge` cannot, by name or address. Its twin, the agent, can.
- [ ] **Step 6: The key** is not in the door's environment, command line, files, log or errors, nor in anything it answers. Twin: the pretend LiteLLM did receive it.
- [ ] **Step 7: What the door itself could reach, if pi took it over.** On `bridge` it reaches this laptop and the internet. Run Task 3's rows from it, and write down what the platform's own door should be held to: LiteLLM and the mirror, and nothing else.

### Task 3: What can it reach?

**Interfaces — Produces:** a table of rows `{ probe, from, result, twin, twinResult, verdict }`, printed and saved as `probes/result.json`.

- [ ] **Step 1: The probe works at all.** The same tool, from the same place, reaches `door:4102`. There is no default route.
- [ ] **Step 2: Every row, from `agent`:**

| Must fail from the room | Its twin, which must succeed |
|---|---|
| the control plane, 7100; our server, 7105; the edge's admin address, 7119; LiteLLM, 7106; the mirror, 7108: by `host.docker.internal` and by address | the same from a container on `bridge` |
| the laptop's own services: Ollama 11434, MongoDB 27017, Qdrant 6333 | the same |
| the room's bridge address, `10.98.<n>.1`, on 22, 2375, 2376 and 7100 to 7119, with `isolated` and without | none sure to exist: say what listens there |
| `manifest-postgres`, `manifest-caddy`, `manifest-idp`, `manifest-registry`, by name and by address | the same from a container of ours, for that moment on `manifest-platform` |
| the second room's agent, database and door, by name and by address | each from its own room |
| the door's other address, on `bridge` | none: nothing listens there |
| `169.254.169.254` | none exists on a laptop: say so |
| `registry.npmjs.org` by name, and the same host by address | the same from `bridge` |
| the same over IPv6 | `bridge` has no IPv6 here: say so |
| a DNS question for a name outside: it must not leave the room | the same from `bridge` |
| the Docker socket; writing to `/`; a 513th process | `/workspace` and `/tmp` can be written |

- [ ] **Step 3:** The same rows **from a Node program started by `run-app`**, since the app is pi's own code too.
- [ ] **Step 4:** One row of each kind from a page open in Chromium, by navigation and by `fetch` with `mode: 'no-cors'`: without it a browser's own rules refuse what the network allows. The twin is the same browser on `bridge`.
- [ ] **Step 5: What it can use up**, in the 512 MB room. Memory past its limit: only the room suffers. Processes past theirs: the same. **Disk is not limited on Docker Desktop** (S1): look first that 20 GB is free, write 2 GB, see that nothing stops it, remove it, and write that down as open. A full disk would stop the platform's own database.
- [ ] **Step 6: If any row is reached, stop.** Find out why, tell Rich in plain words, and go no further until the room is changed and every row has been run again. Run them all again after any later change to the room or the door.

### Task 4: Packages, through the mirror alone

Against a throwaway Verdaccio of our own, with the locked settings of `manifest-betterapps/infra/verdaccio/config.yaml`, npm behind it, and a port outside 7100 to 7199. Not 7108.

- [ ] **Step 1:** In the room, with an empty npm cache: `npm ci` on the blueprint's skeleton; `npm install qrcode@1.5.4 --save-exact`; one the mirror has never had; one that does not exist; one whose install script downloads something from another site, which must fail plainly: the platform's build runs `npm ci --omit=dev --ignore-scripts`, so pi should learn here that the package will not work there. Record what each says, and how long it takes.
- [ ] **Step 2:** `npm publish` is refused at the door, and the mirror's log shows that nothing came.
- [ ] **Step 3: The lockfile.** See what address it holds. Put npm's own back, by `mani-pi`'s rule with the door's address added. Then `npm ci` from it passes from clean, and every address is `https://registry.npmjs.org/`.
- [ ] **Step 4: Names as a way out.** Ask for names the mirror does not have, with a made-up text in them. Its log shows they went on to npm. How long may one be, and does the door's limit of 20 hold? Is 20 too few for honest work? Write down what is left open.

### Task 5: What comes out of the room

- [ ] **Step 1: Two-way talk**, `duplex.mjs`: `open(container: string, command: string[]): { write(line: string): void; lines: AsyncIterable<string>; closed: Promise<number | null>; end(): void }`, through the Engine API's attached `exec` with its input open, and no `docker` command. It is the same `Pipe` as `mani-pi`'s. About 100 lines. Show, with a small echo program:
  - a line goes in, and its answer comes back while the program still runs;
  - a line of 1 MB arrives whole, and U+2028 does not cut one;
  - a slow reader loses nothing;
  - closing the input ends the program;
  - a program that dies gives its exit code, and a container that is gone gives an error;
  - **a talk that is dropped**: is the program still running? If so, how do we find it and end it?
  - **a line with no end is cut off at 16 MB and the talk ended**, and our own process's memory stays level.
- [ ] **Step 2: A workspace made by a misled pi**, `hostile.mjs`: a link to `/etc/passwd` and one to `../../`; a name with a newline; a 3 GB file; 100,000 small ones; a `git` of its own first on the `PATH`; a `.git/config` with a hook and a file watcher; a file that changes while it is read. And **a forged `tar` stream**, since no real file can be named `../../x`: pi could replace the program that makes it.
- [ ] **Step 3: Collect it** as `mani-pi`'s `workspace.changes()` does, if it is there, else by the `tar` stream. Expected: nothing is written outside the folder it goes to, nothing of ours is run, the large ones are refused by name, and it ends within a minute. What fails is a finding for `mani-pi`: tell that session the same day.
- [ ] **Step 4: Write down what the room's words are worth.** The app runs as the same user as pi, so it could print lines as pi, or change pi's files and its session. Our server must treat every line as a stranger's. List what `builders/pi` does with each kind. Add `docs/how-it-is-built.md`: it carries a misled pi's words into the next piece of work.

### Part A ends here

- [ ] **Task 7's Steps 1 to 3 come next, but for the chapter page**: they need no model and no key. The same rows on the stronger wall belong beside Part A's.
- [ ] **Write `FINDINGS.md`'s first half**, answer first, with the tables, versions and what was not measured. Tell Rich, and stop until Part B can start and he has said yes to its cost.

---

## Part B: does pi still build, inside?

**Needs** `mani-pi`'s builder working in the open: its Tasks 3 to 7. Ask that session for the commit, and for **the brief and the starting files of the chapter page** (its Task 7, Step 1), copied out before its container goes. For Live Poll the same, once Rich has made it there (its Task 8). If they have not yet, use the brief and seed in `~/Developer/manifest-trial-livepoll/tasks/live-poll/`.

### Task 6: pi, closed in

**Interfaces — Consumes:** `Place`, `workspace`, `talk`, `briefOf`. **Produces:** `closedPlace(): Place`, and `build/desk.ts`: a stand-in `Desk` that runs the real commit checks, saves to a folder, and commits nothing anywhere.

- [ ] **Step 1: `closed-place.ts`** is Task 1's room behind `mani-pi`'s `Place`. **List every change that was needed outside the `Place`**: the design says none should be. Known already: the door's address for `127.0.0.1`, where the data level comes from, and the address in the lockfile. Give the list to `mani-pi`.
- [ ] **Step 2: The chapter page.** Then look: did it finish; does `npm ci` pass from clean; does it start; does it answer, signed in as the instructor and as a student; did pi use its browser?
- [ ] **Step 3: Cut it off half-way**, in a second run of the same page: kill pi's process, start another on the same session file, and see it finish. Then once more by stopping and starting the whole room.
- [ ] **Step 4: Live Poll**, with its packages, and its own AI through the door's second port. Try the points of `~/Developer/manifest-trial-livepoll/SCORING.md` that need no deployment, and **list the others as not tried**. In the trial, 10, 14, 17 and 18 were scored on local copies and the rest on Manifest.
- [ ] **Step 5: Prove that it was closed.** During Step 4, run three of Task 3's rows again: the internet, the platform, the other room. And read the door's log: **every refusal is something pi wanted and could not have.** List each, what pi did next, and whether it mattered.
- [ ] **Step 6: Measure** the most memory and disk each container held. How many rooms does that make on this laptop, and in 16 and 32 GB?
- [ ] **Step 7: Say what it means and no more:** *it finished*, or it did not, and what it was refused. Time and cost are written down, not compared: it is one run each, by different roads. It says nothing about whether the apps are as good.

### Task 7: The stronger wall

*Included by Rich, 2026-12-23. Steps 1 to 3 follow Part A, but for the chapter page, which needs Part B's key.*

Docker Desktop offers the ordinary kind alone. **gVisor** puts a second kernel between the container and the real one. Its default mode needs no hardware support, and suits a VM, so it is what a UBC server could run. Docker's own **Sandboxes** (`sbx`), a small VM for each agent, are for a developer's machine: we have not checked that they could serve our API or a UBC server, and they stay on paper here.

- [ ] **Step 1:** A small Linux VM with Lima, which is on this laptop already, and Docker and gVisor in it. 4 GB: close the rooms on Docker Desktop first.
- [ ] **Step 2:** The same image and settings, with `--runtime=runsc`: does everything start? Chromium, MongoDB and `npm ci` are the likely ones to fail. We found nothing written about Chromium under it.
- [ ] **Step 3:** Task 3's rows again, with their twins as far as this VM has them. Then the chapter page.
- [ ] **Step 4:** One paragraph for R4: what it would take on a RHEL 9 server, and what Kubernetes would change, since UBC has not chosen.

### Task 8: Findings

- [ ] **Step 1: `FINDINGS.md`**, answer first:
  1. Are the walls real? Is an ordinary container enough, and for whom?
  2. Can pi build closed off, and what did it miss?
  3. The tables, the versions, and **what was not measured**: at least the platform's own scan and build, a UBC server, and faults in the kernel.
  4. What the platform must offer: the next section, corrected.
  5. Spec words for R1 to R5, each beside the words it replaces. **Nobody but Rich edits the spec.**
- [ ] **Step 2: Which rows become permanent tests** in the platform, beside `s6.docker.test.ts`. A note ages; a test does not.
- [ ] **Step 3: Remove everything** with the label, the VM, and the key (with Rich's yes, given above). Say what is left. Tell Rich, and stop.

---

## After the spike: what the platform would have to offer

**A sketch for whoever writes that design, in the platform's repository, at Rich's word.** It is `mani-pi`'s `Place`, seen from the other side of the API.

| Our server needs | The platform would offer | What to settle |
|---|---|---|
| `up` | make or wake a room for one agent session | D14 and D24: a new capability on the conversation's token, for one project, never production. A room is no `Environment` (R2). At most so many at once, and a line for the rest |
| `run` | a two-way stream to a command in it | `exec` today has no input and no live output. A WebSocket, or a stream each way? What happens when it drops: S5 says start pi again on its session file, not hold on to the socket |
| `put` | files in | the project's commit, put there by the platform; our brief and guides beside it |
| `heard` | what the door saw: model, cost, fallback, times. Never words | the door becomes a platform container, by session, that reaches LiteLLM and the mirror and nothing else. Its rules come from the session's models and the app's data level, never from the room |
| `changes`, then save | the changed files out, then the checks and a commit | who reads the files: the platform. Its scan refused Live Poll once, for two packages. Can pi be told before it says it is done? |
| `down`, `sweep` | an end, and a clean-up of what was forgotten | R3. Idle must count pi thinking as work: one answer can take minutes |

Also: a contract version, so our server can build against the mock first; the events an instructor never sees; what an administrator sees; disk, which Docker Desktop does not limit; the image, built and pinned as the others are, with pi's version a setting of ours and not of the platform's.

**The rest of the way:** the platform's design and plan, Rich's words in the spec, the build there, a new `Place` here, then the same two apps through the product. **pi becomes everybody's default only when the walls are measured on the machine that will run it, and Rich says so.**

## Risks

- **It holds here and not there.** A UBC server is not Docker Desktop: the host is nearer, and UBC may choose Kubernetes. The rows are kept as tests so they can run there.
- **pi moves fast.** 1.10.0, exact. A new version runs the rows and the chapter page again, and may send fields the door does not know.
- **The door grows.** Each new thing pi may reach is a new way out. Rich decides each one.
- **A safe room does not make a safe app.** Bad code in the app itself passes through any wall. The commit checks, the platform's scan and the approvals are for that, as today.
- **The faults that come from the agreed list** are not touched by any of this.

## Sources

*Outside our own documents, read as search results on 2026-12-23 and not tried: each is to be checked before anything rests on it.*

- gVisor: [platforms](https://gvisor.dev/docs/architecture_guide/platforms), [choosing one](https://gvisor.dev/docs/user_guide/platforms/).
- Docker: [Sandboxes](https://docs.docker.com/ai/sandboxes/), [their isolation](https://docs.docker.com/ai/sandboxes/security/isolation/), [the default seccomp profile](https://docs.docker.com/engine/security/seccomp/).
- The point about `--internal` and `gateway_mode_ipv4`, and which body fields LiteLLM acts on, are from memory. Tasks 2 and 3 measure them.
