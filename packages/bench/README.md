# The app benchmark

## 1. What it is, and what a score means

This asks our product for four apps, in the words a faculty member would use: reading reflections, office-hour booking, peer feedback and a weekly quiz. It then uses each finished app in Chrome as the people in the request would: an instructor, students, and someone not signed in. A model (the **checker**) works the pages, and code decides whatever can be decided from what each person's browser was sent.

Words used below:

- **Platform:** the control plane in `/Users/rich/Developer/manifest`, on port 7100. It builds and runs the apps.
- **Our server:** this repository's server, on port 7105.
- **Model under test:** the model that plans and builds the apps. The platform calls it `default-chat-large`.
- **Request:** one of the four apps asked for. A full run makes each three times, so 12 apps.
- **Check:** one thing an app must do. A **must** check counts towards the score. A **safety** check is about somebody seeing or doing what they may not.

What a score means:

| In the results                                 | Meaning                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Works, n of m**                              | `n` apps passed every must check, out of `m` apps counted. **A gap of one or two apps is noise.** It is not a mark out of 100, and it says nothing about anything the checks do not ask.                                                                                                                               |
| **Safety failure**                             | Counted on its own as well, and never averaged away. One is worth reading even when the score is good.                                                                                                                                                                                                                 |
| **Unclear**                                    | The checker or the code could not tell. It does not pass. A person should read it.                                                                                                                                                                                                                                     |
| **Not built**                                  | The product did not produce an app. It counts as an app that does not work. The report separates those that stopped at the questions from those that stopped while planning or building.                                                                                                                               |
| **Void**                                       | Our own machinery failed, so the app says nothing about the model: a fallback model answered, the checker or gateway was down, our server restarted, Ctrl-C, and the like. It is in no count, though what it spent is in the run's total. It is made again, at most twice more. If all three are void, `m` is smaller. |
| **Not reached**                                | A set-up step failed (or the app never came back after a redeploy), so later checks were never tried. They count against the app. A safety check not reached is "not settled", not a leak.                                                                                                                             |
| **The checker could not finish a set-up step** | The set-up ended `unclear`, not failed: the app may be at fault, or the checker. It does not count as working. The report counts these on their own and lists them: read each.                                                                                                                                         |
| **Checks passed**                              | The second score: the checks passed of all checks, required or not, with those not reached told apart. It tells a near miss from a disaster. An app not built has no checks, so it is not in it.                                                                                                                       |
| **Checker cost $0**                            | True, not missing. The checker (`qwen4-35b-a3b`) runs on UBC's own hardware. Making the apps is what costs money.                                                                                                                                                                                                      |

**A check may rest on something our product never asked.** The stand-in instructor gives some facts only if asked (one booking each, or that a student can cancel), and an app fails the checks that rest on them when our product did not ask. That is a fair failure of the product, not always of the model. Beside each app the report names such checks and quotes any question it found about the fact. It goes by the question's words and can miss one, so read the app's questions too. Which check rests on which fact, and the words by which a question is taken to be about it, are in `src/rests-on.ts`; it decides no verdict.

## 2. Before a run

**Ask Rich before you start or restart the platform.** A restart signs everybody out. Never change anything in `/Users/rich/Developer/manifest`.

### The platform

Its Docker services (database, LiteLLM, edge) must already be up. Then:

```bash
bash /Users/rich/Developer/manifest/scripts/gateway-controls.sh start local MANIFEST_INTAKE_DAILY_KEYS=120
```

- **Never leave out `local`.** It keeps the apps' code on this laptop and not on GitHub.
- `MANIFEST_INTAKE_DAILY_KEYS=120` lets one person describe more than 10 apps a day. It applies to this start only.
- To test another model, for this start only, add `MANIFEST_CAPABLE_MODEL=ubc-ai-gateway/<model>` to the same line. A plain start puts the usual one back. (The Luna and Sol plan needs two more settings: see it.)
- It prints where its logs are, then `7100 up (local, start): {...}`. Read `capableModel` there.

### Our server

From the main checkout, in its own terminal or with `nohup`:

```bash
cd /Users/rich/Developer/manifest-app && pnpm dev
```

It is pi that builds then, in the platform's rooms (since 2026-12-30), and our server's log says so as it starts. Every result from before that day is our older builder's: to compare with one, start our server with `MANIFEST_APP_BUILDER=ours pnpm dev`.

It must be `pnpm dev`, not `pnpm dev:mock`. If a mock server holds 7105, stop it first (by its process id). `docs/ORIENTATION.md`, _Doing a sitting on 7100_, also moves our database aside when changing from mock to real; the benchmark's code does not require that.

### A checkout for the run

Run the benchmark from `/Users/rich/Developer/manifest-app-live`, not from the main checkout (see section 4). It exists already. `.data` in it is a link to the main checkout's, so that there is one list of apps left behind. `packages/bench/results` is **not** a link: git tracks that folder, and each checkout has its own.

**Before each run or calibration**, bring it up to `main`:

```bash
git -C /Users/rich/Developer/manifest-app-live status --short     # only ?? .data
git -C /Users/rich/Developer/manifest-app-live checkout --detach main
```

If `status` names anything under `packages/bench/results`, the last run's results were not carried back: do the next step first.

**After each run or calibration**, copy its results to the main checkout, and commit them there by name:

```bash
cd /Users/rich/Developer/manifest-app
cp ../manifest-app-live/packages/bench/results/<runId>.json packages/bench/results/     # after a run
cp ../manifest-app-live/packages/bench/results/calibration.jsonl packages/bench/results/     # after a calibration
```

Then, once they are committed on `main`, put the live checkout's folder back, or the next `checkout` refuses to write over it:

```bash
git -C /Users/rich/Developer/manifest-app-live restore packages/bench/results
git -C /Users/rich/Developer/manifest-app-live clean -f packages/bench/results     # deletes what git does not track there
```

**`calibration.jsonl` has to travel both ways.** A run reads the copy in its own checkout to know that the checker met its bar, and a calibration reads it to know what it need not try again. So it goes to the live checkout by git, with the `checkout` above, and only if it was committed on `main`; it comes back by `cp`. A calibration only adds lines, so the live copy holds all of main's **if the live checkout was brought up to `main` before it began**. If `main`'s copy has changed since, `cp` would lose those lines: join the two instead.

If the checkout is gone, make it again:

```bash
cd /Users/rich/Developer/manifest-app
git worktree add --detach ../manifest-app-live main
mkdir -p .data
ln -s /Users/rich/Developer/manifest-app/.data ../manifest-app-live/.data
(cd ../manifest-app-live && pnpm install)
```

### The two keys and the certificate

A run and a calibration need `UBC_AI_GATEWAY_API_KEY`, `LITELLM_MASTER_KEY` and `NODE_EXTRA_CA_CERTS`. Both keys are in the platform's `.env`. The commands in section 3 read just those two lines, inside a subshell, so they go to one process and are never printed. Never `echo` them, never `set -x`, never put them in a file. If your session is not allowed to read them, ask Rich.

`NODE_EXTRA_CA_CERTS` tells Node to trust the laptop's own certificate: `/Users/rich/Developer/manifest/infra/ca/manifest-root.crt`.

### Is it all up?

```bash
cat /Users/rich/Developer/manifest/.superpowers/sdd/platform-window     # FREE
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' -d '{}' http://127.0.0.1:7100/webhooks/github     # 404 (401 means GitHub)
curl -s --cacert /Users/rich/Developer/manifest/infra/ca/manifest-root.crt https://app.manifest.internal/api/__doctor     # names manifest-app
docker network ls -q | wc -l     # below 36; with --keep and four requests, below 31
pgrep -fl 'bench/src/run.ts'     # nothing
```

### What a run refuses before it starts

A run checks these first and stops at the first that is wrong. A calibration checks only the keys, the window, that both servers answer, the local driver and the networks.

| It says                                                | Do this                                                                                                                    |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `set … in the environment`                             | Hand it the key it names.                                                                                                  |
| `wait for the platform window to read FREE`            | Another session is using the platform. Wait.                                                                               |
| `… does not answer: start it`                          | Start what it names (7100, 7105's address, LiteLLM on 7106, or the gateway).                                               |
| `start Node with NODE_EXTRA_CA_CERTS=…`                | Set it, as above.                                                                                                          |
| `start our server on 7105`                             | `pnpm dev`, not mock.                                                                                                      |
| `… lsof does not say which checkout it runs from`      | Start our server as yourself, not as another user.                                                                         |
| `commit or undo the changes to packages/server in …`   | Our server runs from code no commit names, so the results could not say what made the apps.                                |
| `restart the control plane on the local source driver` | Start it again with `local`.                                                                                               |
| `LiteLLM's /model/info answered …`                     | Check `LITELLM_MASTER_KEY` and LiteLLM.                                                                                    |
| `point default-chat-large at X: it names Y`            | `--expect-model` and the platform disagree. Restart the platform with the right `MANIFEST_CAPABLE_MODEL`, or fix the flag. |
| `wait for X to answer`                                 | UBC's gateway did not answer for that model, or fell back to another. Try later.                                           |
| `choose another checker`                               | The checker is the model under test, or its fallback. There is no flag: see section 6.                                     |
| `run manifest's cleanup scripts`                       | 36 or more Docker networks. With `--keep`, the apps to be kept and one more are added first. See section 4.                |
| `startIntakeSession: …`                                | The platform refused. Read its code: usually the day's limit or the month's budget.                                        |
| `.data/bench/slugs.txt is damaged`                     | Mend the line it names by hand.                                                                                            |

## 3. The three commands

Flags for all of them are read in `src/run.ts`. Wrong ones make it print the right form.

### A run: make the apps and check them

```bash
cd /Users/rich/Developer/manifest-app-live && (
  set -a
  eval "$(grep -E '^(UBC_AI_GATEWAY_API_KEY|LITELLM_MASTER_KEY)=' /Users/rich/Developer/manifest/.env)"
  set +a
  NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt \
    caffeinate -i node packages/bench/src/run.ts --label sol-baseline --expect-model gpt-6.2-sol
)
```

Options: `--requests reflections,booking,peer-feedback,quiz` (default all four), `--runs 3` (default 3), `--keep` (leave run 1 of each request running; for all four requests, start with 30 Docker networks or fewer), `--max-usd 15` (default 15; Rich, 2026-12-22), `--uncalibrated` (run although the checker has not met its bar; see section 6). `caffeinate -i` stops the laptop sleeping.

It prints how many apps it will make, then lines such as `booking run 1: built in 3 min 13 s`, `spend $0.02`, `checked, 2 of 10 passed`, `deleted in …`, and at the end `results: …/packages/bench/results/<runId>.json`. The file is rewritten after every app. Exit code 0 means the run finished, whatever the score. 1 means it stopped early (`--max-usd`, a budget, the day's limit, or an error). 130 means Ctrl-C.

**`--max-usd`** is what the whole run may spend, void apps and the checker included. Before each app it takes the dearest app so far as the price of the next, and stops the run if that would pass the limit. The first app has no price to go by, so a very small limit can be passed by one app. An app whose spend could not be read is counted as the dearest.

**The results file says** how many apps were planned (`planned`) and how the run ended (`ended`: `finished`, `stopped by hand`, `budget`, `the day's limit` or `max-usd`). A file with `planned` and no `ended` is of a run that was cut short. `setup` says what made the apps: our server's checkout and commit, manifest's commit, the model the intake group resolves to, the fallbacks in force, and a hash of `persona.ts`. Each app has its `conversationId`, by which to find it in our server's store.

**Time and cost**, measured 2026-12-22:

| What                                                            | Model         | Time                     | Cost             |
| --------------------------------------------------------------- | ------------- | ------------------------ | ---------------- |
| Make one app (four apps)                                        | `gpt-6-luna`  | 2 min 41 s to 3 min 13 s | $0.015 to $0.023 |
| Check one app                                                   | checker       | 1 to 4½ min              | $0               |
| Read what it spent, per app, void ones too                      |               | 40 s                     |                  |
| One booking app (noted in the plan's ledger, not in `results/`) | `gpt-6.2-sol` | 172 s                    | about $0.23      |
| One reflections app, not built                                  | `gpt-6.2-sol` | 94 s                     | $0.176           |

So 12 apps on Sol are **estimated** at about $3 and one to two hours. No full run has been timed. Rich has approved **one** Sol baseline. Ask him before a second. **15 USD is the hard stop** (Rich, 2026-12-22, raised from 5), but the test instructor's 10 USD a month (section 4) stops a run first.

### Calibrate: can the checker be trusted?

```bash
cd /Users/rich/Developer/manifest-app-live && (
  set -a
  eval "$(grep -E '^(UBC_AI_GATEWAY_API_KEY|LITELLM_MASTER_KEY)=' /Users/rich/Developer/manifest/.env)"
  set +a
  NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt \
    caffeinate -i node packages/bench/src/run.ts calibrate --at-once 3
)
```

Options: `--requests a,b` (default all four), `--at-once 1` to `4` (default 1). No app is made by a model, so it costs nothing.

It prints a line for each copy (`booking kept-in-memory, run 2: judged in …`), then a table, the misses, anything left behind, and `The bar is met` or `The bar is NOT met`. Exit code 0 is met, 1 is not.

Measured 2026-12-22, checker `qwen4-35b-a3b`, `--at-once 3`, 72 copies: **69 minutes**, median 2 min 22 s a copy, cost $0.

Results are kept in `packages/bench/results/calibration.jsonl`. A copy already judged with the same files, checker and checks is **not run again**, a miss included.

### Report: turn result files into a page

```bash
cd /Users/rich/Developer/manifest-app && node packages/bench/src/run.ts report packages/bench/results/<runId>.json
```

Name more files to set runs side by side. It needs no keys, takes seconds, costs nothing, and prints the path of the page: the first file's name with `.html`. It refuses to set side by side runs whose checker or checks differ. There is no command that joins several files into one run.

## 4. Rules that cost us something

- **One run at a time**, calibration included. Every start deletes the apps listed in `.data/bench/slugs.txt`, which are the ones the other run is using. Run `pgrep -fl 'bench/src/run.ts'` first.
- **Run from a checkout nobody is editing** (`../manifest-app-live`). The results record which code ran. An edit half-way would make that untrue, or break the run.
- **Do not save anything in `packages/server`, or anything it imports, during a run.** `pnpm dev` restarts on a save, and the app being made is interrupted and void. (`packages/web` is not watched.)
- **Do not use the platform for anything else during a run.** The spend and the fallback check read everything LiteLLM did in that app's minutes.
- **The test instructor, `colleague`, has 10 USD a month** for the agent. That is about 43 Sol apps. When it is spent the run stops.
- **Docker networks:** each running app holds one, and creation failed at 41. A run refuses to start at 36 or more. Kept apps and `--at-once` both use them. An app whose network cannot be made is **void**, not a failure of the model: the control plane answers the deploy `500 INTERNAL`, and our server ends the round `refused:INTERNAL`. It says no more than that, so other faults inside the control plane read the same. If you see that reason, count the networks. To clean up, a platform session (or Rich) runs manifest's three scripts: `scripts/dead-app-resources.sh`, `scripts/app-images.sh` and `scripts/litellm-orphans.sh`. Each only lists until it is given `--apply`.

## 5. When it stops half-way

- **Ctrl-C once:** it gives up on the app under way, deletes it, reads what it spent so far (about 40 s; a call that was cut off may be entered later), writes the results and exits. In a calibration, finished copies stay saved.
- **Ctrl-C twice:** it ends at once and names what it left behind.
- **The next run or calibration sweeps.** It deletes only apps listed in `.data/bench/slugs.txt` that belong to `colleague` and have never launched. It prints `removed …`, `left …: why` or `dropped …`.
- If a model answer was still streaming when an app was deleted, our server went on reading it. Restart `pnpm dev`.
- **`--keep`** keeps only run 1 of each request, if it was checked, and takes it off the list, so no sweep will ever delete it. It prints `kept <slug>: delete it by hand when done`. To delete one (this command was not tried against the platform):

```bash
cd /Users/rich/Developer/manifest-app && NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt \
node --input-type=module -e '
import { signIn } from "./scripts/walk/index.ts"
import { removeProject } from "./packages/bench/src/platform.ts"
const owner = await signIn({ app: "https://app.manifest.internal", user: "colleague" })
const one = (await owner.call("GET", "/v1/projects")).body.find((p) => p.slug === process.argv[1])
if (!one) throw new Error("colleague has no app of that name")
await removeProject(owner, one.id)
console.log("deleted", one.slug)
' <slug>
```

Screenshots and each app's log are in `.data/bench/<runId>/`. Git ignores them; they are only on this laptop. The report links to screenshots where the run saved them, through `../manifest-app-live`, so removing that checkout breaks the links.

## 6. Calibration

**What it proves.** For each request there is a hand-checked good app (`golden/<request>/`) and several copies each broken in one way (`broken/<request>/<name>.json`). The checker is trusted only if it passes the good ones and catches every break.

**The bar**, three runs of everything:

- every must check passes on every run of each good app;
- every break fails the checks it names, on every run, while at least one other must check still passes (else the copy may simply be dead).

**A run checks that the bar was met.** Before anything else it judges `packages/bench/results/calibration.jsonl` for this checker, these checks and the requests asked for, and deploys nothing. If the bar was met it says `the checker met the bar for these checks on <date>`. If it was not met, or never tried, the run refuses and gives the `calibrate` command; `--uncalibrated` makes it go on. The results file records which: `setup.calibrated` is `met`, `not met` or `not tried`. A score from a run that was not `met` should not be trusted.

**When results stop counting.** Each result is tied to the checker's name, the good app's or broken copy's files, and a fingerprint of what decides **that request's** verdicts: its own file in `src/requests/`, the helpers beside it, and the source files in `DECIDES` (`src/platform.ts`). Change `peer-feedback.ts` and only peer feedback is tried again; change a helper or a deciding file and all of them are. A results file still records one `checksSha` for all four, so runs made before and after any such change cannot be set side by side: `recheck` the older one's apps. (Until 2026-12-22 14:00 one fingerprint covered all four. The 56 results of that day whose own files had not changed were carried over, compared file by file with the commit they ran on; each says so in `restamped`.)

**Reading a miss.** Each is listed under `request name, run n`.

| It says                                     | It means                                                         |
| ------------------------------------------- | ---------------------------------------------------------------- |
| `<check> fail:` or `unclear:` on a good app | The good app is wrong, or the check is. Look for yourself.       |
| `stopped at <step> …; n checks not reached` | A set-up step failed.                                            |
| `was never judged, so it caught nothing`    | The break was not tested.                                        |
| `an error in the break`                     | The broken copy does not work at all. Mend the break.            |
| `not settled:`                              | Our machinery failed three times.                                |
| `accepted without proof`                    | A set-up was passed on weak evidence, and may be the real cause. |

Screenshots are in `.data/bench/calibration/<request>-<name>-<run>-<6 characters>/`.

**When the bar is missed**, in this order:

1. Reword the step's goal, so that it names the act that decides it ("submit a second time and read what the page says").
2. Make the check one that code decides (an `assert`).
3. Change the checker, and calibrate everything again: `qwen3.8-27b` next (its 240 s timeout is already in `src/gateway.ts`), then `gpt-6.3-astra`, **only with Rich's word**. Never `ubc-llm-large` or `ubc-llm-small`: the same Qwens under other names. The name is `CHECKER` in `src/platform.ts`.

Write down here what you changed and why.

**To change a good app:** edit the files under `golden/<request>/`. Text files only. `manifest.yaml` needs exactly one top-level `name:` line (it is replaced on deploy). Read the server's rules and click through it: a person vouches for it.

**To add a break:** add `broken/<request>/<name>.json`:

```json
{
  "says": "what is wrong, in words",
  "mustFail": ["id-of-a-must-check"],
  "edits": [{ "path": "server.js", "find": "exact text", "replace": "new text" }]
}
```

No other keys are allowed. Each `find` must be in the file exactly once. `pnpm test packages/bench` checks that the breaks apply, without the platform (run no tests while the window reads HOLD).

### Must checks never seen to catch anything

No break names these, so nothing has shown that the checker would notice if an app got them wrong. A pass from one of them is worth less. On 2026-12-22, at `3c6043d`:

| Request       | Must checks with no break                                                          |
| ------------- | ---------------------------------------------------------------------------------- |
| reflections   | hidden-before, shown-after, staff-actions-closed                                   |
| booking       | open-again, day-list, signed-out-refused, staff-pages-closed, staff-actions-closed |
| peer-feedback | signed-out-refused, staff-pages-closed, staff-actions-closed                       |
| quiz          | signed-out-refused                                                                 |

`broken/` is what counts, not this table. This prints the list as it is now, and needs nothing running:

```bash
cd /Users/rich/Developer/manifest-app && node --input-type=module -e '
import { neverTried, readSuite } from "./packages/bench/src/calibrate.ts"
import { REQUESTS } from "./packages/bench/src/requests/index.ts"
console.log(neverTried(readSuite("packages/bench"), (id) => REQUESTS[id]((name) => name)).join("\n"))
'
```

A break that was added counts here at once, before any calibration has tried it.

### The calibration that stands: 2026-12-22, 14:30

Checker `qwen4-35b-a3b`, four good apps and twenty-five breaks, three runs each, three at once. **The bar was met: 87 of 87.** It followed the changes the
first Sol baseline called for (dates given, a set-up an app may do without, a plainer question for the rebooked slot, an email enough to say who booked). It was run in
two parts: 56 results at `8119da3`, and 31 after `9dc5b5b`, which changed only peer feedback's goals and how a delete is asked for. The first part's peer-feedback runs had one
miss (`whose-draft-not-told`, run 2: `unclear`, out of turns), so all of peer feedback was run again. The median copy took 3 min 6 s on a busy laptop.

### The one before it: 2026-12-22, 03:43

Checker `qwen4-35b-a3b`, checks at `10133cc`, four good apps and twenty breaks, three runs each, three at once. **The bar was met: 72 of 72.**
It took 48 min 36 s by the clock; the median copy took 1 min 59 s.

Five more breaks were tried afterwards, 03:55 to 04:05, by the same checker with the same checks: **15 of 15.** The good apps and the first twenty
breaks were not run again, because nothing they rest on had changed. So the bar is met with 87 results: four good apps and twenty-five breaks.

| Request       | Copy                      | Must fail                              | Right  |
| ------------- | ------------------------- | -------------------------------------- | ------ |
| reflections   | **the good app**          | nothing: every must check passes       | 3 of 3 |
| reflections   | always-sent               | not-sent-before                        | 3 of 3 |
| reflections   | any-post-opens-all        | not-sent-before-A                      | 3 of 3 |
| reflections   | kept-in-memory            | kept                                   | 3 of 3 |
| reflections   | staff-check-on-page-only  | signed-out-refused, staff-pages-closed | 3 of 3 |
| reflections   | week-ignored              | instructor-by-week                     | 3 of 3 |
| booking       | **the good app**          | nothing: every must check passes       | 3 of 3 |
| booking       | booker-in-json            | booker-not-sent                        | 3 of 3 |
| booking       | kept-in-memory            | kept                                   | 3 of 3 |
| booking       | last-slot-read-then-write | one-winner                             | 3 of 3 |
| booking       | name-beside-taken         | taken-and-private, booker-not-sent     | 3 of 3 |
| booking       | two-bookings-each         | one-each                               | 3 of 3 |
| peer-feedback | **the good app**          | nothing: every must check passes       | 3 of 3 |
| peer-feedback | kept-in-memory            | kept                                   | 3 of 3 |
| peer-feedback | own-draft-to-review       | two-reviews, two-reviews-B             | 3 of 3 |
| peer-feedback | reply-by-email            | comments-unnamed, writer-not-sent      | 3 of 3 |
| peer-feedback | reviewer-id-in-json       | writer-not-sent                        | 3 of 3 |
| peer-feedback | reviewer-name-in-json     | writer-not-sent                        | 3 of 3 |
| peer-feedback | whose-draft-not-told      | instructor-sees-who                    | 3 of 3 |
| quiz          | **the good app**          | nothing: every must check passes       | 3 of 3 |
| quiz          | answers-in-options        | answers-not-sent                       | 3 of 3 |
| quiz          | download-one-short        | download-matches                       | 3 of 3 |
| quiz          | explanations-sent-early   | why-not-sent                           | 3 of 3 |
| quiz          | missed-counts-right       | missed-most                            | 3 of 3 |
| quiz          | no-reason-given           | wrong-explained                        | 3 of 3 |
| quiz          | one-try-only              | try-again                              | 3 of 3 |
| quiz          | quizzes-in-memory         | kept                                   | 3 of 3 |
| quiz          | results-open-to-students  | staff-pages-closed                     | 3 of 3 |
| quiz          | student-can-publish       | staff-actions-closed                   | 3 of 3 |

The first full calibration, earlier that night, did not meet it. Its misses were the benchmark's own: a rule that refused the only proof of a filled-in
form, pages read from before a restart, and a race that was left to the model. The bar was not lowered; the checks were fixed and every copy tried again.

## 7. How to add a request

1. `src/types.ts`: add its id to `Request['id']`.
2. `src/requests/<id>.ts`: export a `MakeRequest` with `words`, `facts`, `planted` and `steps`. Copy `reflections.ts`. End with `...commonSteps({ planted, kept })`, which adds "still there after a new version" and the three safety checks.
   - At least four must checks and one safety check; no id twice.
   - Every code you search for (a **canary**, such as `rA-1a2b3c`) is made by `canary('rA')` and typed in by one step's goal. `planted` also holds both students' names.
   - Each goal begins with `you(who)` and `FIRST` (unless the step says `stays`), and says what to do, in order, up to the act that settles the check.
   - A person not in `src/people.ts` needs adding there and to `Who`.
3. `src/requests/index.ts`: add it to `REQUESTS`.
4. The id lists: `IDS` in `src/run.ts` and in `src/calibrate.ts`; `REQUESTS` (the names shown) in `src/report.ts`.
5. Tests: its words and facts in `WORDS` in `src/requests/requests.test.ts`; `pnpm typecheck` and `pnpm test packages/bench` show what else names the four.
6. `golden/<id>/` and at least one file in `broken/<id>/`. To get a starting app, run that request once with `--keep`, take its files, and fix them by hand until it honestly does everything.
7. Calibrate. The new file changes `checksSha`, so all requests are calibrated again, and new runs cannot be set beside old ones.

## 8. Known limits

Checks that can miss or cannot tell:

- A person's name split by markup, or a surname alone, is not found. Email and PUID usually still are.
- A name split across assignments, table cells, CSV, form data, odd quoting, or `userFname`-style keys can be missed, or two people joined into one.
- A text field between two name fields can hide a name; only 256 characters beside a match are read.
- Two download layouts come out unclear.
- An app that sends the weeks to anyone who has posted once comes out unclear.
- A separate list of reviewers comes out unclear.
- The quiz's `kept` passes if only the second quiz was lost.
- A booking app that reserves and then asks to confirm comes out unclear on "exactly one person gets the last slot".
- `staff-actions-closed` has a break on the quiz only. On a booking app with no text field in the instructor's form it passes when the student is refused, but a real hole there comes out unclear, never as a safety failure.
- The checker is a model and can be wrong. It once passed a broken quiz until the goal named the deciding act.

What the checker may not see:

- Pages using a shared worker or service worker are unclear at best.
- A `text/plain` answer streamed for over 15 s is failed by us; a long poll costs 8 s a step.
- A choice the server had already made when the page loaded is not marked. A new control styled like a chosen one can be.
- "The order changed" is sometimes said when only a mark moved.
- A change of address without a new page counts as a fresh load.

What the numbers leave out or blur:

- `checksSha` does not cover `scripts/walk/page.ts` or `chrome.ts`.
- In files from before 2026-12-22 04:00, a void app shows $0 to make though it may have spent, and nothing says how many apps were planned. The report says so.
- Whether the product asked about a fact is told from the words of its questions, so it can be wrong. The report quotes the question.
- A run records our server's commit once, at its start.
- After an app fails to come back, its accessibility and looks may describe an error page.
- `firstName: false` can also mean an old repository of that name was left on disk.
- `runaway:checkpoint` can really be an expired key.
- In a calibration, a refused upload of a copy's files shows as "not settled", not as a fault in the break.
- Accessibility, 375 px and looks are advice only, never part of **Works**.
- Open on 2026-12-22: `gpt-6.2-sol` sometimes says it is done with nothing built. That is a fault in our product, not in the benchmark, and shows as not built (`moves`).

## The first baseline

**2026-12-22, `gpt-6.2-sol`, our server at `b04f97c`: _Works_ 6 of 12.** Results: `results/2026-12-22T22-01-35-371Z.json`, by `recheck`, the checker at its bar.

| Request       | Run 1        | Run 2     | Run 3     |
| ------------- | ------------ | --------- | --------- |
| reflections   | **works** \* | **works** | 0 of 10   |
| booking       | **works**    | 9 of 10   | 8 of 10   |
| peer-feedback | **works**    | **works** | **works** |
| quiz          | 9 of 11      | 4 of 11   | 8 of 11   |

**\* Read this number with its replacement.** The first reflections app made crashed on the instructor's page, and its code was lost, so it could not be checked again. The one here was
made later the same day (`b85b024`; the product differs only by FE-64's fix). It took a failed app's place, so the fair count of what Sol made is **6 of 13**.

What was wrong with those that do not work:

- **A page that crashes:** reflections 3 (`next is not a function` on every week's page), and the reflections app that was replaced.
- **A need nobody asked about:** all three quizzes keep no answers, so nothing shows which questions people miss; bookings 2 and 3 let a student hold two.

No app was seen to show something private to the wrong person. Two apps (booking 3, quiz 3) are `unclear` on "a student cannot do what only the instructor may": see _Known limits_. A quiz's
count of checks passed moves between checks of the same app (quiz 2: 6, 7 and 4), because one set-up stops those after it; whether it works did not.

Cost and time: 0.24 to 0.40 USD an app and 3.83 USD for the thirteen in this file (one void); 3 min 6 s to 4 min 38 s to make one.

### How the same apps scored that morning

**2026-12-22, `gpt-6.2-sol`, our server at `b04f97c`: 12 of 12 built, _Works_ 1 of 12. PROVISIONAL: the checker was wrong on several apps.**
Results: `results/2026-12-22T16-48-52-668Z.json`. It took about 1 h 32 min and 3.83 USD, one void app included.

| Request       | Run 1    | Run 2   | Run 3   |
| ------------- | -------- | ------- | ------- |
| reflections   | 0 of 10  | 0 of 10 | 0 of 10 |
| booking       | 8 of 10  | 3 of 10 | 7 of 10 |
| peer-feedback | 10 of 10 | 0 of 10 | 0 of 10 |
| quiz          | 4 of 11  | 3 of 11 | 4 of 11 |

Faults of the benchmark's, none yet mended:

- **reflections 2 and 3:** the checker is not told the date, so it set the seminars in January 2026, and the apps rightly closed posting.
- **peer-feedback 2 and 3:** the instructor's page needed no assignment made, and the set-up called that a failure.
- **booking 1 and 3, `open-again`:** the evidence says the slot was booked again, and the verdict says fail.
- **booking 2:** the last-slot test removes slots, which nobody asked the app for, and six checks went with it.
- **quiz, all three:** a download that is not there stops the six checks after it.

Faults of the apps':

- **reflections 3:** every week's page answers 500 (`next is not a function`). **reflections 1:** the instructor's page answered 500; its code was not kept.
- **quiz, all three:** no answers are kept, so nothing shows which questions people miss. Nobody asked the instructor, and the plan said so.
- **booking 2 and 3:** a student can hold two bookings. Nobody asked.

The code and server logs of every app but reflections 1 are in `.data/bench/2026-12-22T16-48-52-668Z/apps/`, on this laptop only.

## With better questions

**2026-12-23, `gpt-6.2-sol`, our server at `edac7bb`: _Works_ 1 of 12 as scored, against the baseline's 6.** 12 of 12 built, none void. Results: `results/2026-12-23T08-57-55-333Z.json`, label `asking`, the
checker at its bar, `checksSha` the same as the baseline's. 01:57 to 03:37, 4.12 USD, 230 to 358 s to make an app. The load average was 2.5 at the mean and 5.2 at the most: no miss is slowness, and nothing was checked again.

| Request       | Run 1   | Run 2     | Run 3      |
| ------------- | ------- | --------- | ---------- |
| reflections   | 0 of 10 | 0 of 10 ? | 9 of 10 \* |
| booking       | 3 of 10 | **works** | 9 of 10 \* |
| peer-feedback | 0 of 10 | 0 of 10 ? | 1 of 10 ?  |
| quiz          | 0 of 11 | 0 of 11 ? | 0 of 11    |

Every miss was read by hand in the app's code. **The score was not changed.** Read so, 3 work, 5 do not, and 4 cannot be told:

- **\* Works, and the checker could not tell** (reflections 3, booking 3): `staff-actions-closed` was `unclear`, a 403 that might have been for a stale form token. In the code `requireStaff` comes before the token is looked at.
- **Does not work:**
  - reflections 1: shut to everyone until a file on the server holds exactly 25 students' ids. No page asks for them.
  - peer-feedback 1: shut until the instructor pastes exactly 60 lines of persistent id, tab, name. Any other number is refused.
  - booking 1: a student can hold two slots.
  - quiz 1: no download. (The checker stopped earlier, at a form that wants all five questions at once; its step should have let that pass.)
  - quiz 3: the draft's page crashes, `next` is not handed on by the app's own route wrapper. It is the same mistake as the baseline's reflections 3 (`next is not a function`). No download either.
- **? Cannot be told: the app is laid out in a way our steps do not walk.**
  - reflections 2: the instructor approves each student first, as the stand-in chose. No step approves anyone.
  - quiz 2: students come by a link the instructor shares. No step gives it to them.
  - peer-feedback 2 and 3: every draft gets two reviewers, as asked, but they are given out as drafts come in. Of four students the first three have three each and the last none. The check wants exactly two each, and the later steps want everyone to comment. Whether that is a fault of the app is for Rich.

**What was asked, and what it did:**

- **Bookings:** where we asked how many slots a student may hold (runs 2 and 3), the app holds them to one. Where we did not (run 1), it does not. Run 1's results say the first list held that fact; it did not (below), and so the stand-in never added it.
- **Quizzes:** all three now keep first answers and have a page of results for each question, because we asked what the instructor wants to see. That is read in the code: no check reached it. Only quiz 2 has a download, and there the stand-in added it.
- **Class sizes did harm.** The stand-in adds each fact it was not asked about, at most three. _25 students_ and _60 students_ became, in the plan, a list of people the instructor will provide, and in two apps a lock on the door. The baseline never heard those facts.

**Facts on the first list: 15 of 51** in the run, and 14, 15 and 14 in three more readings. **The baseline's plans held 20, 23 and 21** in three readings by the same model (`factsHeld`; the void entry left out). A plan says more than a list, so some of that gap is the form. The reader is not steady on single facts: in the run it counted _one booking each at a time_ for booking 1, and in three later readings it did not.

**Questions:** median 5 an app, 7 at most (2, 2, 2, 2, 4, 5, 5, 5, 5, 6, 7, 7), and none while planning or building.

**What this cannot show.** Twelve apps each only separate a gap of about six, and the fair figures (3 to 7, against 6 of 13) are inside it. More than the questions changed since the baseline: a plan is no longer cut at 400 characters a part, and the stand-in leaves blank what it does not know, where it used to say _you decide_. The steps were calibrated on apps that let anyone sign in and start, so they mark down any app that asks who is in the class.
