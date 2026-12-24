import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { dockerCommand } from './docker.js'

const folder = mkdtempSync(join(tmpdir(), 'pretend-docker-'))
afterAll(() => rmSync(folder, { recursive: true }))
const script = join(folder, 'docker.mjs')
writeFileSync(
  script,
  `const [, , what, ...rest] = process.argv
  if (what === 'say') { console.log(rest.join(' ')); console.error('why'); process.exitCode = 3 }
  if (what === 'echo') process.stdin.pipe(process.stdout)
  if (what === 'wait') setInterval(() => {}, 1000)
  if (what === 'much') console.error('x'.repeat(100000))`,
)
const docker = dockerCommand([process.execPath, script])

describe('the docker command', () => {
  it('answers what it said, and how it ended', async () => {
    expect(await docker.ask(['say', 'a b'])).toEqual({
      code: 3,
      out: 'a b\n',
      why: 'why\n',
    })
  })

  it('is given its input whole, and answers it whole', async () => {
    const input = 'é'.repeat(2_000_000)
    expect((await docker.ask(['echo'], { input })).out).toBe(input)
  })

  it('one that does not come back is ended, and has no code', async () => {
    const from = Date.now()
    expect((await docker.ask(['wait'], { within: 200 })).code).toBeNull()
    expect(Date.now() - from).toBeLessThan(3_000)
  })

  it('that is not there at all is an answer, never thrown', async () => {
    const none = dockerCommand([join(folder, 'nothing')])
    expect((await none.ask(['version'])).code).toBeNull()
    const open = none.open(['exec'])
    open.write('x')
    expect(await open.gone).toBeNull()
  })

  it('what it says of an error is kept short', async () => {
    expect((await docker.ask(['much'])).why.length).toBeLessThanOrEqual(2_000)
  })

  it('one that stays can say why it ended, as shortly; and nobody need read it', async () => {
    const open = docker.open(['much'])
    expect(await open.gone).toBe(0)
    await expect.poll(() => open.why().length).toBe(2_000)
    const said = docker.open(['say', 'a'])
    await said.gone
    await expect.poll(() => said.why()).toBe('why\n')
  })

  it('stays open both ways, and may be written to after it went', async () => {
    const open = docker.open(['echo'])
    open.write('hello')
    open.end()
    let said = ''
    for await (const part of open.out) said += Buffer.from(part).toString()
    expect(said).toBe('hello')
    expect(await open.gone).toBe(0)
    open.write('late')
    open.end()
  })
})
