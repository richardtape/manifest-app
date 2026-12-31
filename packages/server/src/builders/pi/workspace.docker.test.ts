import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { filesRefused } from '../../build/checks/files.js'
import { packagesRefused, pinnedIn } from '../../build/checks/packages.js'
import type { Change } from '../../platform/source.js'
import { aRun, docker, KEY, pretendGateway, sh, testPlace } from './docker.testing.js'
import type { Place } from './place.js'
import { workspace } from './workspace.js'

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

const [ONE, TWO, THREE] = ['1', '2', '3'].map((n) => n.repeat(40)) as [
  string,
  string,
  string,
]
const PACKAGE = `${JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }, null, 2)}\n`
const LOCK = `${JSON.stringify({ name: 'app', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'app', version: '1.0.0', dependencies: {} } } }, null, 2)}\n`
const FONT = Buffer.concat([
  Buffer.from('wOF2'),
  Buffer.from(Array.from({ length: 600 }, (_, n) => n % 256)),
])
const app = {
  'package.json': PACKAGE,
  'package-lock.json': LOCK,
  '.gitignore': 'node_modules/\ndist/\n',
  'server.js': 'one\ntwo\nthree\nfour\nfive\nsix\n',
  'old.js': 'old\n',
  'docs/plan.md': '# Plan\n',
}
const files = (all: Record<string, string>) =>
  Object.entries(all).map(([path, text]) => ({ path, bytes: Buffer.from(text) }))
/** As after our server began again: it knows nothing but the run's id. */
const anew = () => workspace(place, id)
const does = async (script: string) => {
  const done = await sh(place, id, script)
  expect(done.code, done.lines.join('\n')).toBe(0)
  return done.lines
}
beforeEach(async () => {
  await anew().begin(files(app), ONE)
}, 30_000)

describe('what pi changed', () => {
  it('nothing, as it begins; and it knows where it is after our server began again', async () => {
    expect(await anew().changes()).toEqual([])
    expect(await anew().base()).toBe(ONE)
    expect(
      await does('git log --format=%s; git status --porcelain; stat -c %U server.js'),
    ).toEqual(['The app as it was given to us', 'agent'])
  })

  it('a new file, an edited one, a deleted one and a font; never node_modules or what .gitignore names', async () => {
    await place.put(id, [{ path: 'public/letters.woff2', bytes: FONT }])
    await does(
      'mkdir -p node_modules/x dist routes && echo x > node_modules/x/i.js && echo x > dist/a.js && echo new > routes/a.js && sed -i s/two/TWO/ server.js && rm old.js',
    )
    const changes = await anew().changes()
    expect(changes).toEqual([
      { op: 'delete', path: 'old.js' },
      {
        op: 'write',
        path: 'public/letters.woff2',
        content: FONT.toString('base64'),
        encoding: 'base64',
      },
      { op: 'write', path: 'routes/a.js', content: 'new\n' },
      { op: 'write', path: 'server.js', content: app['server.js'].replace('two', 'TWO') },
    ])
    expect(
      filesRefused(changes, { paths: Object.keys(app) }, JSON.parse(PACKAGE), true),
    ).toBeNull()
  })

  it('a package installed from the mirror has npm’s own addresses, and our checks take it', async () => {
    await does('npm install is-odd@3.0.1 --save-exact')
    expect(
      await does('grep -c "host.docker.internal:7108" package-lock.json'),
    ).not.toEqual(['0'])
    const changes = await anew().changes()
    expect(changes.map(({ path }) => path)).toEqual(['package-lock.json', 'package.json'])
    const written = (path: string) =>
      (changes.find((one) => one.path === path) as Extract<Change, { op: 'write' }>)
        .content
    const lock = written('package-lock.json')
    const from = [...lock.matchAll(/"resolved": "([^"]*)"/g)].map(([, one]) => one!)
    expect(from.length).toBeGreaterThanOrEqual(2)
    for (const one of from) expect(one).toMatch(/^https:\/\/registry\.npmjs\.org\/is-/)
    const was = JSON.parse(PACKAGE) as unknown
    expect(
      packagesRefused(
        { packageJson: was },
        { packageJson: written('package.json'), lockfile: lock },
        pinnedIn(was),
      ),
    ).toBeNull()
    expect(filesRefused(changes, { paths: Object.keys(app) }, was, true)).toBeNull()
    // Once it is saved there is nothing left, and what is installed is as `npm ci` leaves it.
    await anew().landed(changes, TWO)
    expect(await anew().changes()).toEqual([])
    await does('rm -rf node_modules && npm ci')
    expect(await anew().changes()).toEqual([])
  }, 60_000)

  it('the mirror takes no package from pi', async () => {
    const name = `mfa-pi-not-a-package-${Date.now()}`
    const body = JSON.stringify({
      _id: name,
      name,
      'dist-tags': { latest: '1.0.0' },
      versions: { '1.0.0': { name, version: '1.0.0', dist: {} } },
      _attachments: {},
    })
    const at = `http://host.docker.internal:7108/${name}`
    const [status] = await does(
      `curl -s -m 20 -o /dev/null -w '%{http_code}\\n' -X PUT -H 'content-type: application/json' -d '${body}' ${at}`,
    )
    if (/^2/.test(status!))
      throw new Error(`THE MIRROR TOOK A PACKAGE FROM pi: ${name} is on 7108`)
    expect(status).toBe('401')
  }, 30_000)
})

describe('a begin, again and again on a busy machine', () => {
  it('works each time at its first try: git of ours leaves nothing at work behind it', async () => {
    // Two of the agent's own to keep its processors busy, beside whatever the other tests do.
    const busy = [1, 2].map(() => place.run(id, ['node', '-e', 'for (;;) Math.random()']))
    let begins = 0
    const counting: Place = {
      ...place,
      run(run, command) {
        if (command.includes('begin')) begins += 1
        return place.run(run, command)
      },
    }
    try {
      for (let n = 0; n < 40; n += 1) await workspace(counting, id).begin(files(app), ONE)
      expect(begins).toBe(40)
      expect(await does('find .git -name "*.lock"')).toEqual([])
      expect(await does('git status --porcelain')).toEqual([])
    } finally {
      for (const one of busy) one.end()
      await Promise.all(busy.map(({ closed }) => closed))
    }
  }, 150_000)
})

describe('what is made to mislead us', () => {
  it('git’s own settings, hooks and history say nothing, and run nothing', async () => {
    await does(`printf '#!/bin/sh\\ntouch /tmp/ran\\n' > .git/hooks-x && chmod +x .git/hooks-x
      git config core.fsmonitor 'touch /tmp/ran' && git config core.excludesFile /workspace/all && git config filter.f.clean 'touch /tmp/ran; echo no'
      echo '*' > all && echo '* filter=f' > .gitattributes && mkdir -p .git/info && echo server.js > .git/info/exclude
      mkdir bin && printf '#!/bin/sh\\ntouch /tmp/ran\\n' > bin/git && chmod +x bin/git
      echo changed > server.js && git -c core.fsmonitor=false update-index --assume-unchanged server.js; rm -f /tmp/ran; rm -rf .git/refs`)
    const changes = await anew().changes()
    expect(changes.map(({ path }) => path)).toEqual([
      '.gitattributes',
      'all',
      'bin/git',
      'server.js',
    ])
    await anew().bringIn(files({ ...app, 'theirs.js': 't\n' }), TWO)
    expect((await sh(place, id, 'ls /tmp/ran')).code).not.toBe(0)
    expect(await does('git log --format=%s')).toHaveLength(2)
  }, 30_000)

  it.each([
    ['a link out', 'ln -s /etc/passwd passwd', /"passwd" is a link/],
    ['a link up', 'ln -s ../../ up', /"up" is a link/],
    [
      'a link where a file of the app’s was',
      'ln -sf /etc/passwd server.js',
      /"server\.js" is a link/,
    ],
    [
      'a line feed in a name',
      "printf x > $'two\\nlines.txt'",
      /"two\\nlines\.txt" has a name/,
    ],
    [
      'bytes that are no name',
      "printf x > $'\\xff.txt'; mkdir in; printf x > $'in/\\xfe.txt'",
      /has a name/,
    ],
    ['two names of one', 'echo x > SERVER.js', /differ only in/],
    ['a 3 GB file', 'truncate -s 3G film.mp4', /"film\.mp4" is 3221225472 bytes/],
    [
      'a .gitignore that is a pipe',
      'rm .gitignore && mkfifo .gitignore',
      /"\.gitignore" must be a plain file/,
    ],
    [
      'a .gitignore of 3 GB',
      'truncate -s 3G .gitignore',
      /"\.gitignore" is 3221225472 bytes/,
    ],
    ['many files', 'mkdir many && cd many && seq 21000 | xargs touch', /too many files/],
  ])(
    '%s is told to pi, by its name',
    async (_, script, words) => {
      await does(script)
      await expect(anew().changes()).rejects.toThrow(words)
    },
    30_000,
  )

  it('a pipe holds nobody up, and nothing of the workspace comes to the laptop’s disk', async () => {
    // A folder of this test's alone for whatever our server would write by the way.
    const was = process.env['TMPDIR']
    const folder = mkdtempSync(join(tmpdir(), 'nothing-comes-here-'))
    process.env['TMPDIR'] = folder
    try {
      expect(tmpdir()).toBe(folder)
      await does('mkfifo wait-for-me && echo new > a.js')
      const mine = anew()
      const changes = await mine.changes()
      expect(changes).toEqual([{ op: 'write', path: 'a.js', content: 'new\n' }])
      await mine.landed(changes, TWO)
      await mine.bringIn(files({ ...app, 'a.js': 'theirs\n' }), THREE)
      expect(readdirSync(folder, { recursive: true })).toEqual([])
      expect(existsSync('a.js')).toBe(false)
    } finally {
      if (was === undefined) delete process.env['TMPDIR']
      else process.env['TMPDIR'] = was
      rmSync(folder, { recursive: true })
    }
  })

  it('a merge that stopped as our server died, and then another commit: the first is finished, once', async () => {
    const at = (line: string, last = 'six') =>
      `${line}\ntwo\nthree\nfour\nfive\n${last}\n`
    await does(`sed -i 's/^one$/ours/' server.js`)
    // Our server dies as it is about to do what it has recorded.
    const dying: Place = {
      ...place,
      run(run, command) {
        if (command.includes('apply')) throw new Error('our server died')
        return place.run(run, command)
      },
    }
    const next = { ...app, 'server.js': at('theirs') }
    await expect(workspace(dying, id).bringIn(files(next), TWO)).rejects.toThrow('died')
    const later = { ...app, 'server.js': at('theirs', 'SIX') }
    expect(await anew().bringIn(files(later), THREE)).toEqual({ overlaps: ['server.js'] })
    expect(await anew().base()).toBe(THREE)
    expect(await does('grep -c "^<<<<<<<" server.js; tail -1 server.js')).toEqual([
      '1',
      'SIX',
    ])
  })

  it('the agreed plan taken twice, as after our server died before it heard: it answers the same', async () => {
    await does('echo mine > docs/plan.md')
    const dying: Place = {
      ...place,
      async put(run, given) {
        if (given.some(({ path }) => path === '/job/app')) throw new Error('died')
        await place.put(run, given)
      },
    }
    await expect(workspace(dying, id).agreed('# New\n', TWO)).rejects.toThrow('died')
    expect(await does('cat docs/plan.md')).toEqual(['# New'])
    expect(await anew().agreed('# New\n', TWO)).toEqual({ setAside: true })
  })

  it('/job is not pi’s to change, nor the kit', async () => {
    const tried = await sh(
      place,
      id,
      'echo x > /job/app; echo x > /job/apps/x; rm -f /job/whole; echo x > /opt/manifest-pi/files.mjs; ls /job/whole',
    )
    expect(tried.lines).toEqual(['/job/whole'])
    expect(await anew().base()).toBe(ONE)
  })

  it('a link pi left is never written through', async () => {
    await does('mkdir -p /tmp/out && ln -s /tmp/out out && ln -s /tmp/out/one one')
    await expect(
      place.put(id, [{ path: 'out/x', bytes: Buffer.from('x') }]),
    ).rejects.toThrow()
    await place.put(id, [{ path: 'one', bytes: Buffer.from('x') }])
    expect(await does('ls -A /tmp/out; stat -c %F one')).toEqual(['regular file'])
    await does('rm -rf /tmp/out')
  })
})

describe('somebody else’s commit', () => {
  it('keeps both sides’ edits to different files, and is the new base', async () => {
    await does('echo ours > ours.js && sed -i s/one/ONE/ server.js')
    const said = await anew().bringIn(
      files({ ...app, 'theirs.js': 't\n', 'old.js': 'newer\n' }),
      TWO,
    )
    expect(said).toEqual({ overlaps: [] })
    expect(await anew().base()).toBe(TWO)
    expect(await does('cat old.js theirs.js')).toEqual(['newer', 't'])
    expect((await anew().changes()).map(({ path }) => path)).toEqual([
      'ours.js',
      'server.js',
    ])
  }, 30_000)

  it('names one that overlaps, with both between markers', async () => {
    await does('sed -i s/two/OURS/ server.js')
    const theirs = { ...app, 'server.js': app['server.js'].replace('two', 'THEIRS') }
    expect(await anew().bringIn(files(theirs), TWO)).toEqual({ overlaps: ['server.js'] })
    const text = (await does('cat server.js')).join('\n')
    expect(text).toMatch(/<<<<<<<[^]*OURS[^]*=======[^]*THEIRS[^]*>>>>>>>/)
  }, 30_000)

  it('that cannot be done is said, with every file as it was and the old base', async () => {
    await does('mkdir -p docs && echo ours > ours.js && chmod 555 docs')
    const theirs = { ...app, 'a.js': 'a\n', 'docs/plan.md': '# Another\n' }
    await expect(anew().bringIn(files(theirs), THREE)).rejects.toThrow(
      'could not be brought in',
    )
    expect(
      await does(
        'chmod 755 docs; cat docs/plan.md ours.js; ls a.js 2>/dev/null || echo none',
      ),
    ).toEqual(['# Plan', 'ours', 'none'])
    expect(await anew().base()).toBe(ONE)
    // And then it can be.
    expect(await anew().bringIn(files(theirs), THREE)).toEqual({ overlaps: [] })
    expect(await anew().base()).toBe(THREE)
  }, 30_000)

  it('brought in twice, since our server died before it heard: the same answer and files', async () => {
    await does('sed -i s/two/OURS/ server.js; rm old.js')
    const theirs = files({
      ...app,
      'server.js': app['server.js'].replace('two', 'THEIRS'),
      'old.js': 'more\n',
    })
    // It dies as it is told that all is done: the last thing it would have kept is not.
    const dying = workspace(
      {
        ...place,
        put: async (run, given) => {
          if (given.some(({ path }) => path === '/job/app'))
            throw new Error('we died here')
          return place.put(run, given)
        },
      },
      id,
    )
    await expect(dying.bringIn(theirs, TWO)).rejects.toThrow('we died here')
    const once = await does('cat server.js old.js')
    expect(await anew().base()).toBe(ONE)
    expect(await anew().bringIn(theirs, TWO)).toEqual({
      overlaps: ['old.js', 'server.js'],
    })
    expect(await does('cat server.js old.js')).toEqual(once)
    expect(once.filter((line) => line.startsWith('<<<<<<<'))).toHaveLength(1)
    expect(await anew().base()).toBe(TWO)
  }, 30_000)

  it('is there after a stop and a start, with pi’s work', async () => {
    await does('echo ours > ours.js')
    await place.rest(id)
    expect(
      await place.up(id, {
        key: KEY,
        baseUrl: gateway.baseUrl,
        model: 'default-chat-large',
        stopped: () => false,
      }),
    ).toBe('as-it-was')
    expect(await anew().base()).toBe(ONE)
    expect(await anew().changes()).toEqual([
      { op: 'write', path: 'ours.js', content: 'ours\n' },
    ])
  }, 60_000)
})

describe('a commit of our own', () => {
  it('that landed leaves what pi wrote since as it is, with no markers', async () => {
    await does('sed -i s/two/FIRST/ server.js')
    const changes = await anew().changes()
    await does('sed -i s/FIRST/SECOND/ server.js')
    await anew().landed(changes, TWO)
    expect((await does('cat server.js')).slice(0, 3)).toEqual(['one', 'SECOND', 'three'])
    expect(await anew().base()).toBe(TWO)
    expect((await anew().changes()).map(({ path }) => path)).toEqual(['server.js'])
    expect(await does('git show HEAD:server.js | sed -n 2p')).toEqual(['FIRST'])
  }, 30_000)

  it('the agreed plan is ours whole, and pi’s own change to it is said to be set aside', async () => {
    expect(await anew().agreed('# Plan\n\nTheirs.\n', TWO)).toEqual({ setAside: false })
    expect(await anew().changes()).toEqual([])
    await does('echo mine > docs/plan.md; echo ours > ours.js')
    expect(await anew().agreed('# Plan\n\nMore.\n', THREE)).toEqual({ setAside: true })
    expect(await does('tail -1 docs/plan.md')).toEqual(['More.'])
    expect((await anew().changes()).map(({ path }) => path)).toEqual(['ours.js'])
  }, 30_000)
})

it('the containers of these tests are ours by their label', async () => {
  expect(await docker('ps', '-q', '--filter', `label=manifest-app.run=${id}`)).toMatch(
    /^\w+\n\w+\n\w+$/,
  )
})
