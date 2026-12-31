# pi in the platform's rooms: the trial of 2026-12-30

*By `integrating-pi`, on the branch `pi-rooms-api` at `b57a981`: Task 7 of the platform's plan
`docs/superpowers/plans/2026-12-30-agent-rooms-3-pi-in-a-room.md`. Rich allowed a real model, 25 USD at the most.*

**pi builds real apps in the platform's closed rooms, through our own server and the real edge.** Four pieces of work on 7100,
two of them at once, each to an app that a test instructor and test students used in a real browser. About 3.35 USD in all.

## The paid pieces

| | Yes to draft | Cost, USD | What was tried on the way |
|---|---|---|---|
| *What did you find hardest today?*, a first app | 8 min 7 s | 0.935 | 38 min 32 s in line first; a restart of 7100 in the middle |
| A change: a rating from 1 to 5, and the day's average | 5 min 46 s | 0.734 | Stop in the middle, then Carry on |
| A change: a day's answers as a spreadsheet | 5 min 10 s | with the next, 1.666 | beside the next one for 4 min 31 s |
| Office hours sign-up, a second person's app | 9 min 45 s | | beside the one before |

Each cost is by the person's month, planning included. Describing an app is paid by the platform, and we cannot read it. The time
in line is not counted, and the restart's 51 s are.

## What held
- **In line:** Rich's sentence on the page, to the letter. The room came 3.4 s after another stopped, with nothing pressed.
- **45 idle minutes:** a room stopped by itself after 45 min 18 s, within the platform's look every 30 s.
- **A restart of the platform (8 s):** the room stopped, its files kept. After one press of *Carry on*, the same room, the same session and
  pi's same conversation. Nothing was lost.
- **Stop:** said on the page in 0.2 s; session, pi and room ended within 0.5 s; nothing saved. *Carry on* went on with the same five
  unsaved files.
- **Two at once:** separate networks and volumes, each door with its own calls, neither page with a word of the other.
- **The trial app** kept every word that students had written, through both changes.

## Measured

| | Seen | Limit |
|---|---|---|
| Open a new room; wake a stopped one | 1.3 s; 1.6 s (3.0 and 4.8 at most, on a busy Mac) | 120 s |
| `ended.mjs`, with 8 programs at full work | 0.51 s at most | 1.9 s |
| The whole end of a program | 1.2 s at most | 5 s |
| Memory of the agent's container | 988 MB at most | 4 GB |
| pi's home, with npm's cache | 15 MB | 1 GB |
| The longest line in pi's conversation | 91 kB | 16 MB |
| Refusals at the door | none | |

## Not tried
gVisor, which real instructors need: it was tried once, for one small app, in the spike of 2026-12-23 and 24, and never in these rooms. A room over its 4 GB of disk. A large app, as *Answer in class* (step 4 of the design). A person waiting in line
while two others work with a real model. Midnight itself, in the app that has a deadline at midnight.

## What came of it
- For the platform: FE-66, FE-67 and FE-68 ([`../api-findings.md`](../api-findings.md)).
- Ours: m302 to m309, and two decisions for Rich, who took them the same day ([`../minors.md`](../minors.md)): work now goes on by
  itself after a restart of the platform, and Carry on after a Stop has what is left of the cap.
- **To run the tests in real rooms again:** the platform's `scripts/rooms-test-server.sh`, a pretend model, and
  `MANIFEST_APP_TEST_ROOMS=<its answers file>` with `room.live.docker.test.ts` (`packages/server/src/builders/pi/`).
