# The fifth coordinated run — the benchmark built, the plans after it written

*2026-12-21, by `manifest-coord`, the coordinator, at Rich's word the same day: another agent runs the benchmark plan
subagent-driven, while Rich and the coordinator write the plans that follow it; the builder tells the coordinator anything that
bears on them; those plans are written **speculatively**, so each one's first task checks its facts before anything is built.*

## Who does what

| Session | Does | Writes in |
|---|---|---|
| **The builder** | [`2026-12-21-app-benchmark.md`](./2026-12-21-app-benchmark.md), all eight tasks, subagent-driven | `manifest-app`: `packages/bench/`, `scripts/walk/`, and the documents its Task 8 names |
| **`manifest-coord`** | The plans below, with Rich; the laptop's one platform window; relaying findings | `manifest`: `docs/`; `manifest-app`: `docs/plans/` for the new plans and this file |

Both commit on `main` in the same checkouts. **Stage by name; a commit you did not make is normal, build on it.** A file outside your row: ask first.

## The plans being written meanwhile (speculative)

| | Plan | What the builder may find that matters to it |
|---|---|---|
| **A** | **Course materials**: Qdrant made a real service, the two `pickerel` models registered with their kind, the package, the starter, request 5. Design: manifest's `docs/superpowers/specs/2026-12-21-course-materials-toolkit-design.md` | What the scenario format cannot yet say (uploading a file, waiting for *preparing*); how the agent treats a starter; what a build does with bigger packages |
| **B** | **The agent tries its own app** before it says *done* | Everything about `Tab` and `checker.ts` that would be reused in our server: turns needed, time, cost, what confuses it, what must be code |
| **C** | **Skills and toolkits**: short guides loaded when they apply, and where they live | Every failure that recurs across requests: each is a candidate skill. Say which request, how often, and the evidence |
| **D** | **Luna against `gpt-6.2-sol`** | Whether three runs separate anything; run-to-run spread; cost and time per app |
| **E** | **A page to see it all**: blueprints, skills, scores, build histories | What Rich reached for in the report and could not find |
| **F** | **Saying when a slower model answered**, in the faculty front end | How often it happens, and what a person sees when it does |

## When to message `manifest-coord` (`SendMessage`)

- **At the start**: your session's name, and that you have read this.
- **At once**: a finding that changes a plan above, or a design; the plan or the spec is wrong; anything in `manifest` that needs changing — **you do not change it**.
- **Before you use the platform** (Tasks 1, 6, 7, 8), and when you are done with it.
- **At each task's close**: one or two lines — the commit, what surprised you, which letters above it touches.

Say what you measured and where it is written, not what you suspect. If no `manifest-coord` is listed, tell Rich and carry on with whatever needs no platform.
Your subagents report to you; only you message.

## The platform window

One platform, one control plane on 7100. Ask, wait for *"7100 is yours"*, say when you are finished.
- **While it is yours the coordinator runs nothing on it, and the flag file stays `FREE`**, because the plan's preflight and this repository's tests both
  read it. If it reads anything else, stop and ask.
- **To start it** (Rich's approval of the plan covers this): `bash /Users/rich/Developer/manifest/scripts/gateway-controls.sh start local`. **Never without `local`**: `.env`
  names real GitHub, and every app made there leaves a private repository. Our server: `pnpm dev` from the main checkout.
- **When finished**, stop what you started, by process id, and say what is left. The coordinator runs manifest's cleanup scripts.
- Every `pnpm test` in `manifest` empties the control plane's tables. The coordinator will not run one in your window; you never run one at all.

**The two keys**, into the one process that needs them, never printed, never the whole `.env`:
```bash
E=/Users/rich/Developer/manifest/.env
UBC_AI_GATEWAY_API_KEY="$(sed -n 's/^UBC_AI_GATEWAY_API_KEY=//p' $E)" LITELLM_MASTER_KEY="$(sed -n 's/^LITELLM_MASTER_KEY=//p' $E)" \
NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt node packages/bench/src/run.ts …
```

## What is true today

- The capable model is `gpt-6-luna`; `gpt-6.1-sol` answers 401 at UBC's gateway. The gateway key **expires 2027-01-01**.
- An app went from words to a draft in 2 min 19 s and 2 min 39 s on Luna, for a little over 1¢ each.
- `docker logs` without `--tail` stops at a damaged file on `manifest-litellm`: always pass `--tail`.
- 30 Docker networks belong to other projects; creation failed at 41. Each app's environment takes one. **Other agents' containers (`rostra-*` and the rest) are never touched.**
- `pnpm` may not be on an agent shell's PATH: `corepack pnpm`, with Node 24 from nvm.
- Our server's `app.sqlite` holds a few rows from the coordinator's test apps of 2026-12-21. Harmless.

## What is Rich's

Reading the four golden apps (Task 7, Step 2). Reading the first results (Task 8, Step 3). Spending past 5 USD or 3 hours. Changing what a request or a must check says.
Ask him directly, one question at a time, and say if you are blocked on it.

## Kept for plan B, the agent tries its own app

*From the benchmark's builder, 2026-12-21, at its Task 3's close (`9784dff`). None of it had yet met the real IdP, a deployed app or real React.*
- **How a page is told in text** (`packages/bench/src`): `tab.ts` reads the page with numbered controls, acts, and says what changed; `ax.ts` turns Chrome's accessibility tree into text; `choices.ts` says when a control gains or loses its own
  class, style or `aria-*` (*"clickable "Paris" now looks different: correct."*), never by colour, and never for how it was drawn at load, its known blind spot; `in-page.ts` presses and types as a person does; `recorder.ts` keeps everything the
  browser was served; `traffic.ts` answers *did this text reach this person's browser*, with no platform in it.
- **What cost the rounds:** a choice shown by a hidden radio, or only by a class; brief alerts gone before the next read; typing without key events, so filters and counters did not run; a hover menu left open over the next button; a page longer than
  the model is shown; response bodies lost at navigation.
- **And from the questions plan:** the agreed list, `docs/stories.md`, is what the agent should walk. The questions plan lands first.
- **And from the stand-in trials that evening:** UBC's hosted Qwen 27B with thinking off could not follow a multi-step job at all: forty questions, no file opened. Do not give this step to a model like it.
