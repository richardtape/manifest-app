# Three designs to choose from: design

**APPROVED BY RICH, 2026-12-31. BUILT, merged and live on 7105 since 2027-01-01,** by [its plan](./2026-12-31-three-designs.md), which ends with what the first real apps showed. His answers are at the end. A fresh reader has checked it against the code of both repositories. It replaces `2026-12-23-how-an-app-looks-design.md` and its plan of 12-25 (*What we keep of the older plan*, below).

## Why

Rich, 2026-12-31: before the full build, pi makes three genuinely different designs, and the faculty member chooses one. pi then builds the app to it.

- pi settled on its look in 34 seconds and never changed it. We never ask faculty how their app should look, and a brief that says nothing of it came out very plain.
- Choosing is easier than describing.
- **Seeing a page is when somebody notices what is missing.** Rich: the mock-ups will help them refine the plan, so they must *"capture what a (user) might need to want to see or do"*.

**Success:** faculty choose between three that differ in how the app works, not only in colour; some of them put the plan right because of what they saw; and the app they get is recognisably the one they chose.

**It has failed if** somebody thinks a mock-up is a broken app; if the three are one design in three colours; if the built app does not look like the one chosen; or if people wait at a page with nothing to do.

**Not this:** pi improving its own work after the build; designs for a change to an app that exists; new frames for `ubc-web-components`.

## Decided by Rich

1. **Live HTML and CSS, not pictures,** in a sealed frame. Three side by side; each opens at full size, for laptop and phone.
2. **Before you sign in, the front page, and at least one page for each kind of person who uses the app: 3 to 7,** the same pages in all three designs. *Before you sign in* is what anybody sees who opens the app's address: what the app is, who it is for, and one clear way to sign in. It is not the front page, which is for somebody signed in. **It is where a design may show off** (Rich): *"more adventurous and showy … It still needs to represent the vibe of the design, but first impressions matter."* The working pages stay calm. Told only what such a page is for, pi drew a plain one: it has to be asked for more. An app that nobody signs in to has no such page, so 2 to 6. *(Added by Rich in the test build.)*
3. **We draw while the plan is written and read.** They agree the plan, then choose. Choosing starts the build.
4. **None quite right?** They say what to change in their own words. Two redraws at most. *Choose for me* is there. There is no *three more*.
5. **One optional box about looks,** where they name the app, filled in for them when their description speaks of looks.
6. **One of the three is like UBC by default.** `ubc-web-components` is offered for all three.
7. **They must know that these are still mock-ups:** for the feel, and for checking that everybody can see and do what they need.
8. **Drawing is a piece of work of its own,** before the build (approach A).

## The trial, 2026-12-31

Three sets of three, by the real pi in the platform's closed rooms. 6.46 USD in all, a failed run included.

| | Pages | All three ready | Cost, USD |
|---|---|---|---|
| Booking app, nothing said of looks | 9 | 8 min 34 s | 1.86 |
| Showcase day, six kinds of page | 18 | 8 min 39 s | 2.30 |
| The booking app, on UBC's Qwen | 9 | 35 min 41 s | 1.80 |

- All nine differ in how the app is organised. Rich: *"plenty good enough"*. One run of each, so some of it is luck.
- What made them differ: pi writes eight ways to **organise** the app first, and picks the three that nobody could mistake for one another. Three conversations then draw, one design each, at the same time.
- Twice the pages took no longer, and cost a quarter more.
- Qwen was cut off at its longest answer, twice, and pi ended **with no error and no page**.
- Our components were used in all nine; `ubc-app` in six.
- The prompts, pages, times and runner are in `.superpowers/sdd/three-designs-trial/`, which git ignores. The prompts are the ones to start from.

## The test build, 2026-12-31

One app through the product itself, *Equipment room bookings*, with the drawing done by hand between the plan and the build. Rich chose as the instructor would. About 4.95 USD.

| | | USD |
|---|---|---|
| Three mock-ups, three pages each | the first after 5 min 34 s, all after 6 min 17 s | 2.08 |
| The page before you sign in, plain and then bold | 2 min 43 s; 4 min 46 s | 1.02 |
| The build, from Yes to the draft address | 12 min 48 s, at the first try | 1.81 |

- **The built app is the mock-up, working,** at laptop and phone size: the same layout, words, panels and messages, and the drawing before sign-in with its movement. Drift was the largest risk here, and in this one build there was next to none.
- **What no mock-up showed was designed to match:** adding an item, repairs, and every page while it is empty.
- What pi was given: the pages' sources and pictures, and a page of instructions, in `/job/design`. It heard of the choice in its first prompt.
- **A mock-up changed the plan:** the page before sign-in was Rich's, on seeing them. That nobody could add a camera was found by reading the list, and not by looking.
- **The plan took 30 seconds,** so it hides little of the wait.
- The same description gave much the same three ideas as in the trial.
- **As a student:** no way to the desk in the menu, and nobody's name. The staff page and every staff action answer 403, and the server itself refuses a day already taken, a loan too long, and dates in the past.
- **What it lacks:** a way to cancel a booking, which neither the list nor a mock-up spoke of; and somebody who opens a page that is not for them gets one bare line on an empty page. So the pages drawn never show what a *refusal* looks like.
- Not tried: anything overdue, which needs a day to pass.

## Approaches

| | | |
|---|---|---|
| **A. A piece of work of its own, before the build** *(chosen)* | Its own room, session and Stop. What it makes is kept by our server | Runs beside the plan, and outlives a closed tab. Today's build hardly changes. Most new code |
| B. A first step of today's build | One room and one conversation throughout | A build begins only after Yes, so nothing could be drawn while they read. It complicates Stop, Carry on and restarts |
| C. Our server asks the model for the pages, with no room | As the plan is written | pi could not look at its own pages, and our server would have to open untrusted ones |

## What they see

**Approved by Rich, 2026-12-31.** *We*, everywhere. No model's name, no "pi", no technical word.

**1. Name it.** One more box:
> **Anything in mind for how it looks?** (optional)
> *A colour, a mood, a site you like, or something you don't want.*

It opens with their own words about looks, copied from their description, when there are any. We cannot open a site they name: we go by their words about it.

**2. The plan.** As today, but for the box beside it:
> **Say yes and choose how it looks**
> We're drawing three mock-ups while you read. Next you pick one, and then we build it.
> [Yes, show me the mock-ups] [Not quite — let me correct it]

**The box says how far we are, as it happens** (Rich, 2026-12-31): *"Drawing three mock-ups"*, then *"The first mock-up is ready"*, and so on, so nobody wonders whether anything is going on. In the test build the plan came in 30 seconds and the first mock-up takes 5 minutes or more, so most people will meet this.

**3. The mock-ups.** They come one at a time, each shown as it is ready. Until all have come: *"We're still drawing. You can leave: it keeps going, and the mock-ups will be here when you come back."* **Until the first has come there is also [Build it without them]**: in the trial the first took 6 to 7 minutes, and a line has no end that we can promise.
> **Which one feels right?**
> These are mock-ups: still pages with made-up people and content, and nothing on them works yet. Use them to get the feel right, and to check that everyone can see and do what they need to.

Each has its name, a sentence, small views of its pages, [Look closer] and [Choose this one].

**4. Look closer.** One design at full size: its pages by name, laptop or phone, the other two a press away. **Above the page, always in sight, never inside it:**
> **Mock-up.** Nothing here can be pressed yet. Is everything here that *students* need to see and do?
> Where does all this come from? Who adds it, and who changes it?

The person named is the page's own: *students*, *you*, *judges*. Those questions are asked where they can be answered: the box of step 5 is beside the page. *The second is Rich's yes of 2026-12-31: made-up content hides what is missing. The test's list had no way to add a camera, and the mock-ups, full of cameras, did not show it.*

**5. Something to change.** In both views:
> **Anything missing, or not quite right?**
> *How it looks, or what people should be able to see or do. For example: the first one with the third's colours, or students should also see who has an item.*
> [Change it] [Choose for me]

- **Side by side, they say which one they mean:** *Start from:* the first, second or third, with the one they opened last already picked. In *Look closer* it is the one on the screen.
- ***Choose for me* chooses nothing behind their back.** pi says in its ideas which of the three serves the instructor's words best, and why. We open that one with the reason, *"We'd pick this one: …"*, and they press *Choose this one*.

## When they ask for a change

Their words may be about looks, about what the app does, or both. **A model sorts them, answering in a fixed form; our code acts on that.** They never have to know which it is. They may ask while others are still being drawn: it is drawn next, in the same room.

- **Looks:** we draw one new mock-up from the one they were looking at, with their words. It joins the other three, which stay.
- **What the app does:** the plan and the list are corrected first, by the correction we have today. What changed is shown above the mock-ups, marked as today: *"This also changes what you agreed"*. Then one new mock-up is drawn from the one they meant, with it, and joins the others.
- **The older ones stay, and may still be chosen,** each marked: *"Drawn before your last change. We'd still build what you asked for."* That is true, since where a mock-up and the plan differ, the plan is right.
- **A question only they can answer,** if the corrected plan has one, is asked above the mock-ups, with the fields of today's plan page.
- **Something the app cannot do** is part of the sorting's answer, and said in words we have: *"One thing we can't do yet: … Everything else, we can."* Nothing is drawn for it. *(A correction has no such reply today.)*
- **A change of either kind that needs drawing is one redraw, of two.** A change to the plan that no page would show draws nothing, and does not count.
- After two: *"That's as many mock-ups as we can draw for one app. Choose the closest: you can ask for changes once it's built."* They can still correct the plan.
- **The plan is final when they choose,** and not before. *Choose this one* says yes to the plan as it then stands and to that design together, and only then is anything saved in the app. A window that shows an older plan is refused, as today.

**They correct the plan while we draw** (*Not quite*, on the plan's page): the same sorting says whether it changes who uses the app, or what a page must show. If so, drawing begins again, **once at most**; after that it goes on, and those mock-ups are marked as above. If not, it goes on. This is no redraw of theirs.

## How the drawing works

1. **It starts when the project is made and its token is ours,** at the same moment as the plan. It has the description, the answers, the words in the box, and the agreed list. Somebody who pressed *Name it yourself* has no list: then it waits for the plan, and draws from that. Only for a first app, and only for people whose apps pi builds. Everybody else sees exactly what they do today.
2. **Its own room, and at most 8 USD for one app,** over all its sessions: the three, a beginning again, redraws and restarts. The trial's dearest three were 2.30, and a redraw should be under 1. When the 8 are spent, what is ready is shown, and the change box says what it says after two redraws. It counts towards the person's month like any other work.
3. **Ideas first:** the pages, eight ideas, and three chosen, in a fixed form that our server checks: the pages by the rule above, three designs, and the first like UBC unless their words rule that out. Their words decide over everything.
4. **Three conversations draw at once,** each begun from a copy of the first and writing in a folder of its own. Our server allows one pi in a room today, on purpose (`room-program.ts`): that rule becomes *one for each conversation*.
5. **pi looks at its own pages** at both sizes, and mends them once or twice. It is told to look for its own habits, which the trial showed: tiny capital labels, small tags everywhere, numbered sections, cream paper. *Habits to notice, never things forbidden: when the instructor asks for one, it is right.*
6. **A design is ready only when every page of it exists and passes our check.** One that was cut off goes on, three times at most. One that still has a page missing is not shown.
7. **Each page is frozen in the room, once at each size:** what the browser ended up with, as one file, with styles, fonts and pictures inside it and no script. That is how our components, which are scripts, can be in it.
8. **The room is removed** once all are ready. A redraw opens another, and is given the design it starts from.

**The components are the version that a new app will have.** The trial used 0.5.5, and new apps have 0.3.1. So the platform’s new apps move to 0.5.6 first, or a mock-up could promise what the app has not got.

## Showing a stranger's page safely

What comes out of a room is a stranger's, the freezing included, since that ran in there too. So the wall is ours, twice over:

- **Our server** reads each page with a real HTML parser and keeps only what is on a list: no script, no handler, no form's address, no link that leads anywhere, no frame, no refresh, nothing fetched from elsewhere. It writes its own content policy as the page's first line: nothing may load but styles, fonts and pictures within the page. At most 1 MiB a page.
- **The browser** shows it in a frame with every permission withheld (`sandbox=""`): no script, no form, no window, no way to us or to their session.
- **Tried in Chrome in the trial:** a planted script did not run, a picture from elsewhere was never asked for, and our page was not touched. Links and forms were not tried: they are tests to write, each beside a twin that shows it would otherwise have worked.
- Our own label stands outside the frame, so no page can hide it or pass for ours.
- **Nothing in a mock-up can be pressed, followed, typed in or reached by keyboard,** and the pointer does not change over it. In the test build its links could still be pressed, and jumped about the page: *"that kinda makes things weird"* (Rich). Its words can still be scrolled, and read by a screen reader.

By keyboard and screen reader: each frame has a name, the small views are skipped, and the words of a mock-up can be read.

## What the build is given

- **The chosen design,** in `/job/design/`: its source pages and styles, and the pictures at both sizes. Read-only. pi is told: *this is what they chose. Build every page to it. Where a mock-up and the plan differ on what the app does, the plan is right.*
- **`docs/look.md`,** which pi writes as today, now from the chosen design: its idea, colours, type, how people get about, and the instructor's own words. Every later change reads it and keeps to it, unless they ask for another look.
- What they said on the way, as part of the brief.

We keep the chosen design with the conversation, so that later work on pi improving itself has something to compare with.

## When something goes wrong

| | |
|---|---|
| They close the tab | It goes on. What is ready is there when they come back |
| Our server restarts | Ready designs are kept. One half drawn goes on in its room when they next open the page. That page must then give our server a new token by itself, without a press, and a new token needs a new session |
| They come back after a week | Ready designs are still there. A room is gone after 7 days: an unfinished design is drawn again |
| No room is free | They read Rich's approved sentence: *"We're building a few other apps just now. Yours is in line, and will start by itself."* The plan does not wait |
| One or two designs fail | The others are shown, with nothing said of a failure |
| All three fail | *"We couldn't draw the mock-ups just now. Nothing is lost."* [Try again] [Build it without them] |
| The month's money runs out | What is ready is shown. With none, as the plan says it today |
| They stop at the plan and never return | About 2 USD was spent for nothing. Accepted, for the time it saves everybody else |
| They press *Build it without them* | The drawing stops, and the build is today's |
| They choose before all three are ready | Allowed, from the first one on, and the page says so: *"Like this one? You can choose it now."* The drawing stops, and the build begins (Rich, 2026-12-31) |

One person has one room at a time. So the drawing's room is gone before the build asks for its own, and somebody whose other app is being built waits in line for their mock-ups. **The reverse happens too:** a build gives up its room each time it tries the app, so mock-ups for a second app may take it, and the build waits until they are drawn. Accepted: both say that they are in line.

## What we keep of the older plan (2026-12-23 and 25)

**Kept:** their words count for more than our taste; `docs/look.md`; no UBC logo, crest or wordmark; fonts and pictures come from the app itself; words easy to read, everything by keyboard, and every page at phone size.

**Dropped:** the question *Like UBC / Its own look* and its five pictures; the rule that forms, charts and tables must be our components; the guide of 6,000 characters. All three would narrow what pi may do. *One main job on a page* is already in the platform's guide.

`2026-12-30-a-fresh-critic-design.md` stays as it is, not approved and not needed here.

## What we shall know from it

For each app, in our own records: the time to the first and to the last design, the cost, which one was chosen, how many redraws, and **whether a mock-up changed the plan**. That last is how we learn whether Rich's hope for this is true. Never their words.

## Order of work

1. The platform's new apps move to the current `ubc-web-components`. *A platform change, with one restart of 7100: Rich's yes. The freezer goes into the room with the job, as in the trial, so pi's image does not change and there is no second restart.*
2. The room's side: the freezer, the prompts, three conversations at once, and our check of a page.
3. The server's side: the drawing as a piece of work, what is kept, restarts, and money.
4. The screens, in mock mode with ready-made designs, shown to Rich as they are built. *Mock mode has no pi, so there it is an exception to "only where pi builds".*
5. Changes: the sorting, the plan's correction, redraws, and choosing.
6. The build takes the chosen design.
7. **Stop for Rich:** three apps through the product, about 15 USD. Does each built app look like the one chosen?

## Left to the builder

Tables and columns, names of routes and errors, how pages are stored, the prompts' exact words, and file layout, within the repository's rules.

## Risks

- **The built app drifts from the mock-up.** Not in the one test build, whose design was the most orderly of the three. A bolder one is still to be tried: step 7.
- **Three good ones from one run each may be luck.** Step 7 shows six more.
- **A room for nine minutes for every new app.** With two rooms on this laptop, a busy hour means a line.
- **Two walls around a stranger's page are still ours to get wrong.** Those tests come before any screen shows one.

## Rich's answers, 2026-12-31

1. **The words:** *"yes fine"*.
2. **[Build it without them]**, before the first mock-up is ready: *"agreed"*.
3. **New apps move to `ubc-web-components` 0.5.6,** with the restart of 7100 at a time he chooses.
4. **One test build first,** at most 10 USD, *"through the full pipeline end-to-end"*, and not by *Build it without them*. What it shows goes into the implementation plan.
