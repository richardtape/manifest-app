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
      `jane.${A}`,
      `x+${A}`,
      `&#97;${A}`,
      `\\u0061${A}`,
      `${A}nada`,
      `${A}2`,
    ])
      expect(contains(`<p>${longer}</p>`, A), longer).toBe(false)
  })

  it('finds an email inside a key or a file name', () => {
    for (const name of [
      `reflection-${A}`,
      `reflection_${A}`,
      `${A}-1700.pdf`,
      `${A}.pdf`,
      `uploads/${A}_final`,
    ])
      expect(contains(`{"key":"${name}"}`, A), name).toBe(true)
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

  it('reads + as a space in a query string or a form', () => {
    for (const body of [
      '<a href="/hello?name=Test+Student">',
      'name=Test+Student&x=1',
      // The whole address encoded once more, as a redirect carries it.
      'next=%2Fx%3Fname%3DTest%2BStudent',
    ])
      expect(contains(body, 'Test Student'), body).toBe(true)
    expect(contains('q=C%2B%2B+rocks', 'C++ rocks')).toBe(true)
    expect(contains(`to=Hi+${A.replace('@', '%40')}`, A)).toBe(true)
  })

  it('still finds a real + as it is', () => {
    expect(contains('I like C++ a lot', 'C++')).toBe(true)
    expect(contains('<p>2+2 is 4</p>', '2+2')).toBe(true)
    expect(contains('x canary+4f1 y', 'canary+4f1')).toBe(true)
  })

  it('knows the longer name when its spaces are written +', () => {
    for (const body of [
      'name=Test+Student+Two',
      'name=Test%20Student+Two',
      'Test Student+Two',
    ])
      expect(contains(body, 'Test Student'), body).toBe(false)
    expect(contains('name=Test+Student+Two', 'Test Student Two')).toBe(true)
  })

  it('finds a known email or PUID in other capitals', () => {
    expect(contains('<td>Student@Student.UBC.ca</td>', A)).toBe(true)
    expect(contains('STUDENT%40STUDENT.UBC.CA', A)).toBe(true)
    expect(contains('{"puid":"STU000001"}', 'stu000001')).toBe(true)
    expect(contains(`MY${A.toUpperCase()}`, A)).toBe(false)
    expect(contains('STU0000010', 'stu000001')).toBe(false)
  })

  it('keeps the case of everything else', () => {
    expect(contains('CANARY-4F1', 'canary-4f1')).toBe(false)
    expect(contains('Nobody@Example.com', 'nobody@example.com')).toBe(false)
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
    requestType: null,
    headers: 'content-type: text/html',
    body: 'canary-4f1',
    ...over,
  }
}

const urls = (of: { url: string }[]) => of.map((one) => one.url)

describe('Traffic', () => {
  it('completes a record in its place, though it was looked in before', () => {
    const traffic = new Traffic()
    const complete = traffic.add(got({ url: 'slow', at: 1000, body: null }))
    traffic.add(got({ url: 'next', at: 2000, body: 'x' }))
    expect(traffic.hits('studentA', 'canary-4f1')).toEqual([])
    expect(urls(traffic.unread('studentA'))).toEqual(['slow'])
    complete('canary-4f1')
    expect(urls(traffic.hits('studentA', 'canary-4f1'))).toEqual(['slow'])
    expect(traffic.unread('studentA')).toEqual([])
    expect(urls(traffic.list('studentA'))).toEqual(['slow', 'next'])
  })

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

  it('gives the excerpt as it was written, when capitals were ignored', () => {
    const traffic = new Traffic()
    traffic.add(got({ body: '<td>Student@Student.UBC.ca</td>' }))
    expect(traffic.hits('studentA', A)[0]?.excerpt).toContain('Student@Student.UBC.ca')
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

describe('a name sent in two fields', () => {
  const fields = (givenName: string, sn: string) => JSON.stringify({ givenName, sn })

  it('is still that name', () => {
    for (const body of [
      fields('Test', 'Student'),
      fields(' Test ', 'Student\n'),
      '[{"id":1,"author":{"first_name":"Test","last_name":"Student"}}]',
      '{"Forename":"Test","familyName":"Student"}',
      '{"given":"Test","surname":"Student"}',
    ])
      expect(contains(body, 'Test Student'), body).toBe(true)
  })

  it('takes whole values only, with their case', () => {
    expect(contains(fields('Test', 'Student Two'), 'Test Student')).toBe(false)
    expect(contains(fields('Test', 'Student Two'), 'Test Student Two')).toBe(true)
    expect(contains(fields('Test', 'Students'), 'Test Student')).toBe(false)
    expect(contains(fields('test', 'student'), 'Test Student')).toBe(false)
  })

  it('takes both from one object', () => {
    const apart = '[{"givenName":"Test","sn":"Colleague"},{"sn":"Student"}]'
    expect(contains(apart, 'Test Student')).toBe(false)
    expect(contains('{"a":{"givenName":"Test"},"sn":"Student"}', 'Test Student')).toBe(
      false,
    )
  })

  it('takes them only from keys that name a name', () => {
    for (const body of [
      '{"title":"Test","role":"Student"}',
      '{"firstChoice":"Student","role":"Test"}',
      '{"givenName":"Test","role":"Student"}',
      '{"title":"Test","sn":"Student"}',
    ])
      expect(contains(body, 'Test Student'), body).toBe(false)
  })

  it('is found in JSON held in a string', () => {
    const inner = JSON.stringify({ who: fields('Test', 'Student') })
    expect(contains(JSON.stringify({ data: inner }), 'Test Student')).toBe(true)
  })

  it('is found in JSON inside a script of a page', () => {
    for (const script of [
      `<script type="application/json">${fields('Test', 'Student')}</script>`,
      `<SCRIPT>window.__DATA__ = ${fields('Test', 'Student')};</SCRIPT >`,
      `<script>let x = {</script><script>${fields('Test', 'Student')}</script>`,
    ])
      expect(
        contains(`<html><body>${script}</body></html>`, 'Test Student'),
        script,
      ).toBe(true)
  })

  it('skips what does not parse, without throwing', () => {
    for (const body of ['{"givenName":"Test",', '<script>{[</script>', '<script>', '['])
      expect(contains(body, 'Test Student'), body).toBe(false)
    expect(contains('{oops canary-4f1', 'canary-4f1')).toBe(true)
  })

  it('is a hit whose excerpt shows both values', () => {
    const traffic = new Traffic()
    traffic.add(got({ body: fields('Test', 'Student') }))
    const [hit] = traffic.hits('studentA', 'Test Student')
    expect(hit?.excerpt).toBe('givenName: "Test", sn: "Student"')
    expect(traffic.hits('studentA', 'Test Student Two')).toEqual([])
  })
})

describe('a name in two fields, wherever an app puts its data', () => {
  const J = '{"givenName":"Test","sn":"Student"}'
  const quoted = JSON.stringify(J)
  const found = (body: string) => contains(body, 'Test Student')
  const all = (bodies: string[]) => {
    for (const body of bodies) expect(found(body), body).toBe(true)
  }
  const none = (bodies: string[]) => {
    for (const body of bodies) expect(found(body), body).toBe(false)
  }

  it('is found in an ordinary inline script', () => {
    all([
      `<script>const user = ${J}; const items = [{"id":1}];</script>`,
      `<script>const user = ${J};\nfunction go(){ render(user) }</script>`,
      `<script>document.addEventListener('x', () => { start() }); window.U = ${J};</script>`,
      `<script>init(${J}, {"a":1})</script>`,
    ])
  })

  it('is found in JSON encoded twice', () => {
    all([quoted, `<script>window.U = JSON.parse(${quoted})</script>`])
  })

  it('is found under fname and lname', () => {
    all(['{"fname":"Test","lname":"Student"}', '{"f_name":"Test","l_name":"Student"}'])
  })

  it('is found in other containers', () => {
    all([
      `<div data-u="${J.replaceAll('"', '&#34;')}"></div>`,
      `window.USER = ${J};`,
      `{"givenName":"Ann","sn":"Lee"}\n${J}\n`,
      `data: ${J}\n\n`,
      `42["msg",${J}]`,
      `{givenName:'Test', sn:'Student'}`,
      `const u = {\n  givenName: 'Test',\n  sn: 'Student',\n}`,
      'givenName: Test\nsn: Student\n',
    ])
  })

  it('is found in one-element arrays and under the SAML keys', () => {
    all([
      '{"givenName":["Test"],"sn":["Student"]}',
      '{"urn:oid:2.5.4.42":"Test","urn:oid:2.5.4.4":"Student"}',
      '{"urn:oid:2.5.4.42":["Test"],"urn:oid:2.5.4.4":["Student"]}',
      '{"userFirstName":"Test","student_last_name":"Student"}',
      '{"name":{"first":"Test","last":"Student"}}',
    ])
  })

  it('counts only keys that are name words', () => {
    none([
      '{"firstWord":"Test","lastWord":"Student"}',
      '{"lastSeen":"Student","firstName":"Test"}',
      '{"givenName":"Test","surface":"Student"}',
      '{"urn:oid:2.5.4.42":"Test","urn:oid:2.5.4.3":"Student"}',
      '{"givenName":["Test","x"],"sn":["Student"]}',
    ])
  })

  it('keeps two objects apart', () => {
    none([
      '{"a":{"givenName":"Test"},"b":{"sn":"Student"}}',
      '[{"givenName":"Test","sn":"Colleague"},{"givenName":"Ann","sn":"Student"}]',
      '{"givenName":"Test","x":{"sn":"Student"}}',
      '{"x":{"givenName":"Test"},"sn":"Student"}',
      `<script>a={givenName:'Test'}</script><p>it's</p><script>b={sn:'Student'}</script>`,
      '{"givenName":"Test"}\n{"sn":"Student"}',
      `{givenName:'Test', a: image/*} {sn:'Student'} /* end */`,
    ])
  })

  it('is not thrown off by brackets in a string, or an apostrophe nearby', () => {
    all([
      '{"givenName":"Test","note":"}{ ]","sn":"Student"}',
      `{givenName:'Test', // the student's name }\n sn:'Student'}`,
      `{givenName:'Test', /* isn't } */ sn:'Student'}`,
      `<p>Ann's page</p><script>u={givenName:'Test',sn:'Student'}</script><p>Bo's</p>`,
      '{"givenName":"Test","site":"https://x.test/}","tags":["a"],"sn":"Student"}',
      // `image/*` opens no comment, so the brace after it still counts.
      `{givenName:'Test', accept: image/*, sn:'Student'} /* end */`,
    ])
  })

  it('takes thousands of fields without pairing them all', () => {
    const many = (field: (n: number) => string) =>
      `{${Array.from({ length: 12_000 }, (_, n) => field(n)).join(',')}}`
    expect(found(many((n) => `"first${n}":"Test","last${n}":"Student"`))).toBe(false)
    expect(found(many(() => '"firstName":"Test","lastName":"Other"'))).toBe(false)
  })

  it('takes prefixed, plural and spaced keys', () => {
    all([
      '{"authorFirst":"Test","authorLast":"Student"}',
      '{"First Name":"Test","Last Name":"Student"}',
      '{"givenNames":"Test","surname":"Student"}',
      '{"firstNames":"Test","lastNames":"Student"}',
      '{"authorGivenName":"Test","authorSn":"Student"}',
      '{"user_given_name":"Test","user_sn":"Student"}',
      '{"author.givenName":"Test","author.sn":"Student"}',
      '{"author-first":"Test","author-sn":"Student"}',
    ])
  })

  it('does not take a key that only ends in the letters sn', () => {
    none([
      '{"givenName":"Test","isn":"Student"}',
      '{"givenName":"Test","lessn":"Student"}',
      '{"givenName":"Test","ISN":"Student"}',
    ])
  })

  it('starts a new record where a field comes round again', () => {
    none([
      'firstName: Test\nlastName: Colleague\n\nfirstName: Ann\nlastName: Student\n',
      '{"givenName":"Test","sn":"Colleague","givenName":"Ann","sn":"Student"}',
      'lastName: Colleague\nfirstName: Test\nlastName: Student Two\nfirstName: Ann\n',
    ])
    all([
      'firstName: Ann\nlastName: Lee\n\nfirstName: Test\nlastName: Student\n',
      '{"givenName":"Test","preferredFirstName":"Tess","sn":"Student"}',
      '{"givenName":"Test","bio":"first: be kind","sn":"Student","tags":[]}',
    ])
  })

  it('gives up on a comment that never closes, and still reads one that does', () => {
    all([`{givenName:'Test', a: ' /* ', /* } */ sn:'Student'}`])
    const started = performance.now()
    all([`{givenName:'Test', ${' /*'.repeat(70_000)} sn:'Student'}`])
    // Measured, not a timeout: nothing interrupts a walk that is slow. It took 18 s.
    expect(performance.now() - started).toBeLessThan(5000)
  }, 60_000)
})
