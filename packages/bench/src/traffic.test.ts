import { describe, expect, it } from 'vitest'

import { contains, Traffic } from './traffic.ts'
import type { Received, Who } from './types.ts'

const A = 'student@student.ubc.ca'

describe('contains', () => {
  it('finds a name that is not only the start of a longer one', () => {
    expect(contains('<td>Test Student Two</td>', 'Test Student')).toBe(false)
    expect(
      contains('<td>Test Student Two</td><td>Test Student</td>', 'Test Student'),
    ).toBe(true)
  })

  it('finds what is escaped', () => {
    expect(contains('{"by":"Test\\u0020Student"}', 'Test Student')).toBe(true)
    expect(contains('It&#39;s mitosis', "It's mitosis")).toBe(true)
    expect(contains('{"s":"{\\"why\\":\\"canary-4f1\\"}"}', 'canary-4f1')).toBe(true)
  })

  it('does not find a needle that goes on', () => {
    expect(contains('canary-4f10', 'canary-4f1')).toBe(false)
  })

  it('looks at the next character as it decodes, at every depth', () => {
    expect(contains('canary-4f1\\u0030', 'canary-4f1')).toBe(false)
    expect(contains('canary-4f1\\\\u0030', 'canary-4f1')).toBe(false)
    expect(contains('canary-4f1&#48;', 'canary-4f1')).toBe(false)
    expect(contains('canary-4f1%30', 'canary-4f1')).toBe(false)
    expect(contains('canary-4f1\\u0022', 'canary-4f1')).toBe(true)
    expect(contains('"canary-4f1\\nmore"', 'canary-4f1')).toBe(true)
  })

  it('finds a canary written straight after other text', () => {
    expect(contains('xcanary-4f1', 'canary-4f1')).toBe(true)
  })

  it('finds escaped JSON inside an HTML attribute', () => {
    const body =
      '<div data-s="{&quot;s&quot;:&quot;{\\&quot;why\\&quot;:\\&quot;canary\\\\u002d4f1\\&quot;}&quot;}">'
    expect(contains(body, 'canary-4f1')).toBe(true)
  })

  it('knows the longer name however the space in it is written', () => {
    for (const gap of [
      '   ',
      '\n\t  ',
      '&nbsp;',
      '&#32;',
      '&#x20;',
      '\u00a0',
      '\\u0020',
      '\\n',
      '%20',
    ]) {
      expect(contains(`<td>Test Student${gap}Two</td>`, 'Test Student'), gap).toBe(false)
      expect(contains(`<td>Test${gap}Student</td>`, 'Test Student'), gap).toBe(true)
      expect(contains(`<td>Test Student${gap}Two</td>`, 'Test Student Two'), gap).toBe(
        true,
      )
    }
  })

  it('takes a longer name only when all of it is there', () => {
    expect(contains('Test Student Twofold', 'Test Student')).toBe(true)
    expect(contains('Test Student Tw', 'Test Student')).toBe(true)
  })

  it('need not find a name split across markup', () => {
    expect(contains('Test <b>Student</b>', 'Test Student')).toBe(false)
  })

  it('does not find an email inside a longer address', () => {
    for (const longer of [
      `my${A}`,
      `x.${A}`,
      `x_${A}`,
      `x-${A}`,
      `x+${A}`,
      `&#97;${A}`,
      `\\u0061${A}`,
      `${A}nada`,
      `${A}.example.com`,
      `${A}-x.org`,
    ])
      expect(contains(`<p>${longer}</p>`, A), longer).toBe(false)
  })

  it('finds an email with punctuation or an escape beside it', () => {
    for (const body of [
      A,
      `mailto:${A}`,
      `"${A}"`,
      `<a>${A}</a>`,
      `Write to ${A}.`,
      `-${A}`,
      `\\n${A}`,
      `to%3A${A.replace('@', '%40')}`,
      `\\u0020${A}`,
      `&lt;${A}&gt;`,
    ])
      expect(contains(body, A), body).toBe(true)
  })

  it('looks at the text before decoding destroys it', () => {
    expect(contains('discount a%20b', 'a%20b')).toBe(true)
    expect(contains('type &amp; to write &', 'type &amp;')).toBe(true)
  })

  it('does not throw on malformed escapes', () => {
    const body = '%zz % \\u12 \\x1 &#99999999; &#xFFFFFFF; &bogus; %E0%A4 canary-4f1 \\'
    expect(contains(body, 'canary-4f1')).toBe(true)
    expect(contains(body, 'canary-4f2')).toBe(false)
  })

  it('keeps case', () => {
    expect(contains('test student', 'Test Student')).toBe(false)
  })

  it('refuses to look for nothing', () => {
    expect(() => contains('anything', '  ')).toThrow('nothing to look for')
  })
})

function got(over: Partial<Received> = {}): Received {
  return {
    who: 'studentA',
    url: 'https://app.test/api',
    method: 'GET',
    status: 200,
    at: 1000,
    requestBody: null,
    headers: 'content-type: text/html',
    body: 'canary-4f1',
    ...over,
  }
}

const urls = (of: { url: string }[]) => of.map((one) => one.url)

describe('Traffic', () => {
  const marked = () => {
    const traffic = new Traffic()
    traffic.add(got({ url: 'early', at: 1000 }))
    traffic.add(got({ url: 'early-unread', at: 1000, body: null }))
    traffic.mark('x', 2000)
    traffic.add(got({ url: 'late', at: 3000 }))
    traffic.add(got({ url: 'late-unread', at: 3000, body: null }))
    return traffic
  }

  it('answers hits each side of a mark', () => {
    const traffic = marked()
    const hits = (when?: { before?: string; after?: string }) =>
      urls(traffic.hits('studentA', 'canary-4f1', when))
    expect(hits()).toEqual(['early', 'late'])
    expect(hits({ before: 'x' })).toEqual(['early'])
    expect(hits({ after: 'x' })).toEqual(['late'])
  })

  it('answers unread each side of a mark', () => {
    const traffic = marked()
    expect(urls(traffic.unread('studentA'))).toEqual(['early-unread', 'late-unread'])
    expect(urls(traffic.unread('studentA', { before: 'x' }))).toEqual(['early-unread'])
    expect(urls(traffic.unread('studentA', { after: 'x' }))).toEqual(['late-unread'])
  })

  it('orders what shares a millisecond with a mark by when it was added', () => {
    const traffic = new Traffic()
    traffic.add(got({ url: 'first', at: 5 }))
    traffic.mark('x', 5)
    traffic.add(got({ url: 'second', at: 5 }))
    expect(urls(traffic.hits('studentA', 'canary-4f1', { before: 'x' }))).toEqual([
      'first',
    ])
    expect(urls(traffic.hits('studentA', 'canary-4f1', { after: 'x' }))).toEqual([
      'second',
    ])
  })

  it('marks now when no time is given', () => {
    const traffic = new Traffic()
    traffic.add(got({ url: 'past', at: Date.now() - 1000 }))
    traffic.mark('x')
    traffic.add(got({ url: 'future', at: Date.now() + 1000 }))
    expect(urls(traffic.hits('studentA', 'canary-4f1', { after: 'x' }))).toEqual([
      'future',
    ])
  })

  it('lists in the order of time, whatever order it was added in', () => {
    const traffic = new Traffic()
    traffic.add(got({ url: 'b', at: 2 }))
    traffic.add(got({ url: 'a', at: 1 }))
    traffic.add(got({ url: 'c', at: 2 }))
    expect(urls(traffic.list('studentA'))).toEqual(['a', 'b', 'c'])
  })

  it('never returns another person’s traffic', () => {
    const traffic = new Traffic()
    traffic.add(got({ who: 'studentB' }))
    traffic.add(got({ who: 'studentB', body: null }))
    for (const who of ['studentA', 'owner', 'signedOut'] satisfies Who[]) {
      expect(traffic.hits(who, 'canary-4f1')).toEqual([])
      expect(traffic.unread(who)).toEqual([])
      expect(traffic.list(who)).toEqual([])
    }
  })

  it('throws on a mark that was never made', () => {
    const traffic = new Traffic()
    expect(() => traffic.hits('owner', 'canary', { after: 'x' })).toThrow('no mark "x"')
    expect(() => traffic.hits('owner', 'canary', { before: 'x' })).toThrow('no mark "x"')
    expect(() => traffic.unread('owner', { after: 'x' })).toThrow('no mark "x"')
  })

  it('answers who, where, when and at most 160 characters around the match', () => {
    const traffic = new Traffic()
    traffic.add(got({ body: `${'a '.repeat(500)}canary-4f1${' b'.repeat(500)}` }))
    const [hit] = traffic.hits('studentA', 'canary-4f1')
    expect(hit).toMatchObject({ who: 'studentA', url: 'https://app.test/api', at: 1000 })
    expect(hit?.excerpt.length).toBeLessThanOrEqual(160)
    expect(hit?.excerpt).toContain('a a canary-4f1 b b')
  })

  it('searches the headers, decoded', () => {
    const traffic = new Traffic()
    traffic.add(got({ body: '', headers: 'location: /hello?name=Test%20Student' }))
    traffic.add(got({ body: '', headers: 'location: /hello?name=Test%20Student%20Two' }))
    const hits = traffic.hits('studentA', 'Test Student')
    expect(hits).toHaveLength(1)
    expect(hits[0]?.excerpt).toContain('name=Test Student')
  })

  it('never takes an unread body for a hit, and still searches its headers', () => {
    const traffic = new Traffic()
    traffic.add(got({ url: 'silent', body: null }))
    traffic.add(got({ url: 'told', body: null, headers: 'x-why: canary-4f1' }))
    traffic.add(got({ url: 'empty', body: '' }))
    expect(urls(traffic.hits('studentA', 'canary-4f1'))).toEqual(['told'])
    expect(urls(traffic.unread('studentA'))).toEqual(['silent', 'told'])
  })

  it('keeps no session value, whoever adds it', () => {
    const traffic = new Traffic()
    traffic.add(
      got({
        headers: [
          'content-type: text/html',
          'Set-Cookie: sid=secret-1; Path=/',
          // CDP joins a repeated header's values with a newline.
          'other=secret-2; Expires=Thu, 01 Jan 2027 10:00:00 GMT',
          'set-cookie: third=secret-3',
          'x-after: kept',
        ].join('\r\n'),
      }),
    )
    expect(traffic.list('studentA')[0]?.headers).toBe(
      'content-type: text/html\nx-after: kept',
    )
    expect(traffic.hits('studentA', 'secret-1')).toEqual([])
  })
})
