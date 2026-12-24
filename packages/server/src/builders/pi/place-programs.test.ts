import { describe, expect, it, vi } from 'vitest'
import type { ModelHeard } from '../builder.js'
import { given, make, of, wait } from './place.testing.js'

describe('a program, both ways', () => {
  it('is started in the workspace as pi’s user, with a mark of ours, and is given lines', async () => {
    const { place, programs } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['cat', '-'])
    const { args } = programs[0]!
    const mark = args.find((one) => one.startsWith('MFA_PI_PROGRAM='))!
    expect(mark).toMatch(/=other\.[0-9a-f-]{36}$/)
    expect(args).toEqual([
      'exec',
      '-i',
      '--user',
      'agent',
      '-w',
      '/workspace',
      '-e',
      mark,
      'id-mfa-pi-r1-agent',
      'cat',
      '-',
    ])
    pipe.write('{"a":1}')
    expect(programs[0]!.written).toEqual(['{"a":1}\n'])
    programs[0]!.go(3)
    expect(await pipe.closed).toBe(3)
  })

  it('pi’s own ends what is left of the last pi first', async () => {
    const { place, programs } = make()
    await place.up('r1', given())
    place.run('r1', ['pi', '--mode', 'rpc'])
    const { args } = programs[0]!
    const mark = args.find((one) => one.startsWith('MFA_PI_PROGRAM='))!.split('=')[1]!
    expect(mark).toMatch(/^pi\./)
    expect(args.slice(args.indexOf('id-mfa-pi-r1-agent') + 1)).toEqual([
      'sh',
      '-c',
      'node /opt/manifest-pi/ended.mjs pi. "$0" && exec "$@"',
      mark,
      'pi',
      '--mode',
      'rpc',
    ])
  })

  it('end: its input closes; what does not go by itself is ended inside, by its mark', async () => {
    const { place, programs, asked } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi', '--mode', 'rpc'])
    const from = Date.now()
    pipe.end()
    pipe.end()
    expect(await pipe.closed).toBe(137)
    expect(Date.now() - from).toBeLessThan(3_000)
    const mark = programs[0]!.args
      .find((one) => one.startsWith('MFA_PI_PROGRAM='))!
      .split('=')[1]!
    expect(programs[0]!.written).toEqual(['<end>'])
    expect(of(asked, 'ended.mjs')).toEqual([
      [
        'exec',
        '--user',
        'agent',
        '-w',
        '/',
        'id-mfa-pi-r1-agent',
        'node',
        '/opt/manifest-pi/ended.mjs',
        mark,
      ],
    ])
  })

  it('end: one that went by itself is looked for all the same, since what it started may be there', async () => {
    const { place, programs, asked } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    pipe.end()
    programs[0]!.go(0)
    expect(await pipe.closed).toBe(0)
    expect(of(asked, 'ended.mjs')).toHaveLength(1)
  })

  it('end: one that went before it was ended has not closed again until what it left has gone', async () => {
    let let_go = () => {}
    const { place, programs, docker, asked } = make()
    const { ask } = docker
    docker.ask = async (args, more) => {
      if (args.includes('/opt/manifest-pi/ended.mjs'))
        await new Promise<void>((done) => (let_go = done))
      return ask(args, more)
    }
    await place.up('r1', given())
    const pipe = place.run('r1', ['node', 'x'])
    programs[0]!.go(1)
    expect(await pipe.closed).toBe(1)
    pipe.end()
    let over = false
    const closed = pipe.closed.then((code) => {
      over = true
      return code
    })
    await wait(50)
    expect(over).toBe(false)
    let_go()
    expect(await closed).toBe(1)
    expect(of(asked, 'ended.mjs')).toHaveLength(1)
  })

  it('end: when it cannot be seen to be gone, the container is stopped, and all in it', async () => {
    const { place, containers, say } = make((args) =>
      args.includes('/opt/manifest-pi/ended.mjs') ? say(1) : null,
    )
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    pipe.end()
    await pipe.closed
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('exited')
  })

  it('end: one that says it is gone and is not takes the container with it', async () => {
    const { place, containers, inside } = make()
    await place.up('r1', given())
    // Without our mark, and without a parent that has it, it is not found: its own exec tells.
    inside.ends = false
    const pipe = place.run('r1', ['bash'])
    const from = Date.now()
    pipe.end()
    await pipe.closed
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('exited')
    expect(Date.now() - from).toBeLessThan(5_000)
  })

  it('in a run that is not up there is none', async () => {
    const { place } = make()
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
    await place.up('r1', given())
    await place.rest('r1')
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
  })
})

describe('files put in', () => {
  it('each by the user its folder belongs to, on standard input', async () => {
    const { place, asked } = make()
    await place.up('r1', given())
    asked.length = 0
    await place.put('r1', [
      { path: 'a/b.js', bytes: Buffer.from('b') },
      { path: '/workspace/c.js', bytes: Buffer.from('c') },
      { path: '/job/brief.md', bytes: Buffer.from('j') },
      { path: '/home/agent/.pi/agent/skills/x/SKILL.md', bytes: Buffer.from('s') },
    ])
    const line = (path: string, text: string) =>
      `${JSON.stringify({ path, bytes: Buffer.from(text).toString('base64') })}\n`
    const exec = (user: string, folder: string) =>
      ['exec', '-i', '--user', user, '-w', '/', 'id-mfa-pi-r1-agent'].concat(
        'node',
        '/opt/manifest-pi/files.mjs',
        'put',
        folder,
      )
    expect(asked).toEqual([
      { args: exec('root', '/job'), input: `${line('/job/brief.md', 'j')}{"end":1}\n` },
      {
        args: exec('agent', '/workspace'),
        input: `${line('/workspace/a/b.js', 'b')}${line('/workspace/c.js', 'c')}{"end":2}\n`,
      },
      {
        args: exec('agent', '/home/agent/.pi/agent'),
        input: `${line('/home/agent/.pi/agent/skills/x/SKILL.md', 's')}{"end":1}\n`,
      },
    ])
  })

  it.each([
    '/etc/passwd',
    '/opt/manifest-pi/proxy.mjs',
    '/job',
    '/job/../etc/x',
    '../x',
    'a/../../x',
    '/home/agent/.bashrc',
    '/jobs/x',
    'a\nb',
    '',
    'a//b',
  ])('nowhere else: %j', async (path) => {
    const { place, asked } = make()
    await place.up('r1', given())
    asked.length = 0
    await expect(place.put('r1', [{ path, bytes: Buffer.from('x') }])).rejects.toThrow(
      'not a place',
    )
    expect(asked).toEqual([])
  })
})

describe('what the proxy says', () => {
  const heard: ModelHeard = {
    model: 'default-chat-large',
    costUsd: null,
    fallback: false,
    firstWordMs: 900,
    longestQuietMs: 20,
    status: 200,
  }

  it('comes to whoever listens to that run, from every proxy it has, until they stop', async () => {
    const { place, proxies } = make()
    const on = vi.fn()
    const other = vi.fn()
    const stop = place.heard('r1', on)
    place.heard('r2', other)
    await place.up('r1', given())
    proxies[0]!.line(JSON.stringify(heard))
    proxies[0]!.line('no line of ours')
    proxies[0]!.line('{"model":1}')
    await vi.waitFor(() => expect(on).toHaveBeenCalledTimes(1))
    expect(on).toHaveBeenCalledWith(heard)
    await place.up('r1', given())
    proxies[1]!.line(JSON.stringify(heard))
    await vi.waitFor(() => expect(on).toHaveBeenCalledTimes(2))
    stop()
    proxies[1]!.line(JSON.stringify(heard))
    await wait(20)
    expect(on).toHaveBeenCalledTimes(2)
    expect(other).not.toHaveBeenCalled()
  })
})
