import type { ModelHeard } from '../builder.js'
import type { RoomAsk } from '../rooms.js'
import type { Pipe } from './rpc.js'

/** What the app may ask the models for, as the platform names a data level; null when nobody has said. */
export type Level = RoomAsk['level']

/**
 * WHERE pi RUNS, for each piece of work: pi and the app it tries, a database, and whatever alone holds the model key and
 * passes on what they ask. A run has many legs, and its files, pi's conversations and the database outlive each.
 *
 * THERE ARE TWO: containers of our own, by Docker (place.ts), and one of the platform's closed rooms (room-place.ts).
 * What is said here holds for both, unless it names one. Nothing but those two, and the files they import, knows of
 * Docker or of a room.
 *
 * NOTHING THAT RUNS IT IS THE APP'S FAULT. When Docker or the platform's rooms are away, the image is not there, or it
 * stopped in the middle of a leg, the round waits and tries again by itself, and the page says what it says of that wait.
 * Our server's log has the cause. What is thrown, by Docker: a `ModelError`, MODEL_UNREACHABLE with `fallback` null. By
 * a room: `RoomWait`, `rooms`, also when the platform has removed one that was up; what else the platform refuses of one is
 * thrown as its `PlatformRefusal`.
 */
export interface Place {
  /** Where npm installs from in there, as its lockfiles name it, with its last `/`: the platform's mirror, unsaid. */
  mirror?: string
  /**
   * Makes the run's place, or starts the one it has, and gives it the model key: call it at each `go`. What we ran there
   * before is ended first, pi and the app under trial too; in a room, all that runs there. When it throws, or answers
   * `stopped`, nothing of it was left running, as far as we could reach it: `rest` all the same as you close.
   * - `new`: nothing of the run was there, or nothing we could go on in. Give it the app: `workspace(…).begin`.
   * - `as-it-was`: its files, pi's conversations and the database are as they were left. Docker: were the database's
   *   container gone, an empty one is made, and our log says so. A room: also one whose first `up` did not finish, so
   *   it may have no app yet, which `workspace(…).base` says.
   * - `stopped`: `stopped()` said true while it waited, or as it was made. Nothing of it runs: end the `go` with
   *   `stopped`.
   * - `waiting`, a room alone: there is none for it yet, and this is its place in the line, from 1. Nothing of it
   *   runs. Ask again every few seconds: a place in the line is lost after 30.
   *
   * Docker: at most two runs are up at once, and a third waits here, in the order they came. `key` and `baseUrl` are
   * for Docker, since a room is given the session's own by our side (`Rooms`); `level` is for a room, and so is `model`, the
   * one that pi may ask in it.
   */
  up(
    run: string,
    given: {
      key: string
      baseUrl: string
      model: string
      stopped: () => boolean
      level?: Level
    },
  ): Promise<'new' | 'as-it-was' | 'stopped' | { waiting: number }>
  /**
   * Starts a program in the workspace, as pi's user, with both its ends. After `end()`, `closed` comes within 5
   * seconds, and with a code only once the program and what it started are gone. Null after `end()`: it was not seen to
   * be gone, so nothing may run there before the next `up`, which ends it. A new `pi` first ends what is left of the
   * last one. The app under trial is no part of either: `rest` ends it, and the next `up`.
   * After `end('calmly')`, `closed` may take half a minute, and means the same.
   */
  run(run: string, command: string[]): Pipe
  /**
   * Writes files, over what is there. A path is the workspace's, or an absolute one in /workspace, in /job
   * (root's: pi may read it, and not change it), or in pi's own folder, /home/agent/.pi/agent, which each
   * `up` makes afresh.
   */
  put(run: string, files: { path: string; bytes: Buffer }[]): Promise<void>
  /**
   * Each answer of a model's that was asked for in there, across the run's legs, while it is up. Answers how to stop
   * listening. Docker: the app's under trial too, told apart by their model. A room: pi's alone.
   */
  heard(run: string, on: (answer: ModelHeard) => void): () => void
  /**
   * Before a save is sent, true: from then on only what is in there is sure to have that work. False once it is known
   * whether it landed. The platform clears rooms by itself, and keeps one in doubt for longer: when this throws, it
   * was not told. Docker: nothing to say, since only our own `sweep` takes a place away.
   */
  doubt(run: string, inDoubt: boolean): Promise<void>
  /** The app's data level has changed, which says what models it may ask as it is tried. A room's alone. */
  level?(run: string, level: Level): Promise<void>
  /** That wait, for a leg that finds for itself that nothing can go on in there. Absent: the `ModelError`. */
  wait?(): Error
  /** Throws that wait unless all of it runs: asked when a program ended by itself. */
  there(run: string): Promise<void>
  /** Stops it and keeps it. Well for a run that is not up, or not there. Docker: gives its place of the two back. */
  rest(run: string): Promise<void>
  /** Takes it away with all it kept. Docker: gives its place of the two back. */
  down(run: string): Promise<void>
  /**
   * `down` for every run of ours that `keep` says false for, asked just before each goes. `left`: those that could
   * not go, which our log names and the next sweep finds again. Another server's of ours, by its store, is nothing to
   * us. Docker's alone: a room is the platform's to clear, 7 days after its last use, so there it answers none.
   */
  sweep(keep: (run: string) => boolean): Promise<{ gone: string[]; left: string[] }>
}
