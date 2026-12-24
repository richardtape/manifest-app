import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { hashOfKit } from './kit-hash.mjs'
import { dockerPlace } from './place.js'
import { given, make } from './place.testing.js'
import { pretendDocker } from './pretend-docker.testing.js'

const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

describe('the image, and the kit our server has', () => {
  it.each(['another-kit', ''])(
    'an image made from another kit (%j) is as no image: nothing is made, and our log says what to run',
    async (kit) => {
      const { place, log, image, containers, asked } = make()
      image.kit = kit
      await expect(place.up('r1', given())).rejects.toMatchObject(wanted)
      expect(log.mock.calls).toEqual([
        [expect.stringMatching(/another kit[^]*Run scripts\/pi-image\.sh/)],
      ])
      expect(containers.size).toBe(0)
      expect(asked.filter(({ args }) => args[0] === 'run')).toEqual([])
      // Made again, the round's own next try goes on.
      image.kit = 'kit-here'
      expect(await place.up('r1', given())).toBe('new')
    },
  )

  it('containers kept from another kit go on, with all that pi made, and our log says so', async () => {
    const { place, log, containers } = make()
    await place.up('r1', given())
    await place.rest('r1')
    containers.get('mfa-pi-r1-agent')!.kit = 'an-older-kit'
    expect(await place.up('r1', given())).toBe('as-it-was')
    expect(log.mock.calls).toEqual([[expect.stringMatching(/r1[^]*another kit/)]])
  })

  it('the kit is read once, however often containers are made', async () => {
    const kit = vi.fn(() => 'kit-here')
    const { docker } = pretendDocker()
    const place = dockerPlace({ owner: 'store-1', docker, kit, log: () => {} })
    expect(kit).not.toHaveBeenCalled()
    await place.up('r1', given())
    await place.up('r2', given())
    expect(kit).toHaveBeenCalledTimes(1)
  })
})

describe('the hash of a kit', () => {
  const KIT = fileURLToPath(new URL('./kit', import.meta.url))
  it('is of every file the image may have, by its name and what is in it, and of no test', () => {
    const folder = mkdtempSync(join(tmpdir(), 'kit-hash-'))
    try {
      const copy = join(folder, 'kit')
      cpSync(KIT, copy, { recursive: true })
      const was = hashOfKit(copy)
      expect(was).toBe(hashOfKit(KIT))
      writeFileSync(join(copy, 'more.test.ts'), 'x')
      writeFileSync(join(copy, '.DS_Store'), 'x')
      expect(hashOfKit(copy)).toBe(was)
      const seen = new Set([was])
      for (const path of [
        'SYSTEM.md',
        'Dockerfile',
        'agent/lib/progress.ts',
        'new.mjs',
      ]) {
        writeFileSync(join(copy, path), 'changed')
        seen.add(hashOfKit(copy))
      }
      cpSync(join(copy, 'new.mjs'), join(copy, 'other.mjs'))
      rmSync(join(copy, 'new.mjs'))
      seen.add(hashOfKit(copy))
      expect(seen.size).toBe(6)
    } finally {
      rmSync(folder, { recursive: true })
    }
  })

  it('is what the script that makes the image labels it with', () => {
    const file = fileURLToPath(new URL('./kit-hash.mjs', import.meta.url))
    const said = execFileSync(process.execPath, [file], { encoding: 'utf8' })
    expect(said).toBe(`${hashOfKit(KIT)}\n`)
    expect(said).toMatch(/^[0-9a-f]{64}\n$/)
  })
})
