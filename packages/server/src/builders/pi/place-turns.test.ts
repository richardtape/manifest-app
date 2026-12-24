import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import type { Said } from './docker.js'
import { given, KEY, make, of, wait } from './place.testing.js'

describe('Docker away', () => {
  const away = (args: string[]): Said | null =>
    args[0] === 'version' || args[0] === 'ps'
      ? { code: 1, out: '', why: 'Cannot connect to the Docker daemon' }
      : null
  const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

  it('is the wait the round already has, tried again by itself; the log has the true cause, without the key', async () => {
    const { place, log } = make(away)
    const error = await place.up('r1', given()).catch((one: unknown) => one)
    expect(error).toBeInstanceOf(ModelError)
    expect(error).toMatchObject(wanted)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]![0]).toMatch(/Docker does not answer/)
    expect(log.mock.calls[0]![0]).not.toContain(KEY)
  })

  it('no image is the same, and the log says how to make it', async () => {
    const { place, log } = make((args) =>
      args[0] === 'run'
        ? { code: 125, out: '', why: 'docker: No such image: manifest-app-pi:1.10.0' }
        : null,
    )
    await expect(place.up('r1', given())).rejects.toMatchObject(wanted)
    expect(log.mock.calls[0]![0]).toMatch(/scripts\/pi-image\.sh/)
  })

  it('in the middle of a leg: what is asked next says so', async () => {
    let gone = false
    const { place } = make((args) =>
      !gone ? null : { code: 1, out: '', why: `Cannot connect ${args[0]}` },
    )
    await place.up('r1', given())
    await place.there('r1')
    gone = true
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    await expect(
      place.put('r1', [{ path: 'a.js', bytes: Buffer.from('a') }]),
    ).rejects.toMatchObject(wanted)
  })

  it('and back, with the containers stopped: the same, since the next up starts them', async () => {
    const { place, containers } = make()
    await place.up('r1', given())
    containers.get('mfa-pi-r1-agent')!.state = 'exited'
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
  })

  it.each(['mongo', 'proxy'])('the same when only the %s has stopped', async (part) => {
    const { place, containers } = make()
    await place.up('r1', given())
    await place.there('r1')
    containers.get(`mfa-pi-r1-${part}`)!.state = 'exited'
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    containers.delete(`mfa-pi-r1-${part}`)
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
  })

  it('gives the place back, so that the next may have it', async () => {
    let gone = true
    const { place } = make((args) => (gone ? away(args) : null))
    for (const run of ['r1', 'r2', 'r3'])
      await place.up(run, given()).catch(() => undefined)
    gone = false
    expect(await place.up('r4', given())).toBe('new')
  })
})

describe('at most two at once', () => {
  it('a third waits until one rests, or goes', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    let third: string | null = null
    const waiting = place.up('r3', given()).then((said) => (third = said))
    await wait(300)
    expect(third).toBeNull()
    await place.rest('r1')
    await waiting
    expect(third).toBe('new')
    const fourth = place.up('r1', given())
    await place.down('r2')
    expect(await fourth).toBe('as-it-was')
  })

  it('one that rests as it is asked for again waits for a place like any other', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    const resting = place.rest('r1')
    let again: string | null = null
    const third = place.up('r3', given())
    const first = place.up('r1', given()).then((said) => (again = said))
    await resting
    await wait(500)
    // Two at most: whichever of the two came first has the place, and the other waits.
    const said = await Promise.race([third, wait(50).then(() => null)])
    expect([said, again].filter((one) => one !== null)).toHaveLength(1)
    await place.rest(said === null ? 'r1' : 'r3')
    await Promise.all([first, third])
  })

  it('one that has its place does not wait for another', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    expect(await place.up('r1', given())).toBe('as-it-was')
  })

  it('Stop while it waits: it gives up at once, has made nothing, and holds nobody up', async () => {
    const { place, asked } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    let stopped = false
    const waiting = place.up('r3', given({ stopped: () => stopped }))
    const behind = place.up('r4', given())
    await wait(50)
    stopped = true
    const from = Date.now()
    expect(await waiting).toBe('stopped')
    expect(Date.now() - from).toBeLessThan(1_000)
    expect(of(asked, 'mfa-pi-r3')).toEqual([])
    await place.rest('r2')
    expect(await behind).toBe('new')
  })

  it('Stop while its containers are made: nothing is left running, and the next begins afresh', async () => {
    let stopped = false
    const { place, containers } = make((args) => {
      if (args.includes('/opt/manifest-pi/closed-network')) stopped = true
      return null
    })
    expect(await place.up('r1', given({ stopped: () => stopped }))).toBe('stopped')
    expect([...containers.values()].some(({ state }) => state === 'running')).toBe(false)
    expect(await place.up('r1', given())).toBe('new')
  })
})

describe('the sweep', () => {
  it('with Docker away says so in words of its own: nobody works, and nobody waits', async () => {
    const { place, log } = make((args) =>
      args[0] === 'ps' || args[0] === 'version'
        ? { code: 1, out: '', why: 'away' }
        : null,
    )
    for (const tidies of [
      () => place.sweep(() => false),
      () => place.rest('r1'),
      () => place.down('r1'),
    ]) {
      log.mockClear()
      await expect(tidies()).rejects.toMatchObject({ code: 'MODEL_UNREACHABLE' })
      expect(log.mock.calls).toEqual([
        [
          'pi’s containers could not be looked at, and are the next time: Docker does not answer. Is it running?',
        ],
      ])
    }
  })

  it('takes each set nobody keeps, by its label, and names them', async () => {
    const { place, asked, containers } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    containers.set('mfa-pi-odd', {
      state: 'running',
      run: '',
      ours: true,
      exitCode: 0,
      whole: false,
    })
    asked.length = 0
    expect(await place.sweep((run) => run === 'r2')).toMatchObject({ gone: ['r1'] })
    expect([...containers.keys()]).toEqual([
      'mfa-pi-r2-agent',
      'mfa-pi-r2-mongo',
      'mfa-pi-r2-proxy',
      'mfa-pi-odd',
    ])
    expect(asked[0]!.args).toContain('label=manifest-app.builder=pi')
    expect(await place.up('r3', given())).toBe('new')
  })
  it('one that cannot be removed does not keep the others: it is said, and tried again the next time', async () => {
    let failing = true
    const { place, log, say } = make((args) =>
      failing && args[0] === 'rm' && args.at(-1) === 'id-mfa-pi-r1-agent'
        ? say(1, '', 'busy')
        : null,
    )
    await place.up('r1', given())
    await place.up('r2', given())
    expect(await place.sweep(() => false)).toEqual({ gone: ['r2'], left: ['r1'] })
    expect(log.mock.calls.join(' ')).toMatch(/r1/)
    failing = false
    expect(await place.sweep(() => false)).toMatchObject({ gone: ['r1'] })
  })
})
