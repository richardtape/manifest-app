import type { Intake, Story, StoryEdits } from '@manifest-app/server/progress'
import { Button, Card, FieldCount, StateChip } from '@manifest-app/ui'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { OurRefusal } from '../../ours/api.js'
import { words } from '../../words.js'
import { countOf, countOfLength, LIMITS, tooLong } from '../limits.js'

type List = NonNullable<Intake['stories']>

const ABOUT = ['students', 'you', 'edges'] as const
const NO_EDITS: StoryEdits = { changed: {}, removed: [], added: [] }

/**
 * THEIR EDITS, ON A LIST ANOTHER WINDOW MOVED ON: kept where the line is still the one they read. An
 * id alone is not enough: a list written again uses the numbers for other lines.
 */
function carried(edits: StoryEdits, before: Story[], now: Story[]): StoryEdits {
  const textOf = (list: Story[], id: string) => list.find((line) => line.id === id)?.text
  const same = (id: string) =>
    textOf(now, id) !== undefined && textOf(now, id) === textOf(before, id)
  return {
    changed: Object.fromEntries(Object.entries(edits.changed).filter(([id]) => same(id))),
    removed: edits.removed.filter(same),
    added: edits.added,
  }
}

/**
 * WHAT PEOPLE WILL BE ABLE TO DO, TO AGREE OR PUT RIGHT (asking better questions): before it has a
 * name, so nothing exists while they correct it.
 * - **Their edits stay on the page until they press**, and are sent exactly as typed.
 * - **A list that comes back is said aloud**, with the focus on its first marked line.
 * - **Nothing typed is lost** to a failure, a reload or another window.
 */
export function Stories({
  stories,
  working,
  notice,
  again,
  refusal,
  onSend,
}: {
  stories: List
  /** What we are doing with it, or null. */
  working: string | null
  notice?: ReactNode
  /** Set at each press: the same press, made again with what the page holds then. */
  again: RefObject<(() => void) | null>
  /** The stream's latest refusal: what was sent is not answered, and stays theirs. */
  refusal: unknown
  /** `said`: what we got wrong, with *That's not it*; null is yes. Throws when it was not taken. */
  onSend: (said: string | null, edits: StoryEdits) => Promise<void>
}) {
  const { version, list } = stories
  const [edits, setEdits] = useState<StoryEdits>(stories.sent?.edits ?? NO_EDITS)
  const [saying, setSaying] = useState(stories.sent?.words != null)
  const [wrong, setWrong] = useState(stories.sent?.words ?? '')
  const [moved, setMoved] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  /** What takes the focus once it is drawn, by its `data-at`. */
  const focusOn = useRef<string | undefined>(undefined)
  /** The version what they sent is about, while it waits for our answer; else null. */
  const [awaited, setAwaited] = useState<number | null>(null)
  const [shown, setShown] = useState({ version, list })

  // THE LIST MOVED ON. Answered, everything sent is in it, or said above it; moved by another
  // window, what they had not sent is kept. Set while drawing, so the old edits never show on it.
  if (shown.version !== version) {
    setShown({ version, list })
    if (awaited === shown.version) {
      setAwaited(null)
      setEdits(NO_EDITS)
      setSaying(false)
      setWrong('')
      setMoved(false)
      focusOn.current = stories.changed[0] ?? 'title'
    } else setEdits(carried(edits, shown.list, list))
  }
  useEffect(() => {
    if (refusal !== undefined) setAwaited(null)
  }, [refusal])
  useEffect(() => {
    if (focusOn.current === undefined) return
    page.current?.querySelector<HTMLElement>(`[data-at="${focusOn.current}"]`)?.focus()
    focusOn.current = undefined
  })

  const edit = (next: Partial<StoryEdits>, focus?: string) => {
    setEdits((current) => ({ ...current, ...next }))
    focusOn.current = focus
  }
  const without = (id: string) =>
    Object.fromEntries(Object.entries(edits.changed).filter(([key]) => key !== id))

  const added = edits.added.filter(({ text }) => text.trim() !== '')
  const left = list.length - edits.removed.length + added.length
  // No line has a limit, nor how many (Rich, 2026-12-22): the list as a whole has, as they leave it.
  const size = [
    ...list
      .filter(({ id }) => !edits.removed.includes(id))
      .map(({ id, text }) => edits.changed[id] ?? text),
    ...added.map(({ text }) => text),
  ].reduce((sum, text) => sum + text.length, 0)
  const whole = countOfLength(size, LIMITS.list)
  const over = size > LIMITS.list
  const blank = Object.values(edits.changed).some((text) => text.trim() === '')

  const send = (kind: 'yes' | 'wrong') => {
    // A line opened and left as it was, or emptied and then said to be wrong, is not an edit.
    const changed = Object.fromEntries(
      Object.entries(edits.changed).filter(
        ([id, text]) =>
          text.trim() !== '' && text !== list.find((line) => line.id === id)?.text,
      ),
    )
    setAwaited(version)
    setMoved(false)
    onSend(kind === 'yes' ? null : wrong.trim(), { ...edits, changed, added }).catch(
      (error: unknown) => {
        setAwaited(null)
        if (error instanceof OurRefusal && error.code === 'STORIES_CHANGED')
          setMoved(true)
      },
    )
  }
  const latest = useRef(send)
  latest.current = send
  // A version's own press alone; after a reload, the one that was sent and never answered.
  useEffect(() => {
    const kind = stories.sent?.words == null ? 'yes' : 'wrong'
    again.current = stories.sent === null ? null : () => latest.current(kind)
    // As the list moves on, never at a frame of the same one.
  }, [version])
  const press = (kind: 'yes' | 'wrong') => {
    again.current = () => latest.current(kind)
    send(kind)
  }

  const mark = (text: string) => <span className="plan__changed">{text}</span>
  const which = (text: string) => <span className="visually-hidden">{`: ${text}`}</span>
  const box = (
    at: string,
    label: ReactNode,
    value: string,
    onChange: (value: string) => void,
    limit: number = LIMITS.list,
  ) => {
    const count = countOf(value, limit)
    return (
      <div className="mf-field">
        <label className="mf-field__label" htmlFor={`line-${at}`}>
          {label}
        </label>
        <textarea
          id={`line-${at}`}
          data-at={at}
          className="mf-field__input stories__box"
          rows={2}
          value={value}
          readOnly={working !== null}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={count === undefined ? undefined : `line-${at}-count`}
        />
        {count === undefined ? null : <FieldCount id={`line-${at}-count`} {...count} />}
      </div>
    )
  }

  const row = (line: Story) => {
    const { id, text } = line
    const out = edits.removed.includes(id)
    const typing = edits.changed[id]
    const putBack = (
      <button
        type="button"
        className="mf-btn mf-btn--tertiary"
        data-at={`${id}-back`}
        onClick={() =>
          edit(
            {
              changed: without(id),
              removed: edits.removed.filter((one) => one !== id),
            },
            `${id}-change`,
          )
        }
      >
        {words.stories.putBack}
        {which(text)}
      </button>
    )
    return (
      <li key={id} className="stories__line" data-at={id} tabIndex={-1}>
        {out ? (
          <s className="stories__text">{text}</s>
        ) : typing === undefined ? (
          <p className="stories__text">{text}</p>
        ) : (
          box(
            `${id}-box`,
            <>
              {words.stories.ownWords}
              {which(text)}
            </>,
            typing,
            (value) => edit({ changed: { ...edits.changed, [id]: value } }),
          )
        )}
        {out || typing !== undefined ? null : (
          <>
            {stories.changed.includes(id) ? mark(words.stories.changed) : null}
            {line.from === null ? mark(words.stories.guess) : null}
            {line.instead === null ? null : (
              <p className="stories__instead">
                {words.stories.youFirstSaid(line.instead)}
              </p>
            )}
          </>
        )}
        {working !== null ? null : (
          <div className="stories__actions">
            {out || typing !== undefined ? (
              putBack
            ) : (
              <>
                <button
                  type="button"
                  className="mf-btn mf-btn--tertiary"
                  data-at={`${id}-change`}
                  onClick={() =>
                    edit({ changed: { ...edits.changed, [id]: text } }, `${id}-box`)
                  }
                >
                  {words.stories.change}
                  {which(text)}
                </button>
                <button
                  type="button"
                  className="mf-btn mf-btn--tertiary"
                  onClick={() => edit({ removed: [...edits.removed, id] }, `${id}-back`)}
                >
                  {words.stories.leaveOut}
                  {which(text)}
                </button>
              </>
            )}
          </div>
        )}
      </li>
    )
  }

  const takenOut = [...stories.couldNot, ...stories.removed]
  const fitted = stories.changed.length > 0 || stories.removed.length > 0
  return (
    <div className="describe" ref={page}>
      <div className="describe__main">
        <h1 className="page-title" data-at="title" tabIndex={-1}>
          {stories.again ? words.stories.titleAgain : words.stories.title}
        </h1>
        <p className="body-lead">{words.stories.lead}</p>
        {/* Always there, so a screen reader says what changed as it comes. */}
        <div role="status" className="stories__said">
          {fitted ? <p className="body-lead">{words.stories.changedToFit}</p> : null}
          {stories.cannot.length === 0 ? null : (
            <p className="body-lead">
              {stories.cannot.length === 1
                ? words.nameIt.cannotOne(stories.cannot[0]!)
                : words.nameIt.cannotMany(stories.cannot.join('; '))}
            </p>
          )}
        </div>
        {notice}
        {moved ? (
          <div role="alert">
            <Card tone="attention">
              <p className="body-lead">{words.stories.changedElsewhere}</p>
            </Card>
          </div>
        ) : null}
        {takenOut.length === 0 ? null : (
          <ul className="stories__list">
            {takenOut.map((text) => (
              <li key={text} className="stories__line">
                <s className="stories__text">{text}</s>
                {mark(words.stories.takenOut)}
              </li>
            ))}
          </ul>
        )}
        {ABOUT.map((about) => (
          <section key={about} className="stories__section">
            <h2 className="subheading">{words.stories.headings[about]}</h2>
            <ul className="stories__list">
              {list.filter((line) => line.about === about).map(row)}
            </ul>
            {edits.added.map((line, n) =>
              line.about !== about ? null : (
                <div key={n}>
                  {box(`added-${n}`, words.stories.addLabel, line.text, (text) =>
                    edit({
                      added: edits.added.map((one, m) =>
                        m === n ? { ...one, text } : one,
                      ),
                    }),
                  )}
                </div>
              ),
            )}
            {working !== null ? null : (
              <div>
                <Button
                  kind="tertiary"
                  onClick={() =>
                    edit(
                      { added: [...edits.added, { about, text: '' }] },
                      `added-${edits.added.length}`,
                    )
                  }
                >
                  {words.stories.add}
                  {which(words.stories.headings[about])}
                </Button>
              </div>
            )}
          </section>
        ))}
        {whole === undefined ? null : <FieldCount id="list-count" {...whole} />}
        <div className="describe__actions">
          {working !== null ? (
            <StateChip state="working" label={working} />
          ) : (
            <>
              <Button
                kind="primary"
                disabled={left <= 0 || blank || over}
                onClick={() => press('yes')}
              >
                {words.stories.yes}
              </Button>
              <Button
                kind="tertiary"
                onClick={() => {
                  setSaying(!saying)
                  if (!saying) focusOn.current = 'wrong'
                }}
              >
                {words.stories.notIt}
              </Button>
            </>
          )}
        </div>
        {saying ? (
          <section className="stories__section">
            <h2 className="subheading">{words.stories.wrongTitle}</h2>
            {box('wrong', words.stories.ownWords, wrong, setWrong, LIMITS.wrong)}
            {working !== null ? null : (
              <div>
                <Button
                  kind="secondary"
                  disabled={wrong.trim() === '' || tooLong(wrong, LIMITS.wrong) || over}
                  onClick={() => press('wrong')}
                >
                  {words.describe.carryOn}
                </Button>
              </div>
            )}
          </section>
        ) : null}
      </div>
      <Card title={words.stories.asideTitle} className="describe__aside">
        <p className="body-lead">{words.stories.aside}</p>
      </Card>
    </div>
  )
}
