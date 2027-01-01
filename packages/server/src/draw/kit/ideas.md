Read /job/brief.md. Do not draw yet.

1. Does anybody sign in to it, the instructor included? That is `signsIn`, true or false.
2. Choose the pages, once for all three designs:
   - `welcome.html`, only when somebody signs in: what anybody sees who opens the app's address before they sign in.
   - `front.html`, always: the front page, for somebody who has signed in, or for everybody when nobody does.
   - The main page of each kind of person who uses the app, at least one for each. A screen that a whole room watches counts as a kind of person. Name each file in small letters, as `judge.html`.

   From 3 to 7 pages with `welcome.html`, and from 2 to 6 without: with no room for another, put what they need on the page that suits it best. Two things are not drawn: what a page looks like while it is empty, and what somebody sees who opens a page that is not for them. Give them no page and no idea.

3. Write down eight ideas for how this app could be ORGANISED: what fills the screen, what a person takes hold of, how they get about. An idea is not a colour, a mood or a typeface. Leave out the arrangement you would give any app.
4. Choose three that would never be mistaken for one another, even in grey and with the words blurred. For each say what fills the front page, how people get about, and how much is on the screen at once: no two may share an answer.
5. The FIRST design has the university's own look, unless the instructor's words rule that out: the look, the colours and the type of `ui/theme.css`. It still has its own idea for how the app is organised, as strong as the other two. The other two have a look that grows out of their idea and this subject.

Write /workspace/ideas.json, and nothing else:

{"signsIn":true,"pages":[{"file":"welcome.html","title":"Before you sign in","for":"people new to it"},{"file":"front.html","title":"The front page","for":"students"}],"considered":["eight short lines"],"designs":[{"id":"one","name":"two to four plain words","say":"one sentence to the instructor on what this design is like, at most 140 characters","organised":"how the app is organised, for whoever builds it","front":"","about":"","density":"","look":"its colours, type and space, for whoever builds it"}],"pick":{"id":"","why":"one sentence to the instructor: why this one of the three serves what they wrote best, at most 140 characters"}}

The ids are "one", "two" and "three", and no two designs have the same name.

The instructor reads each `title`, `for`, `name`, `say` and `why`: plain words on what people see and do, never on how it is made. They read `for` in this sentence: "Is everything here that … need to see and do?" So it is a plain plural, such as "students" or "judges", or "you" for the instructor; and "students and judges" for a page they share.

The instructor reads `why` after the words "We'd pick this one: ", so it is the reason alone: never begin it with "We'd choose" or "We'd pick", and leave out the design's name.
