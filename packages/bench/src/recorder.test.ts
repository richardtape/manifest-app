import { describe, expect, it } from 'vitest'
import { bodyText, unframed } from './recorder.ts'

const bytes = (text: string, encoding: BufferEncoding = 'utf8') =>
  Buffer.from(text, encoding)

describe('bodyText', () => {
  it('reads text by its bytes, whatever its type says', () => {
    expect(bodyText(bytes('a,é'), 'application/octet-stream')).toBe('a,é')
    expect(bodyText(bytes('{}'), '')).toBe('{}')
    expect(bodyText(bytes('é', 'latin1'), 'text/plain; charset="ISO-8859-1"')).toBe('é')
    expect(bodyText(bytes('é', 'latin1'), 'text/html')).toBe('é')
    expect(bodyText(bytes('né', 'utf16le'), 'text/csv; charset=utf-16le')).toBe('né')
  })

  it('leaves pictures and fonts empty, but not a drawing, which is text', () => {
    expect(bodyText(bytes('x'), 'image/png')).toBe('')
    expect(bodyText(bytes('x'), 'application/octet-stream', 'Font')).toBe('')
    expect(bodyText(bytes('<svg>Ann</svg>'), 'image/svg+xml', 'Image')).toBe(
      '<svg>Ann</svg>',
    )
  })

  it('says of anything else that it is unread, never that it is empty', () => {
    expect(bodyText(bytes('%PDF-1.4'), 'application/pdf')).toBeNull()
    expect(
      bodyText(Uint8Array.of(0x50, 0x4b, 3, 4, 0xff), 'application/octet-stream'),
    ).toBeNull()
    expect(bodyText(bytes('a\0b'), 'application/octet-stream')).toBeNull()
    expect(bodyText(bytes('x'), 'text/plain; charset=nonsense')).toBeNull()
  })
})

describe('unframed', () => {
  it("takes a library's framing off JSON", () => {
    expect(unframed('42["note",{"a":1}]')).toBe('["note",{"a":1}]')
    expect(unframed('42/staff,7["note"]')).toBe('["note"]')
    expect(unframed('a["{}"]')).toBe('["{}"]')
  })

  it('leaves alone what has none', () => {
    for (const plain of ['{"a":1}', '[1]', 'plain words', '42', 'see [1] and {2}'])
      expect(unframed(plain)).toBeNull()
  })
})
