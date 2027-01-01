import { z } from 'zod/v4'
import { modelOrLevelNamed, wordsRefused } from '../build/checks/words.js'

/**
 * WHAT pi ANSWERS BEFORE IT DRAWS (kit/ideas.md): the pages, the same in all three designs, and the three. It is a
 * stranger's file. We take only what we have a use for, and where we refuse it the reason is ours alone: it says
 * which part, by its place, and never a word of what it read, so it may be given to pi or kept in a record.
 *
 * A design drawn again (kit/redraw.md) says the same of itself, in a file of its own, and is held to the same.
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
/** A design drawn again: its id is ours to give, and its pages are its own, for what the app does may have changed. */
export interface Redrawn {
  design: Omit<DesignIs, 'id'>
  pages: PageIs[]
}

/** The longest file we read. The trial's were under 6,000 characters. */
export const IDEAS_MOST = 64 * 1024
/** The longest `say` and `why`, in characters. */
export const SAY_MOST = 140
/** A name, a page's title, and whom it is for: a few words each. */
const NAME_MOST = 60

/** The two that every app has are called by words of ours, whatever pi calls them: those are not read. */
const OUR_TITLES = new Map<PageKey, string>([
  ['welcome', 'Before you sign in'],
  ['front', 'The front page'],
])

const PAGES = {
  signsIn: z.boolean(),
  pages: z.array(z.object({ file: z.string(), title: z.string(), for: z.string() })),
}
const DESIGN = {
  name: z.string(),
  say: z.string(),
  organised: z.string(),
  look: z.string(),
}
const SaidAgain = z.object({ ...PAGES, ...DESIGN })
const Said = z.object({
  ...PAGES,
  designs: z.array(z.object({ id: z.string(), ...DESIGN })),
  pick: z.object({ id: z.string(), why: z.string() }),
})

const THE_THREE = 'the designs are "one", "two" and "three", each once'
/**
 * What nobody would see in a line, or what would change how the rest of it is seen: another line, half a character, a
 * sign that turns the words round, and all that shows as nothing or as a blank. Accents and every script's letters are
 * none of these.
 */
const UNSEEN =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\u{1d159}]/u
/** Whose letters are written otherwise without one between them, as in Persian, Hindi, Malayalam and Sinhala. */
const JOINS = [
  ...['Arabic', 'Syriac', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya'],
  ...['Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar'],
]
  .map((script) => `\\p{scx=${script}}`)
  .join('')
/**
 * The honest uses of such a sign: after an emoji, for whether it has its colours; between two letters or marks of a
 * script that joins them by it; and between two emoji that are seen as one.
 */
const HONEST = new RegExp(
  [
    '(?<=\\p{Emoji})[\\ufe0e\\ufe0f]',
    `(?<=[\\p{L}\\p{M}])(?<=[${JOINS}])[\\u200c\\u200d](?=[\\p{L}\\p{M}])(?=[${JOINS}])`,
    '(?<=\\p{Extended_Pictographic}(?:\\ufe0f|\\p{Emoji_Modifier})?)\\u200d(?=\\p{Extended_Pictographic})',
  ].join('|'),
  'gu',
)
const LINE_END = /[\n\v\f\r\u0085\u2028\u2029]/
const A_WORD = /[\p{L}\p{N}]/u

/** Two names that a person would take for one are the same here. */
const plain = (name: string) =>
  name.normalize('NFKC').replace(HONEST, '').trim().replace(/\s+/g, ' ').toLowerCase()
const TAKEN = 'name: another design has it already'

/**
 * What a person reads, or why they may not. Its length comes first: a pattern may take seconds over a long one, and our
 * server with it. `wordsRefused` alone would quote a model's name as it was written.
 */
export function readRefused(said: string, most: number): string | null {
  if (said.length > most) return `say it in fewer words: at most ${most} characters`
  if (LINE_END.test(said)) return 'say it in one line of plain text'
  if (UNSEEN.test(said.replace(HONEST, '')))
    return 'there is a sign in it that nobody can see: take it out'
  if (!A_WORD.test(said)) return 'it is empty: say it in words'
  if (modelOrLevelNamed(said)) return "never a model's name, or a level of data"
  return wordsRefused(said)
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

/** What it makes of a file, or our word for why not. */
function orRefused<Its>(its: () => Its): Its | { refused: string } {
  try {
    return its()
  } catch (error) {
    if (error instanceof Refused) return { refused: error.message }
    throw error
  }
}

/** What is in a file of pi's, in the form we asked for. `named`: the file, as pi knows it. */
function formOf<Form>(named: string, form: z.ZodType<Form>, text: string): Form {
  if (text.length > IDEAS_MOST) refuse(`${named} is too long`)
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    refuse(`${named} is not JSON`)
  }
  const answer = form.safeParse(file)
  if (answer.success) return answer.data
  // The path has our own names in it, and numbers: what it has besides is never looked at.
  const at = answer.error.issues[0]?.path.join('.') ?? ''
  return refuse(`${named} has not the form we asked for${at === '' ? '' : `: ${at}`}`)
}

export const ideasIn = (text: string): Ideas | { refused: string } =>
  orRefused(() => {
    const { signsIn, pages, pick, ...said } = formOf('ideas.json', Said, text)
    const its = { signsIn, pages: pagesOf(pages, signsIn) }
    const designs = designsOf(said.designs)
    return { ...its, designs, pick: pickOf(pick, designs) }
  })

/** What a person reads after "We'd pick this one: ": without the same said again, where it surely is that. */
function pickOf(
  { id, why }: z.infer<typeof Said>['pick'],
  designs: DesignIs[],
): Ideas['pick'] {
  const design = designs.find((one) => one.id === id) ?? refuse(`pick: ${THE_THREE}`)
  const said = read('pick, why', why, SAY_MOST)
  const named = design.name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  const again = new RegExp(
    `^we(?:['’]d| would) (?:choose|pick) ["“‘']?${named}["”’']?:\\s+`,
    'iu',
  )
  const reason = said.replace(again, '')
  return { id: design.id, why: A_WORD.test(reason) ? reason : said }
}

/** `names`: of every design there is, the one it began from too. They stand side by side, so no two are alike. */
export const redrawnIn = (text: string, names: string[]): Redrawn | { refused: string } =>
  orRefused(() => {
    const { signsIn, pages, ...said } = formOf('design.json', SaidAgain, text)
    const design = designOf('', said)
    if (names.some((name) => plain(name) === plain(design.name))) refuse(TAKEN)
    return { design, pages: pagesOf(pages, signsIn) }
  })

/** The pages, as both files have them. */
const pagesFile = (pages: PageIs[]) => ({
  signsIn: pages.some(({ key }) => key === 'welcome'),
  pages: pages.map(({ key, title, who }) => ({ file: `${key}.html`, title, for: who })),
})

/** The ideas we kept, as `ideasIn` reads them: for a room that lost its own. */
export const ideasFile = ({ pages, designs, pick }: Ideas): string =>
  JSON.stringify({ ...pagesFile(pages), designs, pick }, null, 1)

/** A design's own `design.json`, as `redrawnIn` reads it: for a room where another is drawn from it. */
export const designFile = (
  { name, say, organised, look }: Redrawn['design'],
  pages: PageIs[],
): string =>
  JSON.stringify(
    { ...{ name, say }, ...pagesFile(pages), ...{ organised, look } },
    null,
    1,
  )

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
      title: OUR_TITLES.get(key) ?? read(`${at}, title`, title, NAME_MOST),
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

/** `at`: where it stands in its file, as a reason begins. */
const designOf = (
  at: string,
  { name, say, organised, look }: Redrawn['design'],
): Redrawn['design'] => ({
  name: read(`${at}name`, name, NAME_MOST),
  say: read(`${at}say`, say, SAY_MOST),
  organised,
  look,
})

function designsOf(designs: z.infer<typeof Said>['designs']): DesignIs[] {
  if (designs.length !== DESIGNS.length) refuse(THE_THREE)
  const names = new Set<string>()
  return DESIGNS.map((id) => {
    const n = designs.findIndex((design) => design.id === id)
    const at = `design ${n + 1}, `
    const its = designOf(at, designs[n] ?? refuse(THE_THREE))
    if (names.has(plain(its.name))) refuse(at + TAKEN)
    names.add(plain(its.name))
    return { id, ...its }
  })
}
