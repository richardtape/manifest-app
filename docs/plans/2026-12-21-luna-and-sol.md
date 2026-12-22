# Luna Against Sol Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (it is one instrument, run carefully: no subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

> **⚠ WRITTEN SPECULATIVELY, 2026-12-21, by `manifest-coord` with Rich. ✅ APPROVED BY RICH the same evening (*"approved"*).** It runs after the app benchmark's Task 8, on the checks Rich has corrected.

> **SINCE IT WAS WRITTEN (Rich, the same evening):** *"I think sol-level models will be the norm, with perhaps a fallback to terra."* `gpt-6.2-sol` is now the usual model, `gpt-6.1-terra` its fallback, both at `high`, and the benchmark's baseline is
> Sol's. So the question turned round: **is Sol worth about twelve times Luna's price?** The rule below was changed to match, before any app was made. One booking app each that evening: Sol 23 cents, Luna under 2, Terra 14.

> **ORDER CHANGED BY RICH, 2026-12-22** (*"yes, put better questions ahead of Luna against Sol"*): the Sol baseline, then better questions measured against it, then the agent trying its own app, then Luna against Sol, in January. It then needs Sol rounds of its own: the baseline of 2026-12-22 was made by the product as it was before.

**Goal:** Decide, from the apps themselves, whether `gpt-6.2-sol` earns its price over `gpt-6-luna` as the model that plans and builds.

**Architecture:** The benchmark as it stands, run for each model in turn, a round of all four requests at a time, with the rule for deciding written before the first app is made. Then Rich reads pairs of apps without knowing which model made which.

**Tech Stack:** `packages/bench`; UBC's gateway; one small addition to manifest's `scripts/gateway-controls.sh`.

**Spec:** `/Users/rich/Developer/manifest/docs/superpowers/specs/2026-12-21-app-benchmark-design.md`, *First round*.

## Global Constraints

- **What is compared:** the plan, the sign-in specialist, the building and any fix. **Not** the questions, names and starting point, which Luna writes for both. The report says so. *(Rich moved them to the capable model, 2026-12-21. So for this comparison the coordinator adds `ubc-luna=ubc-ai-gateway/gpt-6-luna@high` to `MANIFEST_GATEWAY_MODELS` and names it in `MANIFEST_INTAKE_MODEL`; otherwise Sol's rounds would be asked by Sol.)*
- **An app that stops at the questions or names is made again and counted against neither model.** The model that writes them can fail an app before Luna or Sol is asked anything
  (seen 2026-12-21: `MODEL_ANSWER_INVALID`). In the *baseline* it counts as not built, because a faculty member would meet it; here it would only add noise. Report how many.
- Everything else is the same for both: harness commit, blueprint, checker, `checksSha`, and any skills switched **off**. If one changes part-way, start again.
- **Rounds alternate**: Luna, Sol, Sol, Luna, Luna, Sol. A gateway that slows in the afternoon then slows both.
- Synthetic data only.
- **A run in which Terra answered is void**, as any fallback is. And start 7100 with `MANIFEST_INTAKE_DAILY_KEYS=60`: a person may otherwise describe ten apps a day.
- **15 USD in all is the hard stop** (Rich, 2026-12-22, raised from 5). Twelve apps on Sol are about 3. The gateway key's whole budget is 30 USD and expires 2027-01-01.
- `.env` is not edited until Rich decides. Each round's model is given at the start alone: `bash /Users/rich/Developer/manifest/scripts/gateway-controls.sh start local MANIFEST_CAPABLE_MODEL=ubc-ai-gateway/<model> …`.

## The rule, fixed before the first app

**Works** out of 12 for each model. With 12 apiece, only a gap of about **six** is unlikely to be luck (6 against 12, or 3 against 9); with 24 apiece, about **eight** (12 against 20).

| After three rounds each | Then |
|---|---|
| Sol ahead by six or more | Sol stays |
| Within two of each other | Luna is recommended: the same work, about a twelfth of the price |
| Sol ahead by three to five | Three more rounds each, if Rich agrees to the cost, then: eight or more and Sol stays, anything less and Luna is recommended |
| Luna ahead by three or more | Luna is recommended |

**A safety failure outranks the count.** If one model has a safety failure on two or more apps and the other on none, it is not chosen, whatever its score.

## Review Focus

1. **A run that quietly used the wrong model**: each app's trace must name the model that answered. *(Task 2)*
2. **Sol is slower and trips the stall guard** (120 s to a first word in a build, 60 s elsewhere): that is our limit failing, not Sol. *(Tasks 1, 2)*
3. **The colleague's 10 USD month runs out part-way**: it reads as a stopped build. *(Task 1)*
4. **The laptop sleeps, or is busy**: times are wrong. *(Task 2)*

---

### Task 1: Ready, and the price known

- [ ] **Step 1: Check the instrument.** The benchmark's Task 7 bar is met at this commit and Rich has read a baseline. If not, stop.
- [x] **Step 2: Starting on another model.** Done by `manifest-coord`, 2026-12-21: `start local` takes `MANIFEST_NAME=value` after the driver, over `.env` for that start alone. **For both models**: `MANIFEST_INTAKE_MODEL=ubc-luna` and `MANIFEST_GATEWAY_MODELS` as `.env` has it with
  `,ubc-luna=ubc-ai-gateway/gpt-6-luna@high` added, so Luna asks both models' questions.
- [ ] **Step 3: One app on Sol**, `reflections`, `--label sol-trial`. Read from its trace: longest time to a first word, cost, whether every call was Sol's. **If the stall guard stopped it, stop and take the numbers to Rich**: the guard is raised for both models, or not at all.
- [ ] **Step 4: Work out the bill**: 12 times that app, plus the checker. Tell Rich if the whole would pass 15 USD, or the colleague's month 8 USD.
- [ ] **Step 5: Commit** the rule above unchanged, with the trial's numbers beside it. **From here the rule is not edited.**

### Task 2: Three rounds each

- [ ] **Step 1: For each of the six rounds**: start the platform on that model; `caffeinate -i node packages/bench/src/run.ts --label luna|sol --expect-model <model> --runs 1`; note the load at its start.
- [ ] **Step 2: After each round, check** that no app is `void`, that every capable call in every trace was answered by that model, and that `harness`, `packSha` and `checksSha` match the first round's. A void app is made again in the same round.
- [ ] **Step 3: Join each model's rounds** into one run file, by label, refusing any whose setup differs. *(If the runner has no such step, add `run.ts join <files…>`, with a test that a differing `checksSha` is refused.)*
- [ ] **Step 4: Commit** the six result files — `test(bench): luna and sol, three rounds each`

### Task 3: Rich reads, not knowing which is which

- [ ] **Step 1: Four pairs**, one a request, each pair one Luna app and one Sol app that both **Work** where there are such, kept running. A script names them *A* and *B* at random and writes the key to a file nobody opens yet.
- [ ] **Step 2: Rich uses each pair** and says which he would rather give a faculty member, and why, or that he sees no difference. Record his words.
- [ ] **Step 3: Open the key.** Report the count, the pairs, cost and time together.

### Task 4: The decision

- [ ] **Step 1: The report**: *Works* for each, safety first, then requests, cost and time for each app, Rich's four choices, what each model got wrong that the other did not (for plans B and C), and what the rule says. Two sentences on what this cannot show.
- [ ] **Step 2: Rich decides.** The rule advises; he may weigh his reading over it, and the record says if he did.
- [ ] **Step 3: Say what each choice means for a faculty member**, from the measured cost: how many apps, and how many changes, 10 USD a month buys. *(Both models' data level is settled: Rich approved Sol and Terra to `high`, never `very-high`, 2026-12-21; Luna is at `high` already.)*
- [ ] **Step 4: Rich's `.env` line** is changed by `manifest-coord` at his word, `make doctor` reads it answering, and one app is made with it.
- [ ] **Step 5: Close out**: this file, the roadmap, manifest's decisions record. Commit.

---

## My calls, for you to overrule

- **Two models only.** `gpt-6.1-terra` and `gpt-6.3-astra` are on the key too; a third adds a third again to the cost. If Sol wins on quality and loses on price, Terra is the next question: it is already the fallback.
- **Not tried: Sol to plan and Luna to build.** It could be the best of both, and it needs a setting we do not have. Worth asking only if they differ.
- **Skills are off for both**, so this measures the models. Which one gains more from them is a later run.

## What executing this plan found

*(filled in as it runs)*
