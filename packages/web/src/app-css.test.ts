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
})
