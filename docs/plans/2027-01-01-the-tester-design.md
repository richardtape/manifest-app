# The tester, anew: design

**APPROVED by Rich, 2027-01-01, as recommended, with all six answers of section 10. Nothing of it is built.** The try by hand comes first, at most 10 USD, and stops for Rich. It takes the place of `2026-12-23-the-tester-design.md` (approved 2026-12-24 up to its first stop) and of `2026-12-22-trying-its-own-app-design.md` (on the branch `trying-its-own-app`). Checked against the code of both repositories by reading; nothing was run.

**In five lines:**

- When pi says an app is done, a second pi, which was told only what the instructor said, uses it as the instructor and as students.
- **It uses a copy of the app in a closed room, and not the draft.** That is the large change: it needs nothing new from the platform, and leaves nothing behind.
- What it calls broken counts only with a reason, a second run that fails again, and a second look by a fresh model.
- pi mends what is left, for as long as each round leaves fewer faults than the one before.
- First comes a try by hand, at most 10 USD, that could show the idea is wrong.

## 1. Why

Rich, 2026-12-23: *"I don't care about fixing the actual apps being made, I care that the apps are good when built. The lessons we've learned when building and testing, I think, are worth capturing, as part of a 'validation' agent or 'testing' agent or something."*

pi already goes through the brief line by line and tries each thing in a browser before it says that it is done (`kit/SYSTEM.md`, *Done*). Whoever made a thing still sees what they meant.

**Success:** when we say an app is built, the instructor uses it for ten minutes and meets nothing broken. A fault we met once is not met again in a later app.

**It has failed if** it cries wolf, so that pi mends good apps into worse ones; if it finds only what pi had found; or if people wait longer and the apps are no better.

**It is not:** a proof that an app has no faults, a security test, a test with a whole class at once, a judge of taste, or a way to mend apps already made.

## 2. What we know

### The two earlier attempts

| | The walker, 2026-12-22 | The tester, 2026-12-24 |
|---|---|---|
| Idea | A small model presses what code tells it. Only crashes count | A second pi uses the finished app from outside |
| Built | All of it, into the build as a sixth step, behind a switch | By hand alone: a room, a gate to one app, the rules for what counts, a report. About 6,000 lines and 7,400 of tests |
| Tried with a real app | **Three tries of a planned 52**, 0.10 USD | **Never.** No real app, no model, 0 USD of 25 |
| Found | The two crashes that were there, both seen twice. On the good app it finished 1 step of 10 | Nothing. Its tests and reviews used pretend apps |
| Why it stopped | pi became the builder | The gate was to be reviewed before anything ran. The agent asked to do that was stopped by its safeguards. You chose a person to do it, and no verdict is written down |
| Where that is written | `packages/bench/README.md` there, *The pilot* | `.superpowers/sdd/2026-12-24-the-tester/progress.md` there; `reviewed.ts`, where `REVIEWED` is still `null` |

**So nobody knows yet whether a tester finds faults in a real app, what it costs, or how often it is wrong.** Every number below for its time and price is a guess.

**The walker's one lesson:** its list asked for something that the good app did not have, a way to add a week. It looked for it for 40 calls, and the next steps waited on it. A wrong list looks just like a broken app.

### What real apps had wrong

| Fault | Would a fresh pi with a copy of the app see it? |
|---|---|
| They answered "any of these" to text, a link or a file. The app took text | Yes: it has their answer beside the app |
| Hidden answers were in the PowerPoint | Yes, if it opens the file |
| The numbers of a rating were squashed on a phone | Yes, in its pictures |
| *Hide* was on another page than *Next question* | Yes, as clumsy |
| *Where we stand*: no way for the instructor to see today's reasons before the day is over | Yes, by doing the instructor's job |
| *Equipment room bookings*: a page that is not for you is one bare line | Yes, as clumsy |
| *Equipment room bookings*: nobody can cancel a booking | It may say so, but it is no fault: nobody asked for it |
| After signing in, people landed on the wrong page | **No.** But its cause is gone: `ubc-manifest-signin` 0.1.1, in every new app |

### What has changed since

| | Then | Now |
|---|---|---|
| Where pi works | Containers of ours | The platform's closed rooms, for everybody. A room has an empty database, the command that starts an app as Manifest does, and one that gives somebody signed in |
| A room's ways out | The tester's gate was ours | Three: the building model, the app's own AI, and packages (`packages/door`). **None to an app's address** |
| A second piece of work beside the build | None | The drawing: its own room, goes on after a restart, tells stuck from slow, and puts its programs in with the job, so pi's image does not change |
| Models | The large one | Also UBC's own, which are slower |
| The yardstick | Their words, answers and the agreed list | Also the mock-up they chose, and what they asked to change in it |
| Money | 5 USD a piece of work, 40 a month | 10 and 50 |

### What we wished of the platform

| Wish | Today (contract 1.11.0) | With a copy in a room |
|---|---|---|
| Empty a draft's data | No such operation | Not needed |
| Sign in to a draft as the instructor, at UBC | No. Only pretend people get in, and the app's staff list holds the real one | Not needed |
| Charge Manifest for the trying | No. A session is always its person's | Still wished |

### What you decided before, and what becomes of it

| Decision | |
|---|---|
| The longer wait is accepted | **Holds** |
| A confirmed fault that stays is *Needs you* | **Holds** |
| pi gets one go at clumsy things; they never hold an app back | **Holds** |
| Never told the plan, the code, or what the builder said | **Holds.** With one change: the *second look* is told what we said the app cannot do, or it would call that broken |
| A reason, a second run and a second look before anything is broken | **Holds.** It is the best part of the old work |
| Manifest should pay | **Waits**, as before: the person's month pays until the platform can do it |
| It uses the draft, by one narrow way out | **Falls.** A copy needs no way out, no gate and no review of one |
| What it typed stays in the draft | **Falls.** It types nothing there |
| 20 minutes, and two rounds of fixes | **Falls.** You want no arbitrary limits: signs take their place (section 3) |

## 3. How it works

**When:** after *Checking it answers*, and before we say it is built. First apps that pi builds in rooms, to begin with. Changes come later.

1. **pi is done, its work is saved, and the app is on its draft address,** as today. pi's room is stopped and kept.
2. **The tester has a room of its own, with a copy of the app as it was saved.** Our programs start it as Manifest would, with an empty database. It is the same image as pi's, and the same walls.
3. **The tester is given:** all that the instructor wrote, corrections too; each question with its choices and the answer; the agreed list, and the lines they took out; what they said of looks; the chosen mock-up, as pages it can open and pictures; the lessons; and the people it can be.
4. **It is never told** the plan, how the app is made, what pi said, or what was written about the mock-up. The app's files are in the same room, so this is a rule and no wall: our code notes when it opened one, for us to read.
5. **It writes down what each kind of person came to do, and does it:** as the instructor, as two students at once, signed out, and **as somebody the page is not for**, who should be refused plainly and shown a way on. It makes up content, looks at each page on a laptop and a phone, opens every file the app makes, and tries an empty box, the same thing twice and the back button.
6. **It answers, for each thing:** *worked*, *broken*, *clumsy* or *could not try*, with what it did, what it saw and a picture.

**How it signs in:** by the command that pi uses, which leaves behind what a CWL sign-in would. The owner in the app's staff list is the instructor; the students and the stranger are made up. So it works the same for a real instructor at UBC.

**What a copy cannot show:** the real sign-in, live updates through Manifest's own front door, several copies of the app at once, and anything that needs the real value of a secret. Of these, today's steps already check that the app starts, answers and begins a sign-in on its draft address.

### The mock-up, as one thing it compares with

- **Something agreed, and shown in the mock-up, is not in the app:** broken, by the agreed line. The mock-up shows where to look.
- **The app does not look like the one they chose:** clumsy at first, and pi gets it once. See question 4.
- **The mock-up shows something that nobody agreed, and the app lacks it:** no fault, since the plan is right. We count it in our records: it tells us where a mock-up promised too much.
- **The app is more than the mock-up:** never a fault.

### So that it does not cry wolf

**Broken needs all four:**

1. **A reason, which our code checks:** their own words, an answer or an agreed line, quoted exactly; a page that crashed; or a lesson. Without one it is clumsy, however wrong it looks.
2. **A script** that does the steps and ends in the fault.
3. **The script fails again,** run by us after all that the tester started is ended, the saved app is put in anew, and the database is emptied. On the draft this was never possible: there, a thing that an app allows only once could not be tried twice.
4. **A second look** by a fresh model. It sees their words, the steps, the picture and what we said the app cannot do, and not that anybody thinks it broken. Only a clear *yes* counts. A crash needs no second look.

**pi may answer "this is not a fault",** with their words. The fresh model decides between them. If it is unsure, the fault is dropped, and kept for us to read.

### Who mends, and when it ends

- **pi mends, in its own room and conversation.** It gets every fault together: who did what, what should have happened and in whose words, the picture and the script; and the clumsy things, once. When nothing is broken and something is clumsy, that one go is a round of its own.
- **Then the app is saved, built and put on its draft again,** and the tester's room gets the new copy. The scripts of all faults run again, and those of up to ten things that worked, so that a mend cannot break something unseen. If a button has moved, the tester may mend the steps of a script once, and never its reason.
- **It goes on while each round leaves fewer faults than the one before.** It ends when none is left, when a round mended nothing, or when the money for it is used.
- **What is left is *Needs you*,** in plain words, with a way to leave it.

**Stuck or slow:** we look every 5 minutes. A new thing in its report, or a page or a press that the app had not had before, is a sign that it gets on. Two looks with neither, and it is told to write down what it has. One more, and it is ended, and what it found still counts. There is no other limit but the money.

**When the tester itself fails** the app is built, as today, and we say that we could not try it. It is never said as a fault of the app.

### The lessons

One file, at most 30 lessons of a few lines each: what goes wrong, in which apps, how to see it. Six are written, on the branch. One goes, for its cause is mended (landing on the wrong page), and one comes: *somebody who opens a page that is not for them is told so, in the app's own look, with a way back* (clumsy).

After every app that somebody tries, we ask one question: *what in our process let this through?* The answer goes to the first of these that works for every app: our own code or packages; a check in code; the tester's list; pi's guide. Never which app it came from.

### The fresh critic

`2026-12-30-a-fresh-critic-design.md` asks whether an app *looks as they asked*. The tester asks whether it *does what they asked*. It is not approved, and **I recommend to leave it until the tester has run**. Its own advice was to come first, because the tester waited for a review. That reason is gone with the gate, and the chosen mock-up now does part of its work.

## 4. What the instructor sees

A sixth step under the five. The draft address is on the page from the fourth step on, as today. All words are yours to approve; *2026-12-22* marks those you approved then.

| Where | Words | |
|---|---|---|
| The step | *Using it as your students would* | 2026-12-22 |
| Under it | *Using a copy of it as a student and as you, with made-up people and content.* | new |
| Its wait | *This may take 20 minutes or more. You can leave: it keeps going, and this page shows where it got to when you come back.* | new; the number comes from the tries |
| How far it is | *Tried 4 of 11 things so far* | new |
| Beside the draft address, meanwhile | *You can look at it already. We may still change it.* | new |
| In line for a room | *We're building a few other apps just now. Yours is in line, and will start by itself.* | in use |
| When something is broken | *Something wasn't right, so we're fixing it.* | 2026-12-22 |
| When pi has its one go at clumsy things | *We're making a few things easier to use.* | new |
| Built, all seen | *We tried the 7 things you agreed, and saw each one happen.* | 2026-12-22 |
| Built, some not tried | *We saw 6 of the 7 happen. We couldn't try this one:* and the line | 2026-12-22 |
| Built, the tester failed | *It started and answered. We couldn't try it ourselves this time.* | 2026-12-22 |
| Needs you | *One thing isn't right yet: students can't open a week you've added. We tried twice to fix it.* **[Have another go] [Tell us more] [Leave it for now]** | 2026-12-22 |
| Needs you, when no mend was tried | The same, without *We tried twice to fix it.* | 2026-12-22 |

Never *"It works"*. The pictures and the clumsy things are not shown: the instructor has not used the app yet, and it would be homework.

## 5. Time, money and rooms

| | | |
|---|---|---|
| A build by pi, small | 8 to 13 min, 0.60 to 2.60 USD | measured: `research/2026-12-30-pi-in-rooms-trial.md`, the three designs' test build, the rooms' design |
| A large one, *Answer in class* | 29 min, 2.03 USD | measured, 2026-12-23 |
| Three mock-ups | 8 to 9 min, 1.86 to 2.30 USD | measured, on the large model |
| A change by pi, as long as a mend may take | 5 to 6 min, about 0.75 USD | measured |
| A room opened; woken | 1.3 s; 1.6 s | measured |
| **The tester's first go** | **10 to 20 min, 1 to 2 USD** | **guess** |
| **Running its scripts again** | **1 to 3 min** | **guess** |
| **From choosing a mock-up to built, one round of mends** | **25 to 45 min, 3 to 6 USD** | **guess** |
| **On UBC's own models** | **three to four times as long** | **guess, from the drawing: 36 min against 9** |

- **One purse:** the tester spends from the same 10 USD as the build, and at most 4 of it. The build's session can pay for a second room, so there is no second cap to explain. With under 1.50 left it does not begin, and we say we could not try it.
- **The month:** with its mock-ups a first app would come to about 5 to 8 USD. 50 is then some 6 to 10 first apps, where it is 10 to 14 without the tester. Both are reckoned from the table, guesses and all.
- **Rooms:** one person has one at a time, and the laptop has two. pi's room is stopped while the tester works, and the other way round. Each change of room may wait in line when others build, and the page says so. A room is busy about twice as long for each new app.

## 6. What goes wrong

| | |
|---|---|
| They close the tab | It goes on |
| They write to us meanwhile | The tester stops. pi gets their words, with what was already confirmed. Then the app is tried anew |
| They press Stop | As today. The draft stays. Carry on goes on from what was kept |
| Our server or the platform restarts | The report is taken out of the room at each look, and kept. The tester goes on in its room and conversation, as pi does |
| No room is free | They read that they are in line |
| pi ends with no report, as UBC's model ended with no page | It is told to go on, three times at most. Then: *could not try* |
| The copy does not start, though the draft runs | Our fault, and not the app's: *could not try*, and our log says so |
| The app's AI is slow or away | The script waits a minute, then *could not try*. Never a fault |
| A page gives the tester orders | The worst it can do is a false finding, which must still pass the four rules. The room has no more ways out than pi's |
| A mend breaks something else | The ten good scripts run again. What broke counts as a fault. If that leaves no fewer than before, it ends |
| The fault is ours, as in a package | The lesson is marked *ours*. It goes to us, and never to pi or the instructor |
| The month's money runs out | The app is built, and we say we could not try the rest |
| Something needs a day to pass, as *overdue* | *Could not try*. With a copy we could move its clock: later, if it comes up often |

What comes out of the room is a stranger's: read by a fixed form, quoted wherever a model reads it, shown to an instructor only in the one sentence of a confirmed fault, and never logged. That sentence passes the check that pi's own lines do.

## 7. What can be taken from the branch `tester`

**Begin on the new branch and bring files over by copying. Do not merge.** Since it left `main`, 120 commits have come between it and here. Only `main` is ever pushed, never that branch. Half its difficulty was the way out, which goes.

All under `packages/server/src/tester/`. Sizes are lines now, tests apart.

| | Files | Code | Tests |
|---|---|---|---|
| **As they are, or nearly** | `reasons`, `around`, `opinion`, `report`, `settled`, `looks`, `asking`, `ask-gateway`, `told`, `in-words`, `lessons.json`; `kit/looks-rules`, `in-page`, `playing` | 1,570 | 1,510 |
| **Must change** | `given` (now from the build's own job and our store; the mock-up is new), `kit/SYSTEM.md`, `kit/hands`, `play`, `looks` and `taken` (one address, and the room's own sign-in), `proof` (the same room, emptied), `at-work` (signs for minutes, and the drawing's way of starting pi), `trying`, `looking`, `found`, `pages`, `room-lines`, `waiting`, `writing`; the two that write a report for us, and `scripts/try-app.ts` | 2,730 | 3,260 |
| **Falls** | `kit/gate`, `gate-rules`, `shut-network`, `is-shut`, `Dockerfile`, `start-tester`, `agent/`; `room`, `room-args`, `own-rooms`, `opening`, `reviewed`, `tester-kit`, `price`, `command`, `there`; `scripts/tester-image.sh` | 1,720 | 2,600 |

Of *must change*, I expect to write about half anew (a guess).

**From `trying-its-own-app`:** your approved words, the three buttons, and its tests of them as a guide. Its code was written into `round.ts`, which has since been split, so none of it can be copied.

**New, and on neither branch:** the sixth step in the build, its restarts and its money; faults to pi and back; the screens, in mock mode too. **From the drawing** come the patterns for how a room is filled, how pi is started with other instructions, and how stuck is told from slow.

## 8. Order of work

1. **The cheapest try, by hand, with a runner that is thrown away.** About 4 to 8 USD, 10 at most; no product code. Four copies in rooms:
   - the benchmark's good quiz. It should find nothing broken;
   - the same quiz with two planted faults: the count of wrong answers counts the right ones, and students can open the results. It should find both;
   - *Where we stand*, built by pi, with its one known fault;
   - *Equipment room bookings*, beside the mock-up it was built from.

   The quiz was made for our older builder's benchmark: that it starts in a room is likely, and not tried. What is broken, clumsy and harmless in each is written down first. The quiz's list is checked by hand against the good quiz, for the walker's lesson. The second run and the second look are done by hand.

   One go each, so luck plays a part. **STOP 1, Rich. The idea is wrong if** it finds neither planted fault; if, after the second run and the second look, it still calls something broken on the good quiz; or if a go costs over 4 USD.
2. **The parts that judge,** brought over, with their tests. No room.
3. **The tester in a room,** with a pretend pi: the copy, the scripts run again in an emptied room, stuck and slow, restarts, money. A fresh reviewer.
4. **Run by hand from the real code on the three apps that you make for the three designs.** They must be made for that anyway. You write down what you meet before you see what the tester found. **STOP 2, Rich.** The bar: no false alarm, and most of what you met. The real price and time are known here.
5. **Into the build, behind a switch that is off:** the sixth step, faults to pi, the rounds. The screens in mock mode. **STOP 3, Rich, for the screens,** piece by piece as they come.
6. **On for the test accounts, with three new apps,** about 15 to 25 USD. **STOP 4, Rich:** is it on for everybody?
7. Later, each at your word: changes to an app, moving the clock, the critic.

## 9. Approaches

| | For | Against |
|---|---|---|
| **A. A copy of the app, in a closed room** *(recommended)* | Nothing new from the platform. No new way out. An empty database for each run, so a fault can be shown again. Nothing left in the draft. Works for a real instructor at UBC | Does not see the real sign-in, or the app behind Manifest's own address |
| B. The draft itself, through a gate to that one address *(the branch `tester`)* | The real thing, sign-in included | The platform's door must learn a fourth way out, or we keep rooms of our own. A person must review it, and that has waited since December. Leaves made-up content in the draft, which nobody can empty. At UBC nobody could be the instructor |
| C. pi checks itself better: a longer list in its guide, or a fresh pi in the same room that reads only pictures | Cheapest, and no second room | pi has that list already, and the faults above came through. Pictures show no lost answer, and nothing in a file |

**A, because** every fault in section 2 but one could be seen in a copy, and that one was mended at its cause. What B alone can see is small, and can be a check in code later, with no model in it.

**What I am least sure of:** whether a fresh pi finds more than the first one, which has the same tools. Only step 1 can say.

## 10. Questions for Rich

**Answered 2027-01-01: yes to each, as recommended.**

| | | I recommend |
|---|---|---|
| 1 | It uses a copy in a closed room, and not the draft. Agreed? | **Yes.** The gate, its review and the wish to empty a draft all fall away |
| 2 | The try by hand: four goes with a real model in rooms on 7100, 10 USD at most? | **Yes,** before anybody writes a plan |
| 3 | Does *Built* wait until it has been tried? | **Yes.** The link to the draft is there meanwhile, with *We may still change it* |
| 4 | An app that does not look like the mock-up they chose: broken, or clumsy? | **Clumsy at first:** pi gets it once and the app is not held back. In the one test build there was next to no drift. Look again at stop 2 |
| 5 | The person's month pays, up to 4 of the 10 USD, until the platform can charge Manifest? | **Yes** on the laptop. Ask the platform for it before real faculty |
| 6 | The words of section 4? | As they stand |

**My calls, for you to overrule:** it uses the same model as the build; it never reads the code; two students and no more; at most ten good scripts run again.

## What the implementation plan would hold

Written after your yes to this design, and after stop 1, so that it can rest on what the try showed.

- **The facts, measured first:** what a go costs and takes; how long a copy takes to start; whether the large model and UBC's own read the pictures well enough.
- **About ten tasks, each with its tests first:** the judging parts; what the tester is told, with a test that no word of the plan or of pi's gets in; its instructions, with a test that they name no colour, layout or component; the copy and the emptied database; scripts run again; stuck and slow; the step in the build and its rows; faults to pi, and *not a fault* back; the screens; our records.
- **What to attack in review:** a good app called broken; a fault lost without a word; *built* said after a run that failed; a restart in each part of a round; a page that gives orders; a key or a room's id in a row or a log.
- **The switch,** and a test that a build without it is today's to the letter.
- **What we learn from each app,** in numbers alone: how many were called broken, how many were left after each of the four rules, how many were mended, the time and the cost. That says whether to keep it.
- **Your stops,** 2 to 4, with the money for each.
