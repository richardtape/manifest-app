/**
 * Is the page usable, and how does it look. Advisory: neither is part of Works.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { LAYOUT_DEFAULTS, layoutProblems } from '../../../scripts/walk/layout.ts'
import type { Gateway } from './gateway.ts'

const PHONE = 375
/** The width a tab is opened at (`Tab.open`). */
const DESK = 1280

/** What `usable` needs of a tab: an expression run in its page, and its window's width. */
export interface Measurable {
  evaluate<T>(expression: string): Promise<T>
  setWidth(width: number): Promise<void>
}

let axe: string | undefined
const axeSource = () =>
  (axe ??= readFileSync(
    createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
    'utf8',
  ))

/**
 * Evaluated, not added as a script, so a page's content policy does not refuse it. The
 * findings are the rules broken, however many elements break each.
 */
const countSerious = () => `${axeSource()}
;window.axe.run(document, { resultTypes: ['violations'] }).then((r) =>
  r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').length)`

/**
 * A page with no viewport tag is laid out 980 wide on a phone and overflows nothing, so the
 * width it was laid out at is asked too.
 */
const fits = () => `(() => {
  const __name = (f) => f
  return document.documentElement.clientWidth <= ${PHONE} &&
    (${layoutProblems.toString()})(${JSON.stringify(LAYOUT_DEFAULTS)}).length === 0
})()`

/** The current page's serious and critical findings, and whether it fits a phone. */
export async function usable(
  tab: Measurable,
): Promise<{ axeSerious: number; fits375: boolean }> {
  const axeSerious = await tab.evaluate<number>(countSerious())
  try {
    await tab.setWidth(PHONE)
    return { axeSerious, fits375: await tab.evaluate<boolean>(fits()) }
  } finally {
    await tab.setWidth(DESK)
  }
}

const RUBRIC = `These are screenshots of the main page of a small web app made for a university course, at a desktop's width and a phone's, as its instructor and a student see it.
Score how it looks from 1 to 5: 5 reads as designed for this task, 3 is plain but clear, 1 is confusing or broken.
Answer with JSON only: {"score": <1 to 5>, "why": "<one sentence>"}`

/** The judge's score of the screenshots, or null when it did not give one. */
export async function looks(
  gateway: Gateway,
  shots: string[],
  read: (path: string) => Buffer = (path) => readFileSync(path),
): Promise<{ score: number; why: string } | null> {
  if (shots.length === 0) return null
  try {
    const { message } = await gateway.chat({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: RUBRIC },
            ...shots.map((path) => ({
              type: 'image_url',
              image_url: {
                url: `data:image/png;base64,${read(path).toString('base64')}`,
              },
            })),
          ],
        },
      ],
    })
    const json = /\{[\s\S]*\}/.exec(String((message as { content?: unknown }).content))
    const { score, why } = JSON.parse(json?.[0] ?? 'null') as {
      score?: unknown
      why?: unknown
    }
    return Number.isInteger(score) && Number(score) >= 1 && Number(score) <= 5
      ? { score: Number(score), why: String(why ?? '') }
      : null
  } catch {
    // Advisory: a failed judge loses a score, never a run.
    return null
  }
}
