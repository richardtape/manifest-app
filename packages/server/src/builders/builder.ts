import type { Story } from '../agents/stories.js'
import type { Asked } from '../agents/understanding.js'
import type { Changed, Fix } from '../build/round/piece.js'
import type { Model } from '../model/client.js'
import type { Guided } from '../platform/optional.js'
import type { Change, Committed, Unreadable } from '../platform/source.js'
import type { Trace } from '../runtime/trace.js'

/**
 * A BUILDER WRITES THE APP: the first of a round's five steps, and nothing else. The round checks
 * the code holds together, builds it, puts it on the draft address, counts the tries, and says
 * everything the person reads. A builder is given a `Job` and a `Desk`, and answers with `Went`.
 *
 * A round has one or more LEGS: one from its start, and one from each Carry on and each answer it
 * waited for. In a leg the round calls, in this order:
 * 1. `open`, once, when the leg first comes to the writing (a leg may never come to it);
 * 2. `forget`, only when somebody else changed the app since the last `go`;
 * 3. `go`: and again on the same `Working` after a failure, a conflict, or new words of theirs;
 * 4. `agreed`, after a `go` that was done, when their words joined the plan;
 * 5. `close`, once, however the leg ends. It is not called when `open` threw.
 * Never two at once.
 */
export interface Builder {
  /** What `builderNamed` finds it by. Never shown to the person. */
  name: string
  /**
   * Gets ready to work; the work itself starts at `go`. A promise only when there is something to
   * wait for. What it throws, the round says to the person, as what `go` throws.
   */
  open(job: Job, desk: Desk): Working | Promise<Working>
}

/** One leg's work, open. */
export interface Working {
  /**
   * Writes until there is a reason to stop, and says which. Look at `desk.stopped()` after every
   * wait. What the desk or the model throws may be thrown on: the round knows what to say of it.
   * Never put the model's key in an error: errors are logged.
   */
  go(instruction: Instruction): Promise<Went>
  /**
   * Somebody else changed the app: no file you read or wrote is sure to be as it was. `desk.base()`
   * and `desk.paths()` are already the new ones. After a restart of our server nobody can say
   * whether it changed, so a builder that keeps files of its own compares their commit with `base()`.
   */
  forget(): void
  /**
   * Our own commit put their words in docs/plan.md, and this is its whole new text. `desk.base()` is
   * already that commit. Every other file is as it was, unless a `forget` follows.
   */
  agreed(plan: string): void
  /** Lets go of what this leg held. The next leg opens again, with the same `desk.memory()`. */
  close(): Promise<void>
}

/**
 * `report`: what failed, and has had no commit since: a build's words, the draft's, or an import
 * that is missing. Null: begin, or go on. It is the same again after a pause or a restart, until a
 * commit lands.
 * `failures`: on *Try a different way*, what was tried before, a few lines each; else empty.
 */
export type Instruction = { report: string | null; failures: string[] }

/** How a `go` ended. */
export type Went =
  /**
   * What was asked is saved: never before `standing().landed`. `line` says so; `account` is the one sentence for *What changed*;
   * `cannot` is what they asked for that we cannot do, in their words, or null. The person reads all
   * three as they are, so each must pass `wordsRefused` (build/checks/words.ts) first.
   * `heard`: how many of `desk.messages()` you had read. The rest bring another `go`.
   */
  | { kind: 'done'; line: string; account: string; cannot: string | null; heard: number }
  /** `desk.ask` answered `wait`. Their answer starts another leg, and is in `desk.messages()`. */
  | { kind: 'waiting' }
  /** `desk.stopped()` was true. */
  | { kind: 'stopped' }
  /**
   * `save` answered `moved`. The round reads the app again, calls `forget`, then `go`: until then the
   * desk has the old app, and every save is `moved`. The round's third conflict asks the person instead.
   */
  | { kind: 'conflict' }
  /** You gave up, by a limit of your own. `reason`: why the model's answers were refused, if they were. */
  | { kind: 'limit'; reason: string | null }
  /** A refusal nothing here can answer, as the model's client threw it. The same as throwing it. */
  | { kind: 'refused'; error: Error }

/** What is to be made, read once a leg. Nothing in it is a credential. */
export interface Job {
  kind: 'first' | 'change' | 'fix'
  /**
   * Theirs, in order: what this conversation began with; then, for a change, what they asked since.
   * For a fix, the one line is ours, and names it: see `fix`.
   */
  words: string[]
  /** What we asked before the work, and what they said: `answer` null, left to us; `usual` our guess, or ''. */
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
  /** The round sets it to 0 for a new try, for new words of theirs, and for a Carry on after `limit`. */
  moves: number
  /** Your last move, and what it told you. After a failure or a conflict the round writes its own here. */
  last: { kind: string; report: string } | null
  /** The same refusal again and again. The round clears it whenever the work starts afresh. */
  sameRefusal: { reason: string; count: number } | null
  /** How many of `desk.messages()` you have read. */
  heard: number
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
  /** A save landed since the round began, or since what failed last. A `done` before that builds nothing new. */
  landed: boolean
  /** Every save that landed this round, in order. */
  committed: {
    sha: string
    account: string
    changes: { op: 'write' | 'delete'; path: string }[]
  }[]
  /** What failed so far this round: the third of a kind asks the person. */
  tries: { build: number; draft: number; conflict: number }
}

/**
 * WHAT OUR SERVER LENDS A BUILDER while it works, and its only way to the app and to the person. It
 * holds no token, no session's id and no secret's value: the model's key is the one credential here.
 * It is this leg's: use nothing of it after `close`.
 */
export interface Desk {
  /** The run's id: names your trace rows, and anything of yours that outlives a leg. */
  run: string

  /** The commit the next save is made on. */
  base(): string
  /** Every file in the app at `base()`. */
  paths(): string[]
  /** package.json at `base()`, parsed; null when it cannot be read. */
  packageJson(): unknown
  /** One file at `base()`. A file that cannot be read is an answer, never thrown. */
  read(path: string): Promise<{ content: string } | { unreadable: Unreadable }>

  /**
   * Whether a save would be sent back, and why, before anything is sent: the first thing wrong, in
   * words to act on, or null. `save` asks the same, so this is only for knowing sooner. `own` is a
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
   * this commit changes, kept beside its files. `message` is the commit's own.
   */
  save(
    changes: Change[],
    said: { message: string; line: string; account: string },
  ): Promise<Saved>

  /** Shows the person one line of what we are doing now. Null: said; else why it was not. */
  say(line: string): string | null
  /**
   * Asks the person something only they can answer. With a `fallback`, `goOnWith` is it: go on, and
   * if they answer otherwise it comes as a message. With none, `wait`: end this `go` with `waiting`.
   * `secret` is the name the app reads a secret by: always `wait`, and only that it is set ever
   * comes back. `refused`: not asked, and why. Each call is a new question: see `asked()` first.
   */
  ask(
    ask: string,
    fallback: string | null,
    secret: string | null,
  ): { goOnWith: string } | 'wait' | { refused: string }
  /** Everything they wrote or answered this round, in order; it grows while you work. See `Kept.heard`. */
  messages(): { text: string }[]
  /** Every question this round, and what we went on with; null while it waits for their answer. */
  asked(): { ask: string; wentWith: string | null }[]

  /** Why these people may not be staff, or null: only somebody the person named may be. */
  mayBeStaff(emails: string[]): string | null
  /** The instructor, as the app knows them; undefined when they are not one of its people. */
  instructor(): Promise<{ puid: string; email: string } | undefined>

  standing(): Standing
  kept(): Kept
  /**
   * Saves it, and tells the page. Call it after every move. With your last move give `done` too, what
   * `Went` is about to say, so that both are saved at once.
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
   * trace row or `remember`. Take it at `go`, never earlier: after Stop there is none, and reading
   * it throws.
   */
  readonly model: { name: string; key: string; baseUrl: string; client: Model }
  /** Its rows say what happened, never what was said: no prompt, no file's content, no key. */
  trace: Trace
  /** They pressed Stop. Start nothing more, and end the `go` with `stopped`. */
  stopped(): boolean
}
