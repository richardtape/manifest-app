import { ModelError } from '../../model/client.js'
import { namesakesArgs, oursArgs } from './containers.js'
import type { Docker, Said } from './docker.js'

/**
 * WHAT DOCKER IS ASKED FOR A PLACE, and what its answer means: only place.ts imports this. What a failure means is
 * in a line of our log; what is thrown is for the round.
 */

/** A container of ours, as Docker lists it. */
export interface One {
  id: string
  name: string
  run: string
  state: string
  /** The kit it was made from. */
  kit: string
}
export const runs = (one: One) => !/^(exited|created)$/.test(one.state)

export function asking({
  docker,
  whose,
  log,
  nobodyWaits = false,
}: {
  docker: Docker
  /** The id of our server's store, or it throws. */
  whose: () => string
  log: (line: string) => void
  /** Asked only to tidy: no work waits for the answer, and our log does not say that any does. */
  nobodyWaits?: boolean
}) {
  function away(why: string): ModelError {
    log(
      nobodyWaits
        ? `pi’s containers could not be looked at, and are the next time: ${why}`
        : `pi cannot work, and we wait: ${why}`,
    )
    return new ModelError('MODEL_UNREACHABLE')
  }
  /** What a command that failed means, and a line in the log. No key was in it, so none is in what it says. */
  async function meaning(what: string, { why }: Said): Promise<Error> {
    if (/no such image|unable to find image/i.test(why))
      return away('an image is not here. Run scripts/pi-image.sh, in this checkout')
    const version = ['version', '--format', '{{.Server.Version}}']
    if ((await docker.ask(version, { within: 10_000 })).code !== 0)
      return away('Docker does not answer. Is it running?')
    if (/is not running|no such container/i.test(why))
      return away('its containers have stopped')
    log(`pi's place: ${what} did not work: ${why.trim().slice(-300)}`)
    return new Error(`pi's place: ${what} did not work`)
  }
  async function must(what: string, args: string[], more?: Parameters<Docker['ask']>[1]) {
    const said = await docker.ask(args, more)
    if (said.code !== 0) throw await meaning(what, said)
    return said.out
  }

  /** Ours alone, by both labels. Whatever is done to a container is done by the id seen here. */
  const read = (out: string): One[] =>
    out
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [id = '', name = '', state = '', run = '', kit = ''] = line.split('\t')
        return { id, name, run, state, kit }
      })
  const standing = async (run?: string) =>
    read(await must('looking for its containers', oursArgs(whose(), run)))

  /** Another's with a name of ours is left alone, so this run cannot be up until it has gone. */
  async function nobodyElses(run: string) {
    const out = await must('looking for others of its names', namesakesArgs(run))
    for (const line of out.split('\n').filter((one) => one !== '')) {
      const [name, builder, its, store] = line.split('\t')
      if (builder === 'pi' && its === run && store === whose()) continue
      log(`pi's place: ${name} is not ours, and has a name we need. We leave it as it is`)
      throw new Error('pi’s place: another’s container has its name')
    }
  }

  return { away, meaning, must, read, standing, nobodyElses }
}
