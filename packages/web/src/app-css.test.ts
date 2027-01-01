import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * THE APP'S CSS, READ AS TEXT (as the design system's `styles.test.ts` reads its own): what jsdom
 * cannot see, because it applies no stylesheet. Each case names a rule a person depends on.
 */
const CSS = readFileSync(new URL('./app.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)
const BASE = readFileSync(new URL('../../ui/src/base.css', import.meta.url), 'utf8')

/** The declarations of every top-level rule whose selectors include `selector`. */
function declarationsFor(selector: string): string {
  return [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === selector))
    .map((m) => m[2] ?? '')
    .join(';')
}

describe('app.css', () => {
  it('a card’s last line has no space beneath it: a one-line notice sits in its card (minors m5)', () => {
    expect(declarationsFor('.app-main .mf-card .body-lead:last-child')).toMatch(
      /margin-bottom:\s*0/,
    )
  })

  it('a support reference is kept whole, never broken at its hyphen (minors m6)', () => {
    expect(declarationsFor('.support-ref__code')).toMatch(/white-space:\s*nowrap/)
  })

  it('a plan’s detail never widens the page: it fits at 375 px, however long a word is', () => {
    expect(declarationsFor('.plan__detail')).toMatch(/overflow-wrap:\s*anywhere/)
    expect(declarationsFor('.plan__detail')).toMatch(/min-width:\s*0/)
  })

  it('fenced text keeps how far each line is in, and still wraps', () => {
    expect(declarationsFor('.plan__detail .plan__fence')).toMatch(
      /white-space:\s*pre-wrap/,
    )
  })

  it('the mock-ups: three side by side at 1440, and one below the other at 390', () => {
    const columns = [
      ...CSS.matchAll(/\.mockups__three\s*\{[^}]*?grid-template-columns:\s*([^;]+);/g),
    ].map((m) => [
      m[1],
      /@media \(max-width: (\d+)px\) \{\s*$/.exec(CSS.slice(0, m.index))?.[1],
    ])
    // The narrowest comes last, so it wins.
    expect(columns).toEqual([
      ['repeat(3, minmax(0, 1fr))', undefined],
      ['repeat(2, minmax(0, 1fr))', '1099'],
      ['minmax(0, 1fr)', '799'],
    ])
  })

  it('a mock-up is drawn at its true size and made smaller, and never widens the page', () => {
    expect(declarationsFor('.sealed')).toMatch(/overflow:\s*hidden/)
    expect(declarationsFor('.sealed__frame')).toMatch(/position:\s*absolute/)
    expect(declarationsFor('.sealed__frame')).toMatch(/transform:\s*scale\(var\(--fit/)
    for (const one of ['.mockup', '.mockup__view', '.closer'])
      expect(declarationsFor(one), one).toMatch(/min-width:\s*0/)
    for (const one of ['.mockups__lead', '.mockup__about', '.closer__label'])
      expect(declarationsFor(one), one).toMatch(/overflow-wrap:\s*anywhere/)
  })

  it('the mock-up they chose is as wide as suits it, and no wider than a message', () => {
    expect(declarationsFor('.said')).toMatch(/max-width:\s*88%/)
    expect(declarationsFor('.chosen')).toMatch(/max-width:\s*min\(88%, \d+px\)/)
  })

  it('our label stays in sight over a mock-up, however far it is scrolled', () => {
    const label = declarationsFor('.closer__label')
    expect([/position:\s*sticky/.test(label), /top:\s*0/.test(label)]).toEqual([
      true,
      true,
    ])
    // Anything that hides what runs over it would hold the label in place.
    for (const one of [
      '.closer',
      '.closer__panel',
      '.mockups',
      '.app-main',
      '.app-shell',
      '.mock-frame',
      '.mock-frame > :not(.mock-banner)',
      'body',
    ])
      expect(declarationsFor(one), one).not.toMatch(/overflow(?!-wrap)/)
    // The page beneath is the design system's.
    expect(BASE).toMatch(/body\s*\{/)
    expect(BASE).not.toMatch(/overflow(?!-wrap)/)
  })

  it('a page that did not load keeps its place, grows with its words, and its button can be pressed in a small view', () => {
    expect(declarationsFor('.not-loaded')).not.toMatch(/overflow(?!-wrap)|height/)
    expect(declarationsFor('.mockup__view .not-loaded .mf-btn')).toMatch(/z-index:\s*1/)
  })

  it('a place for what is heard takes no room while nothing is seen in it; one line of text keeps its space', () => {
    const pulledUp = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /margin-top:\s*calc\(-1/.test(m[2] ?? ''))
      .flatMap((m) => (m[1] ?? '').split(',').map((one) => one.trim()))
      .filter((one) => one.startsWith('.mockups') || one.includes('only-heard'))
    expect(pulledUp).toEqual([
      ".mockups > [role='status']:empty",
      '.mockups > .is-only-heard',
    ])
  })

  it('a small view takes no press of its own: the button over it does', () => {
    expect(declarationsFor('.sealed--small .sealed__frame')).toMatch(
      /pointer-events:\s*none/,
    )
  })
})
