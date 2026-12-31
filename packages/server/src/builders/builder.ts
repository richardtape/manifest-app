import type { Story } from '../agents/stories.js'
import type { Asked } from '../agents/understanding.js'
import type { Changed, Fix } from '../build/round/piece.js'
import type { Model } from '../model/client.js'
import type { Guided } from '../platform/optional.js'
import type { Change, Committed, Unreadable } from '../platform/source.js'
import type { TraceEntry } from '../runtime/trace.js'
import type { Places } from './places.js'
import type { Rooms } from './rooms.js'

/**
 * A BUILDER WRITES THE APP: the first of a round's five steps, and nothing else. The round checks
 * the code holds together, builds it, puts it on the draft address, counts the tries, and says
 * everything the person reads. A builder is given a `Job` and a `Desk`, and answers with `Went`.
 *
 * A round has one or more LEGS. One begins at the round's start, at each Carry on, at each answer it waited for, at each
 * try of our own while no model answers, the platform is away or there is no room, and with the new session when the
 * platform withdrew the last. In a leg the round calls, in this order:
 * 1. `open`, once, when the leg first comes to the writing (a leg may never come to it);
 * 2. `forget`, only when the app is no longer at the commit you knew;
 * 3. `go`: and again on the same `Working` after a failure, a conflict, or new words of theirs;
 * 4. `agreed`, after a `go` that was done, when their words joined the plan;
 * 5. `close`, once, however the leg ends. It is not called when `open` threw.
 * Never two at once. Nothing calls the builder when they press Stop, or write something: it looks, at
 * `desk.stopped()` and `desk.messages()`.
 */
export interface Builder {
  /** What `builderNamed` finds it by. Never shown to the person. */
  name: string
  /**
   * What its model session may cost, in US dollars, and how long. Either used up, the person is asked, and Carry on
   * begins another as large.
   */
  limits: { capUsd: number; durationMinutes: number }
  /**
   * Whether the plan it builds from holds the long half too, *In detail* in docs/plan.md. False: the planner writes
   * none, and a change it plans leaves out the one there was.
   */
  wantsDetail: boolean
  /**
   * Whether it can run npm, so may add a package: package.json and package-lock.json in one commit, held by
   * `packagesRefused` (build/checks/packages.ts). False: the desk lets neither change what is installed.
   */
  mayAddPackages: boolean
  /** The models it can ask, the best first (`modelOf`). An app that may use none is ours' (hand-over.ts). Absent: any. */
  asks?: readonly string[]
  /**
   * Whether it works in a room of the platform's (`Desk.rooms`), which takes only a session that the token of now has
   * started: so with another token the round gives it another session, for what is left of the cap. Absent, it does not.
   */
  inRooms?: boolean
  /**
   * Gets ready to work; the work itself starts at `go`. A promise only when there is something to
   * wait for. What it throws, the round says to the person, as what `go` throws.
   */
  open(job: Job, desk: Desk): Working | Promise<Working>
  /** For one that keeps a place for a run between its legs (`Desk.place`); absent, it keeps none. */
  places?: Places
}

/** One leg's work, open. */
export interface Working {
  /**
   * Writes until there is a reason to stop, and says which. Look at `desk.stopped()` after every wait. What the desk
   * throws, throw on: the round knows what to say of it. So it does of a `ModelError` (see `Refusal`). Anything else is
   * said as a fault of ours, and logged: never put the model's key in an error.
   */
  go(instruction: Instruction): Promise<Went>
  /**
   * The app is not at the commit you knew: no file you read or wrote is sure to be as it was.
   * Somebody else changed it, or a save of ours landed and its answer was lost. `desk.base()` and
   * `desk.paths()` are already the new ones: bring the new files in at the next `go`.
   * After a restart of our server, or a Stop, nobody can say whether it changed: the round is forgotten
   * at both. So a builder that keeps files of its own compares their commit with `base()`.
   */
  forget(): void
  /**
   * Our own commit put their words in docs/plan.md, and this is its whole new text. `desk.base()` is
   * already that commit. Every other file is as it was, unless a `forget` follows.
   */
  agreed(plan: string): void
  /**
   * Lets go of what this leg held. The next leg opens again, with the same `desk.memory()`. The
   * person waits while it does: they are told how the leg ended only after it. What it throws is
   * logged, and changes nothing.
   * The desk shuts in two moments. From when this is called, `save`, `ask` and `say` are refused, so
   * finish or give up a save before the `go` ends; `keep`, `remember` and `trace` still work, to keep
   * your state as you close. Once it has returned, or thrown, those do nothing either.
   */
  close(): Promise<void>
}

/**
 * `report`: what failed, and has had no commit since: a build's words, the draft's, or our own check
 * that every file and package the code loads is there. Null: begin, or go on. It is the same again
 * after a pause or a restart, until a commit lands.
 * Our own check costs no try (`Standing.tries`) and does not set `Kept.moves` to 0, so nothing of the
 * round's ends a builder that keeps failing it: bound it by a limit of your own.
 * `failures`: on *Try a different way*, what was tried before, a few lines each; else empty.
 */
export type Instruction = { report: string | null; failures: string[] }

/** How a `go` ended. */
export type Went =
  /**
   * What was asked is saved. With nothing landed (`Standing.landed`) it is taken as `limit`.
   * `line` says it is written. `account` is the one sentence for *What changed*. `cannot` is what
   * they asked for that we cannot do, in their words, or null. `heard` is how many of
   * `desk.messages()` you had read: the rest bring another `go`. It is taken as `Kept.heard` is.
   * The person reads the first three as they are, so check each with `saidRefused`
   * (build/checks/words.ts). The round does too: a refused line is not shown, a refused account gives
   * way to your last commit's, and a refused `cannot` is dropped.
   */
  | { kind: 'done'; line: string; account: string; cannot: string | null; heard: number }
  /** `desk.ask` answered `wait`. Their answer starts another leg, and is in `desk.messages()`. */
  | { kind: 'waiting' }
  /** `desk.stopped()` was true. */
  | { kind: 'stopped' }
  /**
   * `save` answered `moved`. End the `go` with this: the round reads the app again, calls `forget`,
   * then `go`. Within this `go` the desk has the old app, and every save is `moved`. The round's
   * third conflict asks the person instead.
   */
  | { kind: 'conflict' }
  /** You gave up, by a limit of your own. `reason`: why the model's answers were refused, or null. */
  | { kind: 'limit'; reason: string | null }
  | { kind: 'refused'; error: Refusal }

/**
 * A refusal nothing here can answer: handed back as `refused`, or thrown, which is the same.
 * `desk.model.client` throws the right one. A builder that asks the model some other way makes a
 * `ModelError` (model/client.ts) of its own, by its code:
 * - `MODEL_UNREACHABLE`, `fallback` null: nobody answered. They see that we are waiting, and we try
 *   again by ourselves, for a day at most. `fallback` true or false: an answer began and broke off,
 *   and is paid for. They see that our models cannot be reached, and may Carry on.
 * - `MODEL_STALLED`: no first word, or quiet too long. They are told so, and may Carry on. In a
 *   try of our own that no model has answered yet, it is taken for the same wait, and tried again.
 * - `MODEL_TOO_LONG`: it went on past any answer's length. The same.
 * - `MODEL_BUDGET_EXHAUSTED`: the session's cap, or the month's. The round reads which. For the cap
 *   they may Carry on, with another; for the month they see when it comes back.
 * - `MODEL_KEY_REFUSED`: the key has ended. The round reads why: withdrawn by the platform (a new
 *   session, or they are asked), a person taken off the app, or time, which is said as the cap is.
 * - `MODEL_NOT_AVAILABLE`: this key may not use this model. The same as withdrawn, if it was; else a
 *   fault, with a reference.
 * For want of a room it throws a `RoomWait` (rooms.ts), `line` or `rooms`: it is said as that, and tried again by itself.
 *
 * While no model answers, the round waits and tries again by itself, and only an answer ends that wait:
 * one through `desk.model.client`, or one the builder tells of (`Desk.modelAnswered`). Untold, the page
 * would go on saying that no model answers, and a `MODEL_STALLED` be tried again by itself.
 */
export type Refusal = Error

/**
 * ONE ANSWER THE MODEL GAVE A BUILDER THAT ASKS IT THROUGH A PROXY OF OURS: one line of pi's
 * (builders/pi/kit/proxy.mjs). Never what was asked or answered, nor the key.
 */
export interface ModelHeard {
  /** The model asked, by the platform's name for it. */
  model: string
  /** What the gateway said it cost, in US dollars; null when it did not say, as for a streamed answer. */
  costUsd: number | null
  /** Whether the slower model answered in its place. False too when nobody answered. */
  fallback: boolean
  /** From the asking to its first word, reasoning or tool call; null when none came. */
  firstWordMs: number | null
  /**
   * The longest it then went without another piece, up to its end. The wait for the first word is not
   * in it; null when none came.
   */
  longestQuietMs: number | null
  /**
   * The gateway's: 200 for an answer that came whole. Ours are 502, nobody answered (`firstWordMs`
   * null) or an answer broke off; 504, quiet for 15 minutes; 499, whoever asked went away.
   */
  status: number
  /**
   * For a refusal, the gateway's one word for its kind, where it gave one: only `budget_exceeded` tells a
   * spent cap from too many requests at once, since both are 429.
   */
  refused?: string
}

/** What is to be made, read once a leg. Nothing in it is a credential. */
export interface Job {
  kind: 'first' | 'change' | 'fix'
  /**
   * Theirs, in order: what this conversation began with; then, for a change, what they asked since.
   * For a fix, the one line is ours, and names it: see `fix`.
   */
  words: string[]
  /**
   * What we asked before the work, and what they said. `answer` null: left to us. `usual`: our
   * guess, or '' where none was kept.
   */
  answers: Asked[]
  /** What they agreed the app does, a line each. Empty for an app from before there was a list. */
  list: Story[]
  /** docs/plan.md, as the app holds it. */
  plan: string
  /** docs/stories.md, the same; null for an app that has none. */
  stories: string | null
  /** For a change: what was asked, and what it altered. */
  change: Changed | null
  /** For a fix: what went wrong. */
  fix: Fix | null
  /** `slug` is manifest.yaml's `name`. Neither ever changes. */
  app: { name: string; slug: string }
  /**
   * The blueprint's guide, and the guide of each piece an app may have. `withGuides`
   * (platform/optional.ts) keeps the pieces this app has.
   */
  guides: { pack: string; pieces: Guided[] }
}

/**
 * What a builder keeps from one move to the next, saved with the run, so it is there after a
 * restart. What a move is, is yours to say.
 */
export interface Kept {
  /**
   * The round sets it to 0 when a build or the draft failed, for new words of theirs, and for a Carry
   * on after a third failure or a `limit`. Never for our own check (`Instruction`), or a conflict.
   */
  moves: number
  /** Your last move, and what it told you. The round writes a failure or a conflict here itself. */
  last: { kind: string; report: string } | null
  /** The same refusal again and again. The round clears it whenever the work starts afresh. */
  sameRefusal: { reason: string; count: number } | null
  /**
   * How many of `desk.messages()` you have read. Never taken as more than there are, nor as fewer
   * than you had read.
   */
  heard: number
}

/** A file a commit changed, by its path alone. */
export interface Touched {
  readonly op: 'write' | 'delete'
  readonly path: string
}

/** How a `save` ended. */
export type Saved =
  /** It landed: `saved` is the new commit, and `base()` is now it. */
  | { saved: string; changed: Committed['changed']; warnings: Committed['warnings'] }
  /** Every file was already so, by a commit of ours whose answer was lost. It counts as landed. */
  | { already: true }
  /** Nothing was written. `refused` is in words to act on; `code` is the same for the same refusal. */
  | { refused: string; code: string }
  /** Somebody else changed the app first, and nothing was written. `base()` is still the old one. */
  | { moved: true }

/** Where the round is. */
export interface Standing {
  /** A save landed since the round began, or since what failed last. Before one, never `done`. */
  landed: boolean
  /** Every save that landed this round, in order. */
  committed: readonly {
    readonly sha: string
    readonly account: string
    readonly changes: readonly Touched[]
  }[]
  /** What failed so far this round: the third of a kind asks the person. Our own check is in none. */
  tries: { build: number; draft: number; conflict: number }
}

/**
 * WHAT OUR SERVER LENDS A BUILDER while it works, and its only way to the app and to the person. It
 * holds no token, no session's id, no room's id and no secret's value: the model's key is the one
 * credential here. It is this leg's: use nothing of it after `close`. From when `close` is called, `save` and `ask` are
 * refused (`save` with the code `CLOSED`) and `say` shows nothing and answers null; once it has
 * returned, `keep`, `keepPlace`, `modelAnswered`, `remember` and `trace` do nothing. So it is too when
 * `open` threw. A commit already sent to the platform finishes.
 */
export interface Desk {
  /** The run's id: names your trace rows, and anything of yours that outlives a leg. */
  run: string

  /** The commit the next save is made on. */
  base(): string
  /** Every file in the app at `base()`. */
  paths(): readonly string[]
  /** package.json at `base()`, parsed; null when it cannot be read. */
  packageJson(): unknown
  /** One file at `base()`. A file that cannot be read is an answer, never thrown. */
  read(path: string): Promise<{ content: string } | { unreadable: Unreadable }>
  /**
   * The same file whole, text or not: its bytes, for a builder that keeps a copy of the app. Over
   * 2 MiB it is `too-large`.
   */
  bytes(path: string): Promise<{ bytes: Uint8Array } | { unreadable: Unreadable }>

  /**
   * Whether a save would be sent back, and why, before anything is sent: the first thing wrong, in
   * words to act on, or null. `save` asks the same, so this is only for knowing sooner: but what
   * `save` must ask the platform first, it alone can refuse (an owner in config/staff.json, a hash in
   * package-lock.json that is not the one the app has). `own` is a
   * check of your own, asked after the files' and before the words'.
   */
  check(
    changes: Change[],
    said: { line: string; account: string },
    own?: () => string | null,
  ): string | null
  /**
   * THE ONLY WAY OUT: the changes as one commit, checked by us and then by the platform. `line` is
   * what we are doing now, shown to the person at once, before the commit is made; `account` is what
   * this commit changes, kept beside its files. `message` is the commit's own. Line and account are
   * plain words, of at most 200 characters each (`MOST`, build/checks/words.ts). Here and wherever the
   * person reads your words, trim them first: only an empty text is refused, and spaces would be shown.
   * After Stop nothing is written, and it is refused with the code `STOPPED`. A save already under
   * way when they press it finishes.
   * `lost`: for one sent only to learn whether an earlier save landed, whose answer never came. When that
   * is `already`, these are what is kept and shown as changed, and not the files it was asked with: what
   * that save deleted cannot be sent again.
   */
  save(
    changes: Change[],
    said: { message: string; line: string; account: string; lost?: Touched[] },
  ): Promise<Saved>

  /**
   * Shows the person one line of what we are doing now, of at most 200 characters. Null, or why it
   * was not shown. After Stop it shows nothing, and answers null.
   */
  say(line: string): string | null
  /**
   * Asks the person something only they can answer. With a `fallback`, `goOnWith` is it: go on, and
   * if they answer otherwise it comes as a message. With none, `wait`: end this `go` with `waiting`.
   * `secret` is the name the app reads a secret by: always `wait`, and only that it is set ever
   * comes back. `refused`: not asked, and why; always so after Stop. The question and the fallback are
   * plain words, of at most 300 characters each. Each call is a new question: see `asked()` first.
   */
  ask(
    ask: string,
    fallback: string | null,
    secret: string | null,
  ): { goOnWith: string } | 'wait' | { refused: string }
  /** Everything they wrote or answered this round, in order. It grows while you work: `Kept.heard`. */
  messages(): readonly { readonly text: string }[]
  /** Every question this round, and what we went on with; null while it waits for their answer. */
  asked(): readonly { readonly ask: string; readonly wentWith: string | null }[]

  /** Why these people may not be staff, or null: only somebody the person named may be. */
  mayBeStaff(emails: string[]): string | null
  /** The instructor, as the app knows them; undefined when they are not one of its people. */
  instructor(): Promise<{ puid: string; email: string } | undefined>

  standing(): Standing
  kept(): Kept
  /**
   * Saves it, and tells the page. Call it after every move, and always after a `save`: that a commit
   * landed is itself stored with the next `keep`, or the round's next save, and a restart before it
   * forgets. With your last move give `done` too, what `Went` is about to say, so that both are saved
   * at once. It is checked as `Went`'s is, and not taken while nothing has landed, after Stop, or once
   * `close` is called; `kept` still is. A `cannot` is of at most 120 characters. Trim them first.
   */
  keep(kept: Kept, done?: { account: string; cannot: string | null }): void
  /**
   * Whatever `remember` was last given in this round, or undefined. In this server's memory alone,
   * and never stored: there after a pause and a Carry on, and gone after Stop, a restart, or the
   * round's end. So never the only place of anything you cannot do without.
   */
  memory(): unknown
  remember(what: unknown): void

  /**
   * The model to build with. `client` asks it, and traces and counts each answer; `key` and `baseUrl`
   * are for a builder that asks it some other way. Never log the key, or put it in a file, a prompt, a
   * trace row or `remember`. Take it at each `go`, and keep it no longer: another leg may have another
   * key, and after Stop there is none, and reading it throws.
   */
  readonly model: { name: string; key: string; baseUrl: string; client: Model }
  /**
   * For a builder that asks the model without `client`: each answer the building model gave it, as it
   * ends. One that began ends our wait and is traced and counted, whole or broken off; a refusal, or
   * nobody answering, does nothing to the work (hand that back as `refused`). Give each all the same: it is how
   * we know whether our usual model is well.
   */
  modelAnswered(answer: ModelHeard): void
  /**
   * This run's room on the platform, to run programs in. It is lent after Stop and while you close too,
   * when its `open` alone throws: end your programs, and `rest` it. The leg waits for an `open` under way.
   */
  rooms(): Rooms
  /**
   * Where the builder works on this run, in words of its own, as `keepPlace` last had it: stored with the
   * run, so it is there after a pause, a Stop and a restart. Null until it is kept.
   */
  place(): string | null
  /** Stored at once. Nothing shaped like a credential: that is thrown back. */
  keepPlace(place: string): void
  /**
   * Adds a row to this run's trace. Rows say what happened, never what was said: no prompt, no file's
   * content, no key. A row with anything shaped like a credential is thrown back.
   */
  trace(entry: TraceEntry): void
  /** They pressed Stop. Start nothing more, and end the `go` with `stopped`. */
  stopped(): boolean
}
