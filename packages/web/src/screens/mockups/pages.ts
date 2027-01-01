import type { MockupPage, MockupView } from '@manifest-app/server/progress'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { OurRefusal, type Ours } from '../../ours/api.js'

export type Size = 'laptop' | 'phone'
export interface PageOf {
  design: MockupView
  page: MockupPage
  size: Size
}
export type Pages = (of: PageOf) => Promise<string>

/** One page of one drawing: a drawing that begins again uses the same names, at another time. */
export const keyOf = ({ design, page, size }: PageOf) =>
  [design.id, page.key, size, design.at].join('/')

/**
 * THE PAGES OF THE MOCK-UPS, EACH FETCHED ONCE and kept while the screen is open: up to 1 MB each, and never kept by the
 * browser. One that could not be fetched is forgotten, so it is asked for again when it is next looked at.
 */
export function usePages(ours: Ours, conversationId: string, expire: () => void): Pages {
  const signedOut = useRef(expire)
  useEffect(() => void (signedOut.current = expire))
  const [pages] = useState<Pages>(() => {
    const kept = new Map<string, Promise<string>>()
    return (of: PageOf) => {
      const key = keyOf(of)
      const there = kept.get(key)
      if (there !== undefined) return there
      const { design, page, size } = of
      const asked = ours.mockupPage(conversationId, {
        ...{ design: design.id, page: page.key, size },
      })
      kept.set(key, asked)
      asked.catch((error: unknown) => {
        kept.delete(key)
        if (error instanceof OurRefusal && error.status === 401) signedOut.current()
      })
      return asked
    }
  })
  return pages
}

/** A page's HTML, asked for once it is to be seen; null until it is here, and when it cannot be had (the plan's Task 11). */
export function usePage(pages: Pages, of: PageOf, isSeen: boolean): string | null {
  const [got, setGot] = useState<{ key: string; html: string } | null>(null)
  const key = keyOf(of)
  useEffect(() => {
    if (!isSeen) return
    let live = true
    pages(of).then(
      (html) => {
        if (live) setGot({ key, html })
      },
      () => undefined,
    )
    return () => {
      live = false
    }
    // `key` is all that `of` says: a frame of the stream brings the same page in a new object.
  }, [pages, key, isSeen])
  return got?.key === key ? got.html : null
}

/** Whether it has come into view, or nearly. Once it has, it stays: a page is not taken away and drawn again. */
export function useSeen(at: RefObject<Element | null>): boolean {
  const [isSeen, setIsSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (isSeen || at.current === null) return
    const watching = new IntersectionObserver(
      (all) => {
        if (all.some((one) => one.isIntersecting)) setIsSeen(true)
      },
      { rootMargin: '200px' },
    )
    watching.observe(at.current)
    return () => watching.disconnect()
  }, [at, isSeen])
  return isSeen
}
