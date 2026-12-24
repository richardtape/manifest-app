import { expect, it, vi } from 'vitest'
import { dockerPlace } from './place.js'
import { pretendDocker } from './pretend-docker.testing.js'

/** Two of our servers on one laptop, each with a store of its own, clear only what is theirs. */
const given = () => ({
  key: ['sk', 'made-up-for-this-test'].join('-'),
  baseUrl: 'http://127.0.0.1:7106/v1',
  stopped: () => false,
})
const make = () => {
  const pretend = pretendDocker()
  const log = vi.fn<(line: string) => void>()
  const place = dockerPlace({ owner: 'store-1', docker: pretend.docker, log })
  return { ...pretend, place }
}

it('another server’s of ours is left alone, and one that does not say whose it is', async () => {
  const { place, containers, asked } = make()
  const theirs = {
    state: 'running' as const,
    run: 'r9',
    ours: true,
    exitCode: 0,
    whole: true,
  }
  containers.set('mfa-pi-r9-agent', { ...theirs, store: 'store-2' })
  containers.set('mfa-pi-r8-agent', { ...theirs, run: 'r8', store: '' })
  expect(await place.sweep(() => false)).toEqual({ gone: [], left: [] })
  for (const run of ['r8', 'r9']) {
    await place.rest(run)
    await place.down(run)
    await expect(place.up(run, given())).rejects.toThrow('name')
  }
  expect([...containers.values()].map(({ state }) => state)).toEqual([
    'running',
    'running',
  ])
  expect(
    asked.filter(({ args }) => /^(stop|rm|kill|start|exec)$/.test(args[0]!)),
  ).toEqual([])
})

it('a server with no store’s id has no place: nothing is asked of Docker', async () => {
  const pretend = pretendDocker()
  const place = dockerPlace({ docker: pretend.docker })
  await expect(place.up('r1', given())).rejects.toThrow('no name')
  await expect(place.sweep(() => false)).rejects.toThrow('no name')
  await expect(place.down('r1')).rejects.toThrow('no name')
  expect(pretend.asked).toEqual([])
})
