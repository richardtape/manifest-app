import { describe, expect, it } from 'vitest'
import { roundContext, guardOf, runOf, ACCOUNT } from '../ours.testing.js'

describe('done', () => {
  it('ends the run with its line, guarded for plain words', async () => {
    const r = roundContext()
    expect(
      await runOf(
        'done',
        { line: 'The pages are written.', cannot: null, account: ACCOUNT },
        r.context,
      ),
    ).toMatchObject({
      stop: { kind: 'done', line: 'The pages are written.' },
    })
    expect(r.cannot).toEqual([])
    expect(
      guardOf('done', { line: 'It works', cannot: null, account: ACCOUNT }, r.context),
    ).not.toBeNull()
  })

  it('hands the round its one account, What changed (Rich), guarded like the line', async () => {
    const r = roundContext()
    await runOf(
      'done',
      { line: 'The pages are written.', cannot: null, account: ACCOUNT },
      r.context,
    )
    expect(r.accounts).toEqual([ACCOUNT])
    expect(
      guardOf(
        'done',
        {
          line: 'The pages are written.',
          cannot: null,
          account: 'We changed server.js and the routes.',
        },
        r.context,
      ),
    ).toMatch(/never a file or a path/)
    expect(
      guardOf(
        'done',
        { line: 'The pages are written.', cannot: null, account: 'It works now.' },
        r.context,
      ),
    ).toMatch(/it works/)
  })

  it('FE-32: what cannot be added is handed to the round in its plain words, guarded like the line', async () => {
    const r = roundContext()
    expect(
      await runOf(
        'done',
        {
          line: 'The rest is built.',
          cannot: 'the formatted text box',
          account: ACCOUNT,
        },
        r.context,
      ),
    ).toMatchObject({ stop: { kind: 'done', line: 'The rest is built.' } })
    expect(r.cannot).toEqual(['the formatted text box'])
    expect(
      guardOf(
        'done',
        {
          line: 'The rest is built.',
          cannot: 'the npm package marked',
          account: ACCOUNT,
        },
        r.context,
      ),
    ).not.toBeNull()
  })
})
