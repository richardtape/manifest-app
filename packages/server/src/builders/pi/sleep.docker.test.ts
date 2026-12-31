import { afterAll, beforeAll, expect, it } from 'vitest'
import { aRun, docker, KEY, pretendGateway, sh, testPlace } from './docker.testing.js'

/** The laptop slept part-way (Review Focus 4): a container's own clock stands still, and then goes on. */
const id = aRun()
const { place } = testPlace()
let gateway: Awaited<ReturnType<typeof pretendGateway>>
beforeAll(async () => {
  gateway = await pretendGateway()
  await place.up(id, {
    key: KEY,
    baseUrl: gateway.baseUrl,
    model: 'default-chat-large',
    stopped: () => false,
  })
}, 60_000)
afterAll(async () => {
  await place.down(id)
  await gateway.close()
}, 60_000)

it('paused for a minute and let go, all three still answer, and so does a program begun before', async () => {
  const names = ['agent', 'mongo', 'proxy'].map((part) => `mfa-pi-${id}-${part}`)
  const pipe = place.run(id, ['cat'])
  const lines = pipe.lines[Symbol.asyncIterator]()
  pipe.write('before')
  expect((await lines.next()).value).toBe('before')
  await docker('pause', ...names)
  await new Promise((done) => setTimeout(done, 60_000))
  await docker('unpause', ...names)
  pipe.write('after')
  expect((await lines.next()).value).toBe('after')
  await place.there(id)
  const seen = await sh(
    place,
    id,
    `curl -s -m 5 -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:4100/v1/models; (exec 3<>/dev/tcp/127.0.0.1/27017) && echo database`,
  )
  expect(seen.lines).toEqual(['200', 'database'])
  pipe.end()
  expect(await pipe.closed).toBe(0)
}, 90_000)
