import { vi } from 'vitest'
import type { Said } from './docker.js'
import { dockerPlace } from './place.js'
import { imageOf, KIT_HERE, pretendDocker } from './pretend-docker.testing.js'

/** WHAT THE TESTS OF THE PLACE SHARE: one over a `docker` that is not one, with a key, and a log that is kept. */

/** Made up, and shaped like one, so that a command that held it would show it. */
export const KEY = ['sk', 'made-up-for-this-test'].join('-')
export const given = (over = {}) => ({
  key: KEY,
  baseUrl: 'http://127.0.0.1:7106/v1',
  model: 'default-chat-large',
  stopped: () => false,
  ...over,
})
export const make = (fail?: (args: string[]) => Said | null) => {
  const pretend = pretendDocker(fail)
  const log = vi.fn<(line: string) => void>()
  const place = dockerPlace({
    owner: 'store-1',
    docker: pretend.docker,
    log,
    kit: () => ({ hash: KIT_HERE, image: imageOf(KIT_HERE) }),
    laptop: () => ['142.103.1.2', '192.168.1.150'],
  })
  return { ...pretend, log, place }
}
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
export const of = (asked: { args: string[] }[], what: string) =>
  asked.map(({ args }) => args).filter((args) => args.join(' ').includes(what))
