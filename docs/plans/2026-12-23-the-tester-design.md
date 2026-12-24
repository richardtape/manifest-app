# The tester: design

**DRAFT, 2026-12-23, by `mani-betterapps2`, for Rich to approve. Nothing here is built.** It takes the place of `2026-12-22-trying-its-own-app-design.md` (on the branch `trying-its-own-app`; approved 2026-12-22, built and set aside when pi became the builder), and keeps what Rich decided there.

## Why

Rich, 2026-12-23: *"I don't care about fixing the actual apps being made, I care that the apps are good when built. The lessons we've learned when building and testing, I think, are worth capturing, as part of a 'validation' agent or 'testing' agent or something."*

pi already tries its own work in a real browser, and its apps still had faults that a person met in the first minutes:

| What went wrong | Why the builder missed it | What shows it |
|---|---|---|
| An answer was lost on the way to the plan, so an app took text only | It built what the plan said | The instructor's **own words**, beside the app |
| Signing in led to the wrong page | A real sign-in cannot finish where pi works | **A real sign-in**, on the finished app |
| A rating's numbers were squashed | It had looked, and saw nothing wrong | **Fresh eyes** on every page, on a phone and a laptop |
| *Hide* was on another page than *Next question* | It knew where everything was | **Doing the instructor's job** from start to finish |
| Hidden answers were in the PowerPoint | It checked that the file downloads | **Opening what is downloaded** |

**What success looks like:** when we say an app is built, the instructor uses it for ten minutes and meets nothing broken. A fault we have met once is not met again in a later app.

**Not goals:** proving that an app has no faults; security testing; hundreds of people at once; mending apps already made.

**It has failed if** it changes good apps for the worse, or cries wolf so often that we stop listening.

## Decided by Rich already (2026-12-22), and kept

- The longer wait is accepted.
- A fault that stays, and is confirmed, is *Needs you*.
- Manifest should pay for the trying, the instructor's month for the fixes. *(Until the platform can do that, the person's month pays for both.)*
- On the laptop first. What the try typed stays in the draft until the platform can empty one, which must exist before any instructor relies on this.
- The words on screen, such as *"Using it as your students would"*.

## Approaches considered

| | What it is | Trade-off |
|---|---|---|
| **A. A second pi, told only what the instructor said** *(chosen)* | A fresh pi, in a room of its own with a browser, uses the finished app from outside | Good at browsers, and sees pictures. Costs more than a small model |
| B. The walker we built | A small model presses what code tells it | Cheap, and exact about crashes. It judges poorly, and sees no pictures |
| C. A better checklist for the builder | More lines in pi's instructions | Cheapest, and worth doing. But it cannot see what it does not know it got wrong |

From B we keep the part that is code: it watches what the browser receives, and says for certain that a page crashed.

## How it works

**When:** after the app runs on its draft address, and before we say it is built. First builds at first; changes come later.

**What it is given:** what the instructor wrote; each question, the choices offered and the answer; the agreed list; how they want it to look; the app's address; pretend people to sign in as; and the list of lessons.

**What it is not given:** the plan, the code, or anything the builder said. If the plan lost something, it must be able to notice.

**What it does:**
1. Writes down what each kind of person came to do, from the instructor's words.
2. Does it, as the instructor, as two students, and signed out, with a real sign-in each time.
3. Looks at every page it reaches, at phone and laptop size. Opens every file the app makes.
4. Tries what goes wrong in life: an empty box, the same thing twice, the back button, a second person at the same time.
5. Goes through the lessons that fit this app.

**What it answers,** for each thing: *seen to work*, *broken*, *awkward*, or *could not try*, with a picture and what it did.

### So that it does not cry wolf

**Broken needs a reason and a proof.**

- **The reason** is one of three, and our code checks that it is there: the instructor's own words, an answer or an agreed line, quoted exactly; a check in code, such as a page that crashed; or a lesson. **With none of these it is not broken, only awkward,** however wrong it looks.
- **The proof** is a short browser script the tester writes, which does the steps and fails. Our code runs it again in a clean browser. If it does not fail again, there is no fault.
- **A second opinion.** A script shows what the app does, not that it is wrong. So a fresh model, shown only the quoted words, the steps and the picture, must agree that the app goes against them.

**The scripts are written to last.** They find things by the words a person sees, and make data of their own each time. After a fix, a script may fail because a button moved. Then the tester may mend its steps once. Our code never lets it change the reason or what should be seen. If a script can no longer run, because the app allows a thing only once, the answer is *could not try*, never a fault.

**The builder may answer *"this is not a fault"*,** quoting the instructor's words. The fresh model decides between them. If it is unsure, the fault is dropped, and kept for us to read.

**Awkward is an opinion:** a bare page, a job spread over two pages, a clumsy step. What happens to it is Rich's to decide, below.

### What happens to a fault

pi gets every broken thing together: who did what, what should have happened and in whose words, the picture, and the script. Then the app is built again. The scripts of every fault run again, and those of the main things that worked, at most ten, so that a fix cannot break something else unseen.

**It ends at the first of these:** nothing is broken; two rounds of fixes; 20 minutes. The tester has a session of its own, of at most 2 USD, for all its trying. The fixes come out of the builder's own 5 USD, and when that is used up the instructor is asked, as today.

**If something is still broken,** it is *Needs you*, in plain words. If the tester itself fails, the app is built as today, and we say we could not try it.

**Some faults are ours, not the app's,** such as one in a package that the builder may not change. A lesson can be marked *ours*. Then what it finds goes to us, and never to pi or the instructor.

*Time and cost are guesses until measured.* pi's small apps took 5 to 9 minutes and 0.50 to 0.80 USD to build.

### Where it runs, and what it can reach

pi's rooms are closed: they reach the package mirror and the model, and nothing else. The tester must reach a finished app, so it needs **one narrow opening more**: to the app's address and the sign-in page, by name, and to nothing else at the platform's front door. The console, the platform's API and every other app stay shut. This is a security decision, so the opening is reviewed on its own, and tried from inside by somebody who wants to get out, before the tester first runs.

**The tester's scripts are a stranger's code:** a model wrote them after reading pages we do not control. They run only in a room made for that one run, with the same narrow opening, no key and no model, and never in our server.

**It signs in as the app's owner when the owner is one of the pretend people,** as Rich's test apps are. Otherwise it tries only what students and strangers can do, and says so. An app with helpers borrows the spare pretend staff.

## The lessons

**One file in this repository, a few lines a lesson:** what goes wrong, which apps it can happen to, how to see it, and the date. Never which test app it came from, nor anything from a description we test with.

**A lesson goes to the first of these places where it works for every app:**

1. **Our own code or packages.** The cause is gone, and nobody needs to remember it.
2. **A check in code,** run on every app.
3. **The tester's list.**
4. **The builder's guide,** when it helps to get it right the first time.

**The first lessons:**

| Lesson | Where it goes |
|---|---|
| An answer that points at choices goes on without them | Our code. **Done, 2026-12-23** |
| After signing in, people land on the page they asked for | The sign-in package, 0.1.1, before the tester first runs in a build |
| A page crashes, or its script does | A check in code (from the earlier work) |
| Words too faint, sideways scrolling on a phone, something loaded from another site, a component restyled inside | A check in code (shared with [how an app looks](./2026-12-23-how-an-app-looks-design.md)) |
| Everything they chose or answered can be found in the app | The tester's list |
| What is hidden or deleted is gone everywhere: other pages, files, summaries | The tester's list |
| One job's controls are together on one page | The tester's list, as awkward; the builder's guide |
| Somebody just let in as a helper is told how to get in | The tester's list |
| The home page opens with what people came to do | The tester's list, as awkward; the builder's guide |

**How it grows.** After every test app, and later whenever an instructor tells us something is wrong, we ask one question: *what in our process let this through?* The answer is a line here, or a fix at 1 or 2. When a cause is fixed, its line leaves the list, so the list stays short enough to be read: **at most 30**.

## How we will know

1. **Known faults, without the lessons.** Three apps we already have, whose faults we know, as they stand today: Live Poll (`live-class-responses`), made through the product on 2026-12-23, and the two small ones pi made that evening. Their faults are written down before the first try, in a file the tester never sees. One of the three has none that we know of. The tester gets **no lessons**, so it is not told the answers. Three tries each. We learn what fresh eyes alone can find.
2. **The same, with the lessons.** It should find every known fault at least two times in three.
3. **False alarms.** In all those tries, Rich or a fresh agent reads each *broken*. **The bar: none that is not a fault.** Harmless but odd things are listed beforehand too, so that nobody decides afterwards.
4. **New apps.** The four in the looks design are made with the tester on. Rich uses them. Anything they meet that the tester missed is the measure of it, and the next lesson.

Steps 1 to 3 are 18 tries: about 15 to 35 USD if a try costs 1 to 2. One try on each app comes first, to learn the real price, and we ask again if it would go over 25.

## Order

1. The narrow opening, reviewed. The checks in code, brought over from `trying-its-own-app`. The sign-in package's 0.1.1.
2. The tester by itself, run by hand on the three apps. **Stop here for Rich.**
3. The tester inside a build: faults go to pi and the scripts run again. For Rich and the test accounts.
4. The four new apps, with the looks design.
5. Changes to an app, as well as first builds.

It needs pi working through the product (`2026-12-23-pi-on-this-laptop.md`), whose rooms and browser it uses.

## What it cannot do yet

- **Beyond the laptop, nobody can be the instructor on a draft.** At UBC the app's staff list holds the real person, and only pretend people can sign in to a draft. The platform must solve that first.
- **It leaves what it typed in the draft.** The platform cannot empty one.

## For Rich to decide

**What happens with things that are awkward, not broken.** Recommended: pi gets all of them once, with the first round of fixes or as a round of its own when nothing is broken. It improves what it agrees with, the scripts run again, and the app is never held back for them. It costs one more build, some 2 to 5 minutes. The other choice is to list them for the instructor, who can ask for the ones they want. That is more open, and gives them homework about an app they have not used yet.

## My calls, for you to overrule

- The tester uses the same model as the builder, in a fresh session with none of its thoughts. A different model would miss different things; that is worth trying if step 1 finds too little.
- It never reads the code. A person using the app does not.
