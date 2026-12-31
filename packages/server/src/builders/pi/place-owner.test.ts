import { expect, it, vi } from 'vitest'
import { dockerPlace } from './place.js'
import { imageOf, KIT_HERE, pretendDocker } from './pretend-docker.testing.js'

/** What our server's own log and its sweep hold to. Two of our servers on one laptop, each with a store of its own, clear only what is theirs. */
const given = () => ({
  key: ['sk', 'made-up-for-this-test'].join('-'),
  baseUrl: 'http://127.0.0.1:7106/v1',
  model: 'default-chat-large',
  stopped: () => false,
})
const make = (fail?: Parameters<typeof pretendDocker>[0]) => {
  const pretend = pretendDocker(fail)
  const log = vi.fn<(line: string) => void>()
  const place = dockerPlace({
    owner: 'store-1',
    docker: pretend.docker,
    log,
    kit: () => ({ hash: KIT_HERE, image: imageOf(KIT_HERE) }),
  })
  return { ...pretend, place, log }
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

it('one that comes into use as the sweep is at work is not swept: each is asked about just before it goes', async () => {
  const wanted = new Set<string>()
  const { place, containers } = make((args) => {
    // As r1 is taken away, somebody carries on with r2.
    if (args[0] === 'rm' && args.includes('-v')) wanted.add('r2')
    return null
  })
  await place.up('r1', given())
  await place.up('r2', given())
  const said = await place.sweep((run) => wanted.has(run))
  expect(said).toEqual({ gone: ['r1'], left: [] })
  expect([...containers.keys()].sort()).toEqual([
    'mfa-pi-r2-agent',
    'mfa-pi-r2-mongo',
    'mfa-pi-r2-proxy',
  ])
})

it('a proxy that does not start: our log has a few plain words of why, and never the key', async () => {
  const { key } = given()
  const { place, log, proxies } = make((args) => {
    if (!args.join(' ').includes('/v1/models')) return null
    proxies[0]!.why = `proxy: ${key}\u001b[31m no room\n${'at x '.repeat(200)}`
    return { code: 3, out: '', why: '' }
  })
  await expect(place.up('r1', given())).rejects.toThrow('the proxy and the database')
  const lines = log.mock.calls.map(([line]) => line)
  const its = lines.find((line) => line.includes('the proxy said'))!
  expect(its).toMatch(/^pi's place: the proxy said: proxy: \S+ \[31m no room at x/)
  expect(its.length).toBeLessThan(260)
  expect(lines.join('\n')).not.toContain(key)
  expect(its).not.toMatch(/[^\x20-\x7e…]/)
})

it('nor the half of a key, where what the proxy said was cut off', async () => {
  const { key } = given()
  const { place, log, proxies } = make((args) => {
    if (!args.join(' ').includes('/v1/models')) return null
    proxies[0]!.why = `${key.slice(5)} ${'x '.repeat(2_000)}`.slice(0, 2_000)
    return { code: 3, out: '', why: '' }
  })
  await expect(place.up('r1', given())).rejects.toThrow('the proxy and the database')
  expect(JSON.stringify(log.mock.calls)).toContain('the proxy said: x x')
  expect(JSON.stringify(log.mock.calls)).not.toContain(key.slice(5))
})

it('a server with no store’s id has no place: nothing is asked of Docker', async () => {
  const pretend = pretendDocker()
  const place = dockerPlace({ owner: '', docker: pretend.docker })
  await expect(place.up('r1', given())).rejects.toThrow('no name')
  await expect(place.sweep(() => false)).rejects.toThrow('no name')
  await expect(place.down('r1')).rejects.toThrow('no name')
  expect(pretend.asked).toEqual([])
})
