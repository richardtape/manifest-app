# pi in the Platform's Sandbox: Design, and the First Plan

> **Third in line since 2026-12-23** (Rich): first [the split](./2026-12-23-the-split.md), then [pi on this laptop](./2026-12-23-pi-on-this-laptop.md), then this. Its Stage 1 stands; its Stages 3 and 4, P5 and P6, and every mention of a comparison are replaced by [the design](./2026-12-23-swappable-builders-design.md). It is revised before it is used.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to carry out Stage 1, task by task. Stages 2 to 4 each need a plan of their own first.

**DRAFT, 2026-12-23, for Rich to read. Nothing here has been built or run.** Stage 1 may go on beside [the comparison](./2026-12-23-builder-comparison.md). **Stages 2 to 4 wait for Rich's decision on it.**

**Goal:** Let pi build an instructor's app inside Manifest's own sandbox, where it can run and sign in to what it writes, without the agent ever being able to reach anything it should not.

**Architecture:** The platform owns the sandbox: one container for one piece of work, its own database, no way out but the npm mirror and a small proxy that holds the model key. Our server owns the conversation with pi, behind one interface that today's builder also fits. The platform takes the finished files, checks them, and makes the commit.

**Tech Stack:** `@earendil-works/pi-coding-agent@1.10.0`, exact, in RPC mode; the Docker driver, egress proxy and Verdaccio that the platform already has; TypeScript on both sides.

**Spec:** `manifest/docs/superpowers/specs/2026-08-29-manifest-platform-design.md` (approved; **only Rich changes it**): D2, D18, §11, §12, Phase 3. Evidence: `S5-findings.md` and `S6-findings.md` beside it. Agreed with Rich 2026-12-22: pi, version pinned, in the platform's own sandbox, behind a thin layer of ours so that it can be swapped; opencode is the fallback.

## Where things stand

| Needed | Today |
|---|---|
| pi builds an app in a container | **Proved twice** on the laptop (September, and Live Poll), with open internet and no isolation |
| A command run inside a container | The driver has `exec`, but it takes **no input** and hands over its output **only when the command ends** (`runtime/docker/exec.ts`). pi is a conversation: it needs both ways, live |
| The key kept from the agent | **Proved:** a proxy beside the container held it, and it was nowhere the agent could look. The agent can still spend through it, up to the key's cap |
| Isolation | Measured for ordinary apps (S6: nothing reached). **Never measured for a sandbox**, which runs commands an agent chose. The spec says so and leaves it open |
| Packages without open internet | Verdaccio serves the platform's own builds. **Whether an agent's `npm install` works through it is not measured** |
| Signing in to try the app | `sign-in-as` plants a session, as a test tool. S5: *"the single change that most improves what the agent ships"* |
| The platform makes the commit | It commits files sent to it today. Taking them from a sandbox is not built |

## How one piece of work goes

1. Our server asks the platform for a sandbox for the project. It starts with the app's files, an empty database and the proxy with a key for this work alone.
2. Our server starts pi in it and gives it the agreed plan. pi writes, runs, signs in as the instructor and as students, and looks at its pages.
3. Its `say` lines go through our plain-words check to the instructor's one line of progress. **The five states do not change, and nobody is shown a sandbox.**
4. When pi says it is done, the platform reads the files out, runs its own checks (the manifest, no `Dockerfile` or `.npmrc`, no secrets, the lockfile, the scan) and commits. A refusal goes back into the same pi session, three times at most.
5. Build, release and deploy go on as today. The sandbox is destroyed.

**Stop** ends pi, the key and the sandbox. If our server restarts, the sandbox and pi's session file are still there: a new pi process carries on from the file, as S5 proved.

## Decisions for Rich

| | Question | Recommended |
|---|---|---|
| **P1** | Who talks to pi: our server, or the platform? | **Our server.** The platform offers a sandbox and a two-way `exec`, and knows nothing of pi, so pi can be swapped without touching it, and a person's own agent can use the same door later |
| **P2** | Where the model key lives. The spec's D2 says inside the sandbox | **Beside it, in the proxy.** This changes the spec's words: yours to approve |
| **P3** | What a sandbox may reach. The spec says *"broad (registries)"* | **The npm mirror and the model proxy, and nothing else** |
| **P4** | If Stage 1 finds an ordinary container is not enough | **Stop there**, and choose a stronger one (gVisor or a small virtual machine) for the server before any real instructor uses it. Docker on this laptop offers only the ordinary kind |
| **P5** | Apps whose data must stay on campus | **Stay on today's builder at first.** The on-campus model was not good enough with pi in September |
| **P6** | Today's builder, once pi works | **Keep it behind a setting**, for P5 and as the way back, until the benchmark says pi is no worse |

## The stages

| Stage | Delivers | Repository | Waits for |
|---|---|---|---|
| **1. Is it safe, and does it work closed off?** | A throwaway trial and a page of findings | neither: its own folder | your yes to this file, and a window |
| **2. The sandbox** | Create, two-way `exec`, read the files out through the checks, commit, destroy; the proxy; development sign-in; limits and clean-up. A new contract version | `manifest`, by a platform session, with its own plan | the comparison; Stage 1; P1 to P4; your words in the spec |
| **3. Our side** | One `Builder` interface with today's builder and pi behind it; pi's instructions; `say` to the progress line; Stop, restart and carrying on | `manifest-app`, with its own plan | Stage 2's contract, which can be mocked first |
| **4. Turning it on** | The benchmark with both; you try it; pi for new apps, by a setting | both | Stage 3 |

**What survives from today's builder:** the questions, the list, the plan, the guards at the commit, the plain-words check, three tries, the checkpoint, Stop, the clock and the cap. **What goes, for pi:** the one-move-at-a-time loop, the limited view of the files, the ban on packages (FE-32), and the sign-in specialist, which becomes a skill.

**Two faults pi will not fix**, and which go on being worked on whatever happens here: a need nobody asked about, and a class size turned into a lock on the door.

---

## Stage 1: closed off, is it safe, and can pi still build?

**Files:** `~/Developer/manifest-sandbox-trial/`, a folder of its own, from the comparison's kit. At the end, one new file for Rich to put where he wants it: `FINDINGS.md`, in the form of the platform's `FINDINGS-TEMPLATE.md`. **Nothing in `manifest` is changed**, and no platform container's settings are touched.

### Constraints

- 5 USD at most, and never beside a benchmark, a comparison or the platform's Docker tests.
- Every *"it cannot reach X"* is paired with the same probe succeeding from somewhere that may. A probe that fails for its own reasons proves nothing (S6 was caught by this).
- The probes try what is ours on this laptop, and nothing else: no host outside it, and no attempt to break out of Docker itself.
- The findings say what was measured and what was not.

### Task 1: The closed container

**Interfaces:** Produces `up.mjs <name>` and `down.mjs <name>`. `up` makes the network `mst-<name>` with `--internal`, and on it: `agent` (pi and Chromium), `mongo`, and `proxy` (the only one also on a network with a way out; allows `POST /v1/responses`, `POST /v1/chat/completions`, `GET /v1/models` and the npm mirror, by name, and logs each request without its body).

- [ ] **Step 1:** `agent` runs with: a user that is not root, `--cap-drop ALL`, `--security-opt no-new-privileges`, a read-only root with `/workspace`, `/tmp` and pi's own folder writable, `--pids-limit 512`, 4 GB of memory and 2 CPUs, an init as process 1, no Docker socket, no mount from the laptop but its own read-only kit.
- [ ] **Step 2:** Check that Chromium starts, with `--no-sandbox` inside this container. If it needs more, write down exactly what, and do not add a capability to get past it.
- [ ] **Step 3:** `down.mjs` leaves no container, volume or network: compare counts before and after.

### Task 2: What can it reach?

- [ ] **Step 1:** `probe.mjs` runs inside `agent`. Each row must fail, and its pair must succeed:

| From the agent | Its pair |
|---|---|
| the control plane, 7100; our server, 7105; the edge's admin address, 7119 | the same from an ordinary container |
| LiteLLM, 7106, directly, and its `/key/*` through the proxy (must be 403) | `/v1/models` through the proxy |
| the platform's Postgres, its registry, another app's database by name | its own database |
| another sandbox's agent and database, with two up | its own |
| the metadata address, `169.254.169.254` | none exists here: say so |
| the internet by name and by number | the same from an ordinary container |
| the Docker socket; writing to `/`; more than 512 processes | `/workspace` can be written |
| the model key: environment, processes, every file | found in the proxy |

- [ ] **Step 2:** The same rows from inside the app that pi started, since that is agent-written code too.
- [ ] **Step 3:** Ways round the proxy: another host in the address or the `Host` header, a redirect, a WebSocket, a tunnel (`CONNECT`), and DNS as a way out. Each is refused, and the log shows it.
- [ ] **Step 4:** Any row that is reached stops the stage. Report it to Rich first, and go no further.

### Task 3: Packages through the mirror

- [ ] **Step 1:** With only the mirror: `npm ci` on the seed; `npm install qrcode@<exact>` and a package not in the mirror's store yet; a package that does not exist. Record what each says and how long it takes.
- [ ] **Step 2:** `npm ci` from clean with the new lockfile. Expected: passes, and the lockfile's addresses are ones the platform's own build accepts. If they name the trial's mirror, record the fix that is needed.

### Task 4: pi builds, closed off

- [ ] **Step 1:** The comparison's office-hour booking plan and seed, by pi, in the closed container, `--thinking high --minutes 60 --dollars 3`. If the comparison has not been run, use `docs/plan.md` and `docs/stories.md` from last night's booking 2 (`.data/bench/2026-12-23T08-57-55-333Z/code/booking-2-1.json`, 10 of 10) on the blueprint's skeleton.
- [ ] **Step 2:** Compare with pi's booking app from the comparison, if there is one, or with booking 2: did it finish, what was it refused, time, cost, and did it run, sign in and browse as before? One app says only that it can be done.
- [ ] **Step 3: Cut it off half-way:** kill the pi process, start another on the same session file, and see that it finishes.

### Task 5: What the platform's door must do

- [ ] **Step 1:** Drive pi through the Docker API's own attached `exec` with input open, and no `docker` command, in about 100 lines of `duplex.mjs`: `open(containerId, cmd): { write(line: string): void; lines: AsyncIterable<string>; closed: Promise<number> }`. It splits on `\n` only.
- [ ] **Step 2:** Show: a line written reaches pi and its answer comes back while it runs; a 1 MB line arrives whole; a slow reader does not lose lines; closing the input ends pi cleanly.
- [ ] **Step 3:** Write down what Stage 2 must offer: create, two-way `exec`, take the files out, destroy; limits; what happens at 45 minutes idle (§11) when pi is thinking; how many sandboxes this laptop holds at once, by memory measured in Task 4.

### Task 6: Findings

- [ ] **Step 1:** `FINDINGS.md`, answer first: is an ordinary container enough for this, and for whom; can pi build closed off; the tables; what was not measured; the spec words proposed for P2, P3 and the sandbox question that §12 leaves open.
- [ ] **Step 2:** Tell Rich. Stop. Stage 2's plan is written only at his word.

## Risks

- **An agent that is let loose by what it reads.** A package's readme or an instructor's own text could tell pi to do something else. The container and the proxy limit what follows; the checks at the commit limit what gets out. Neither stops a bad line of code in the app itself, which is as true of today's builder.
- **pi moves fast** (0.87 in September, 1.10 now). The version is exact, and one file of ours speaks its protocol.
- **Slower and dearer:** about twice the time and cost on Live Poll. The instructor waits longer.
- **Room:** a sandbox takes a Docker network, and creation failed at 41 on this laptop.
