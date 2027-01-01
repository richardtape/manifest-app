import { z } from 'zod/v4'
import { modelOrLevelNamed, wordsRefused } from '../build/checks/words.js'

/**
 * WHAT pi ANSWERS BEFORE IT DRAWS (kit/ideas.md): the pages, the same in all three designs, and the three. It is a
 * stranger's file. We take only what we have a use for, and where we refuse it the reason is ours alone: it says
 * which part, by its place, and never a word of what it read, so it may be given to pi or kept in a record.
 */

/** Its file's name, without `.html`: `welcome`, `front`, and one for each kind of person. PAGE_KEY holds it. */
export type PageKey = 'welcome' | 'front' | (string & {})
export const PAGE_KEY = /^[a-z][a-z0-9-]{0,30}$/
export interface PageIs {
  key: PageKey
  title: string
  /** Whom it is for, as it stands in *"Is everything here that … need to see and do?"* */
  who: string
}
export const DESIGNS = ['one', 'two', 'three'] as const
export interface DesignIs {
  id: (typeof DESIGNS)[number]
  name: string
  say: string
  /** For the agent that builds it, and never read by a person: nothing here has looked at its words. */
  organised: string
  /** The same. */
  look: string
}
export interface Ideas {
  signsIn: boolean
  pages: PageIs[]
  designs: DesignIs[]
  pick: { id: DesignIs['id']; why: string }
}

/** The longest file we read. The trial's were under 6,000 characters. */
export const IDEAS_MOST = 64 * 1024
/** The longest `say` and `why`, in characters. */
export const SAY_MOST = 140
/** A name, a page's title, and whom it is for: a few words each. */
const NAME_MOST = 60

const Said = z.object({
  signsIn: z.boolean(),
  pages: z.array(z.object({ file: z.string(), title: z.string(), for: z.string() })),
  designs: z.array(
    z.object({
      ...{ id: z.string(), name: z.string(), say: z.string() },
      ...{ organised: z.string(), look: z.string() },
    }),
  ),
  pick: z.object({ id: z.string(), why: z.string() }),
})

const THE_THREE = 'the designs are "one", "two" and "three", each once'
/** What a line cannot hold: another line, or a sign that turns the words round. */
const NOT_ONE_LINE = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u

/** What a person reads, or why they may not. `wordsRefused` alone would quote a model's name as it was written. */
function readRefused(said: string, most: number): string | null {
  if (said === '') return 'it is empty: say it in words'
  if (NOT_ONE_LINE.test(said)) return 'say it in one line of plain text'
  if (modelOrLevelNamed(said)) return "never a model's name, or a level of data"
  return (
    wordsRefused(said) ??
    (said.length > most ? `say it in fewer words: at most ${most} characters` : null)
  )
}

/** Never leaves this file. */
class Refused extends Error {}
const refuse = (why: string): never => {
  throw new Refused(why)
}
function read(where: string, words: string, most: number): string {
  const said = words.trim()
  const why = readRefused(said, most)
  return why === null ? said : refuse(`${where}: ${why}`)
}

export function ideasIn(text: string): Ideas | { refused: string } {
  try {
    return ideasOf(text)
  } catch (error) {
    if (error instanceof Refused) return { refused: error.message }
    throw error
  }
}

function ideasOf(text: string): Ideas {
  if (text.length > IDEAS_MOST) refuse('ideas.json is too long')
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    refuse('ideas.json is not JSON')
  }
  const answer = Said.safeParse(file)
  if (!answer.success) {
    // The path has our own names in it, and numbers: what it has besides is never looked at.
    const at = answer.error.issues[0]?.path.join('.') ?? ''
    return refuse(`ideas.json has not the form we asked for${at === '' ? '' : `: ${at}`}`)
  }
  const { signsIn, pages, designs, pick } = answer.data
  return {
    signsIn,
    pages: pagesOf(pages, signsIn),
    designs: designsOf(designs),
    pick: {
      id: DESIGNS.find((id) => id === pick.id) ?? refuse(`pick: ${THE_THREE}`),
      why: read('pick, why', pick.why, SAY_MOST),
    },
  }
}

function pagesOf(pages: z.infer<typeof Said>['pages'], signsIn: boolean): PageIs[] {
  const [fewest, most] = signsIn ? [3, 7] : [2, 6]
  if (pages.length < fewest || pages.length > most)
    refuse(
      `there must be ${fewest} to ${most} pages when ${signsIn ? 'people sign' : 'nobody signs'} in`,
    )
  const its = pages.map(({ file, title, for: who }, n) => {
    const at = `page ${n + 1}`
    const key = file.endsWith('.html') ? file.slice(0, -'.html'.length) : ''
    if (!PAGE_KEY.test(key))
      refuse(
        `${at}: its file is a short name in lower-case letters, digits and hyphens, and .html`,
      )
    return {
      key,
      title: read(`${at}, title`, title, NAME_MOST),
      who: read(`${at}, for`, who, NAME_MOST),
    }
  })
  const keys = new Set(its.map(({ key }) => key))
  if (keys.size < its.length) refuse('two pages have the same file')
  if (!keys.has('front')) refuse('there is no front.html')
  if (signsIn && !keys.has('welcome'))
    refuse('people sign in, and there is no welcome.html')
  if (!signsIn && keys.has('welcome'))
    refuse('nobody signs in, so there can be no welcome.html')
  return its
}

function designsOf(designs: z.infer<typeof Said>['designs']): DesignIs[] {
  if (designs.length !== DESIGNS.length) refuse(THE_THREE)
  return DESIGNS.map((id) => {
    const n = designs.findIndex((design) => design.id === id)
    const { name, say, organised, look } = designs[n] ?? refuse(THE_THREE)
    const at = `design ${n + 1}`
    return {
      id,
      name: read(`${at}, name`, name, NAME_MOST),
      say: read(`${at}, say`, say, SAY_MOST),
      organised,
      look,
    }
  })
}
