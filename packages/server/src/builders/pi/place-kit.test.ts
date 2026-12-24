import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { KIT_FILES, kitHere } from './kit-hash.mjs'
import { dockerPlace } from './place.js'
import { given, make } from './place.testing.js'
import { imageOf, KIT_HERE, pretendDocker } from './pretend-docker.testing.js'

const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

describe('the image, and the kit our server has', () => {
  it('the image of another kit is none of ours: nothing is made, and our log says what to run, and where', async () => {
    const { place, log, images, containers } = make()
    images.splice(0, 1, imageOf('another-kit'), 'manifest-app-pi:1.10.0')
    await expect(place.up('r1', given())).rejects.toMatchObject(wanted)
    expect(log.mock.calls).toEqual([
      [expect.stringMatching(/Run scripts\/pi-image\.sh, in this checkout/)],
    ])
    expect(containers.size).toBe(0)
    // Made, beside the other's, the round's own next try goes on.
    images.push(imageOf(KIT_HERE))
    expect(await place.up('r1', given())).toBe('new')
  })

  it('two servers with two kits each have the image of their own, at the same time', async () => {
    const pretend = pretendDocker()
    pretend.images.push(imageOf('another-kit'))
    const from: (string | undefined)[] = []
    for (const [n, hash] of [KIT_HERE, 'another-kit'].entries()) {
      const place = dockerPlace({
        owner: `store-${n}`,
        docker: pretend.docker,
        kit: () => ({ hash, image: imageOf(hash) }),
        log: () => {},
      })
      expect(await place.up(`r${n}`, given())).toBe('new')
      from.push(pretend.containers.get(`mfa-pi-r${n}-agent`)?.kit)
    }
    expect(from).toEqual([KIT_HERE, 'another-kit'])
  })

  it('containers kept from another kit go on, with all that pi made, and our log says so', async () => {
    const { place, log, containers } = make()
    await place.up('r1', given())
    await place.rest('r1')
    containers.get('mfa-pi-r1-agent')!.kit = 'an-older-kit'
    expect(await place.up('r1', given())).toBe('as-it-was')
    expect(log.mock.calls).toEqual([[expect.stringMatching(/r1[^]*another kit/)]])
  })

  it('a kit that changed while our server runs is known at the next up, with no restart', async () => {
    const { docker, images, containers } = pretendDocker()
    let hash = KIT_HERE
    const kit = () => ({ hash, image: imageOf(hash) })
    const place = dockerPlace({ owner: 'store-1', docker, kit, log: () => {} })
    await place.up('r1', given())
    hash = 'a-newer-kit'
    await expect(place.up('r2', given())).rejects.toMatchObject(wanted)
    images.push(imageOf(hash))
    expect(await place.up('r2', given())).toBe('new')
    expect(containers.get('mfa-pi-r2-agent')?.kit).toBe('a-newer-kit')
  })
})

describe('which kit it is', () => {
  const KIT = fileURLToPath(new URL('./kit', import.meta.url))
  /** A copy of the kit, for a test to change. */
  function withCopy(work: (copy: string) => void) {
    const folder = mkdtempSync(join(tmpdir(), 'kit-hash-'))
    try {
      cpSync(KIT, join(folder, 'kit'), { recursive: true })
      work(join(folder, 'kit'))
    } finally {
      rmSync(folder, { recursive: true })
    }
  }

  it('is told by what the Dockerfile copies, each by its name, and by the Dockerfile itself', () => {
    const copied = [
      ...readFileSync(join(KIT, 'Dockerfile'), 'utf8')
        .replace(/\\\n/g, ' ')
        .matchAll(/^(?:COPY|ADD)\s+(.+)$/gim),
    ].flatMap(([, its]) => its!.trim().split(/\s+/).slice(0, -1))
    expect(copied.length).toBeGreaterThan(20)
    // A folder would bring whatever stands in it.
    expect(copied.filter((one) => /[/*?]$|^-/.test(one))).toEqual([])
    expect([...KIT_FILES].sort()).toEqual(['Dockerfile', ...copied].sort())
  })

  it('a stray file changes nothing, wherever it is; and any change to one of its own does', () => {
    withCopy((copy) => {
      const was = kitHere(copy)
      expect(was).toEqual(kitHere(KIT))
      mkdirSync(join(copy, '.idea'))
      for (const stray of [
        ...['proxy.mjs.orig', 'agent/x.snap', 'agent/lib/old.ts', '.idea/a.xml'],
        ...['more.test.ts', '.DS_Store'],
      ])
        writeFileSync(join(copy, stray), 'x')
      expect(kitHere(copy)).toEqual(was)
      const seen = new Set([was.hash])
      for (const path of KIT_FILES) {
        const text = readFileSync(join(copy, path), 'utf8')
        writeFileSync(join(copy, path), `${text}\n# more`)
        seen.add(kitHere(copy).hash)
      }
      expect(seen.size).toBe(KIT_FILES.length + 1)
    })
  })

  it('names its image, by pi’s version and the beginning of its hash; and the script that makes it is told the same', () => {
    const { hash, image } = kitHere(KIT)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(image).toBe(`manifest-app-pi:1.10.0-${hash.slice(0, 12)}`)
    const file = fileURLToPath(new URL('./kit-hash.mjs', import.meta.url))
    const said = execFileSync(process.execPath, [file], { encoding: 'utf8' })
    expect(said).toBe(`${image} ${hash}\n`)
  })
})
