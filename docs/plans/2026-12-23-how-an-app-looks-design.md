# How an app looks: design

**DRAFT, 2026-12-23, by `mani-betterapps2`, for Rich to approve. Nothing here is built.** It replaces the part called *Styles* in manifest's `2026-12-21-skills-and-toolkits.md` (approved 2026-12-22), and the rule *"Never ask how it looks"* in `agents/understanding.ts`. The rest of that plan stands.

## Why

Rich, 2026-12-23, after using the Live Poll made from our installed pieces: *"It works really well"*, but the home page was *"super bare bones"*, and pi's own design, made without our components, *"was really nice"*. Then: *"our 'application frame' is perhaps a little too restrictive"*, and *"we need to ask the instructor about design - do they want the app to feel 'ubc like' or do they want something with more design freedom"*.

What we found when we looked:
- Nothing tells the builder what a home page is for.
- Our guide does say how to arrange a page (`AGENTS.md`, *How a good page works*), and one of its rules probably did harm: *"One main thing on a page … A second main thing is a second page."* Live Poll's presenter must leave the page with *Next question* to see or hide an answer.
- The components are not the obstacle. With only their colours, fonts and corners changed, they carried three very different looks.
- The frame (`ubc-app`) is tight in three places, listed below.

**What success looks like:** an instructor opens their new app and wants to show it to somebody. Two apps made in the same week do not look alike. Everybody can still read and use every page.

**Not goals:** a theme picker, a drawing tool, uploaded logos, restyling apps that already exist.

**It has failed if** an app is pretty and harder to use, or if every app comes out yellow with speech bubbles.

## Pictures

In [`../research/2026-12-23-looks/`](../research/2026-12-23-looks/), drawn by hand to compare: the home page [like UBC](../research/2026-12-23-looks/1-clearly-ubc.png), [in its own look](../research/2026-12-23-looks/2-own-look-with-ubc-mark.png) and [wholly its own](../research/2026-12-23-looks/3-completely-its-own.png), and [the presenter page](../research/2026-12-23-looks/4-presenter-page.png), today's beside one arranged for running a class.

## Approaches considered

| | What it is | Trade-off |
|---|---|---|
| **A. Ask, then let the builder design within a few fixed rules** *(chosen)* | One question. The builder designs the look, and arranges each page around its job, with our components inside | The most character, and the least predictable. We must look at real apps before trusting it |
| B. A set of ready-made looks | The instructor picks one of six | Predictable, but apps look alike, and a look does not fix a badly arranged page |
| C. No components: the builder designs everything | What pi did in the trial | Fine-looking, but each app must get accessibility, charts and tables right by itself |

## 1. We ask the instructor

**One question, on a page of its own, after they agree the list of what people can do, and before the names.** By then they can picture the app, and the names we offer can suit the look. Our page asks it, always in the same words. No model writes it.

> **How should it feel?**
>
> **Like UBC.** UBC's blues, and plain clear type.
> **Its own look.** Colours, type and pictures chosen to suit your app.
>
> *Anything you have in mind? A colour, a mood, a site you like.* (optional)

- *Like UBC* has one small picture. *Its own look* has four, very different from each other, so that none of them becomes the look. They are the same for everybody, and Rich approves them.
- *Leave it to us* is there, as for every question. It means **its own look**.
- Their words count for more than our taste. *"Dark green, like my lab's site"* is followed, unless people could not read it. Then we choose the nearest that they can, and say so. We cannot open a site they name: we go by their words about it, and say that too.
- If they already said how it should look when they described the app, the page opens with that filled in.
- **Later they can change it in their own words,** like any other change: *"make it calmer"*, *"make it look like UBC"*. A change about something else never alters the look.

**In the plan they approve,** one more short part gives the direction, in a sentence: *"Its own look: warm and lively, in dark green, as you asked."* The planner writes it from their choice and words. They can correct it there. The builder must keep to it, and designs the rest: the plan never promises a detail, such as speech bubbles, that nobody has drawn yet. They see the real thing on their draft.

## 2. What the builder may do, and what is fixed

| Pages people **arrive at** | Pages people **work in** |
|---|---|
| Home, joining, the first big screen, sign-in problems | Questions, forms, results, tools for the instructor |
| Open with what people came to do | Arranged around the job, with the next action easiest to find |
| Free layout, headline, pictures and pattern. The frame is optional | The frame, and our components, in the app's colours and type. Calm |

**Fixed in every app, whichever look:**
1. Words are easy to read against what is behind them (WCAG AA), everything works with a keyboard and a screen reader, and pages work at 390 px wide.
2. Forms, choices, charts, tables and answer lists are our components. The app sets their `--ubc-` values and never restyles their insides. *(Live Poll did, and its 1-5 rating came out squashed.)*
3. Fonts and pictures come from the app itself, never from another site. Fonts are open-licence packages from our mirror. Pictures are drawn in code. No photographs, and nobody else's logo.
4. **No UBC logo, crest or wordmark, in either look.** This keeps the approved rule: *"a class tool must not claim to be an official UBC site"*.
5. **One plain line at the foot of the pages people arrive at says whose app it is** (question 1 below).
6. Moving pictures stop for people who ask their device for less movement.

**Are these rules enforced?** On test apps, by automatic checks. On an instructor's app, at first, by the builder: the guide says them, and it checks its own pages. The platform does not yet stop an app that loads a font from elsewhere, or whose words are hard to read. After the test apps we shall know how often that happens, and decide with Rich whether a check should stop a build.

**The app remembers its look** in `docs/look.md`: the instructor's choice and words, then the colours, fonts and idea the builder chose, in under a page. Every later piece of work reads it, so a new page matches the old ones.

## 3. The frame is loosened, not replaced

In `ubc-web-components`, as version 0.2.0, with every page made for 0.1.0 still right:
- **A place in the top bar for something of the app's own,** such as a join code or a *Live* sign.
- **Parts of a page can run from edge to edge.**
- **On a phone the top bar is one line:** the app's name, shortened if it must be, then the app's own thing, then a *Menu* button. The links, the person's name and *Sign out* are in the menu. Today the bar can be three lines.

Rich publishes it. The platform's new apps then move to it, with their guides, before any test app is made. That is a platform merge, with his yes.

## 4. The builder learns to design

One guide, of at most 6,000 characters, given to pi with every app that has the components. It lives with pi's own instructions for now, and moves into the approved plan's catalogue when that is built. Rich judges it, not the benchmark, as that plan already says of styles. It says how to:
- choose a look from what the app is about, not from habit, and name the usual habits to avoid;
- decide what a home page is for, and open with it;
- arrange a working page: what is this person doing, what must they see together, what do they press next;
- carry one look through every page, and write `docs/look.md`.

**The older rule changes with it,** so that the builder never gets two answers. In `AGENTS.md`: *"One main **job** on a page: everything that job needs is on it, and its heading says what."* pi is also told to choose *the plainest thing* when nobody said otherwise. That stays for what an app does, and no longer covers how it looks.

Its examples are three or four small pages with very different looks, so that none becomes the pattern. They are not Live Poll, nor any description we use to test.

**The builder looks at its own pages** in a browser, at laptop and phone size, before it says it is done, and mends what is wrong. pi can do that. Today's builder cannot, so **the question is asked only of people whose apps pi builds**: at first Rich and the test accounts. Everybody else's apps have UBC's look, as now. When today's builder changes an app that pi designed, it reads `docs/look.md` and leaves the look alone. A change to the look itself always goes to pi.

## 5. How we will know

1. **Automatic, on every test app:** contrast, keyboard, no sideways scrolling at 390 px, nothing fetched from another site, no component restyled inside.
2. **Four apps made with pi,** from descriptions Rich writes and nobody working on the guide has read: two in their own look, one like UBC, one with a request in the instructor's words.
3. **Rich looks at them side by side.** Would an instructor be proud to show it? Is each easy to use? Do any two look alike?
4. If they fall short, the guide is rewritten once and the four are made again. After that we stop, and choose again with Rich.

pi's Live Poll cost about 2 USD in the trial. So four apps are about 8 USD, and at most 20 with a second round.

## Order

1. The three changes to the frame, released as 0.2.0, and new apps moved to it.
2. The guide and its examples, and the older rule changed.
3. The question, the plan's new part and `docs/look.md`, for Rich and the test accounts only.
4. The four test apps, made through the product as an instructor would. **Stop here for Rich.**
5. For everybody, when pi is.

Steps 2 to 5 need pi working through the product (`2026-12-23-pi-on-this-laptop.md`). Step 1 needs nothing else.

## For Rich to decide

1. **The line that says whose app it is.** The pictures say *"The University of British Columbia"*, which goes against the rule in 2.4. **Recommended:** *"A class app by Ada Lee, at UBC."* It is true, it tells a student whose app it is, and it does not claim to be UBC's own. The name is the app's owner as they sign in. If they would rather not have their name on a public page, they say so, and it reads *"A class app at UBC."* Several owners: the one who made it.
2. **Which look when they leave it to us.** **Recommended:** its own look, since that is what made the difference. The other answer is like UBC, which is safer and plainer.

## My calls, for you to overrule

- The question has two choices, not three. *Wholly its own* differed only in having no line to say whose it is, and students asked for their CWL should be able to see that.
- Apps that already exist keep their look until somebody asks for a change.
- No photographs, because we cannot check who owns them or who is in them.
