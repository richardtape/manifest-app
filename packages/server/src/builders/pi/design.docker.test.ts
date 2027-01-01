import { afterAll, beforeAll, expect, it } from 'vitest'
import type { Design } from '../job.js'
import { designFiles } from './design.js'
import { aRun, KEY, pretendGateway, sh, testPlace } from './docker.testing.js'

/** THE DESIGN THEY CHOSE, IN A REAL CONTAINER: as large as one may be, for pi to read and not to change. */
const id = aRun()
const { place } = testPlace()
let gateway: Awaited<ReturnType<typeof pretendGateway>>
const LARGE = 3 * 1024 * 1024
const design: Design = {
  ...{ name: 'Week', organised: 'By week.', look: 'Blue.', pages: [] },
  ...{ asked: [], undrawn: [], isOld: false },
  files: [
    ...['a.laptop.png', 'a.phone.png'].map((path) => ({
      path,
      base64: Buffer.alloc(LARGE, 7).toString('base64'),
    })),
    { path: 'fonts/a.woff2', base64: 'aaaa' },
  ],
}

beforeAll(async () => {
  gateway = await pretendGateway()
  const given = { key: KEY, baseUrl: gateway.baseUrl, model: 'default-chat-large' }
  expect(await place.up(id, { ...given, stopped: () => false })).toBe('new')
}, 60_000)
afterAll(async () => {
  await place.down(id)
  await gateway.close()
}, 60_000)

it('is there whole at each `up`, and pi can neither write in it, nor take it away, nor put its own in its place', async () => {
  // At the next `up` all of it is given again, over what is there.
  for (let times = 0; times < 2; times += 1) await place.put(id, designFiles(design))
  const { lines } = await sh(
    place,
    id,
    [
      'cd /job/design; find . -type f | sort',
      'wc -c < a.laptop.png; head -c 24 README.md; echo',
      'for to in README.md a.laptop.png new.html fonts/new.woff2; do (echo x > "$to") 2>/dev/null && echo "wrote $to"; done',
      'rm -rf /job/design 2>/dev/null; mv /job/design /job/other 2>/dev/null; ls /job/design | wc -l',
    ].join('\n'),
  )
  expect(lines.map((line) => line.trim())).toEqual([
    ...['./README.md', './a.laptop.png', './a.phone.png', './fonts/a.woff2'],
    ...[String(LARGE), '# The design they chose:', '4'],
  ])
}, 60_000)
