import type { MockupView } from '@manifest-app/server/progress'
import { Button, SegmentedControl } from '@manifest-app/ui'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { words } from '../../words.js'
import { ChooseThis } from './choose.js'
import { frameName, SealedFrame } from './frame.js'
import { askOf, frontOf } from './model.js'
import type { LookedAt } from './looked-at.js'
import { NotLoaded } from './not-loaded.js'
import { keyOf, usePage, type Pages, type Size } from './pages.js'

const w = words.mockups
const SIZES: Size[] = ['laptop', 'phone']

const pageOf = (design: MockupView, key: string | undefined) =>
  design.pages.find((page) => page.key === key) ?? frontOf(design.pages)

/** The id of the name of the one that is open: where the focus goes as it opens. */
export const CLOSER_NAME = 'mockup-closer'

/** ONE MOCK-UP, AS LARGE AS THERE IS ROOM FOR: its pages by name, both sizes, and the others a press away. */
export function Closer({
  pages,
  designs,
  design,
  at,
  isEarly,
  canChoose,
  disabled,
  why,
  onLook,
  onBack,
  onChoose,
  children,
}: {
  pages: Pages
  designs: MockupView[]
  design: MockupView
  at: LookedAt
  isEarly: boolean
  canChoose: boolean
  disabled: boolean
  /** Why we would pick this one, when they asked us to; else null. */
  why: string | null
  onLook: (at: LookedAt) => void
  onBack: () => void
  onChoose: (design: string) => void
  /** Beside the page, or below it: what they would change. */
  children?: ReactNode
}) {
  const ids = useId()
  const [label, panel, reason] = [`${ids}-label`, `${ids}-panel`, `${ids}-why`]
  const name = CLOSER_NAME
  const itsPanel = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // What was pressed is gone with the page it stood on: the focus goes to what came.
  useEffect(() => heading.current?.focus(), [])
  const page = pageOf(design, at.page)
  return (
    <section className="closer" aria-labelledby={name}>
      <div>
        <Button kind="secondary" onClick={onBack}>
          {w.back}
        </Button>
      </div>
      <div className="closer__about">
        <div>
          <h2
            className="moment"
            id={name}
            ref={heading}
            tabIndex={-1}
            aria-describedby={why === null ? undefined : reason}
          >
            {design.name}
          </h2>
          <p className="body-lead">{design.say}</p>
          {why === null ? null : (
            <p className="body-lead" id={reason}>
              {w.wePick(why)}
            </p>
          )}
          {design.old ? <p className="body mockup__old">{w.old}</p> : null}
        </div>
        {canChoose ? (
          <div className="mockup__actions">
            <ChooseThis
              {...{ isEarly, disabled }}
              describedBy={name}
              onChoose={() => onChoose(design.id)}
            />
          </div>
        ) : null}
      </div>
      {page === undefined ? null : (
        <>
          <div className="closer__switches">
            {designs.length < 2 ? null : (
              <SegmentedControl
                label={w.title}
                options={designs.map(({ id, name }) => ({
                  ...{ value: id, label: name, controls: panel },
                }))}
                value={design.id}
                onChange={(id) => {
                  const next = designs.find((one) => one.id === id)!
                  onLook({ ...at, design: id, page: pageOf(next, page.key)?.key })
                }}
              />
            )}
            <SegmentedControl
              label={design.name}
              options={design.pages.map(({ key, title }) => ({
                ...{ value: key, label: title, controls: panel },
              }))}
              value={page.key}
              onChange={(key) => onLook({ ...at, page: key })}
            />
            <SegmentedControl
              role="radiogroup"
              label={page.title}
              options={SIZES.map((size) => ({ value: size, label: w.sizes[size] }))}
              value={at.size}
              onChange={(size) => onLook({ ...at, size: size as Size })}
            />
          </div>
          <div className={children ? 'closer__beside' : undefined}>
            <div
              id={panel}
              ref={itsPanel}
              tabIndex={-1}
              role="tabpanel"
              aria-label={page.title}
              className="closer__panel"
            >
              {/*
               * OURS, AND OUTSIDE THE FRAME, so no page can hide it or pass for us. It stays in sight as the page is
               * scrolled (app.css): a mock-up must never be taken for an app that is broken.
               */}
              <div className="closer__label" id={label}>
                <p>
                  <strong>{w.label.mockUp}</strong> {w.label.still} {askOf(page)}
                </p>
                {/* Nobody adds what stands before signing in: it is ours to write. */}
                {page.key === 'welcome' ? null : <p>{w.label.from}</p>}
              </div>
              <div className={`closer__frame closer__frame--${at.size}`}>
                <Page
                  key={keyOf({ design, page, size: at.size })}
                  {...{ pages, design, page, size: at.size, label, panel }}
                  onAgain={() => itsPanel.current?.focus()}
                />
              </div>
            </div>
            {children}
          </div>
        </>
      )}
    </section>
  )
}

/** The page itself, and the keyboard's way into it. Another page is another one of these, and so another frame. */
function Page({
  pages,
  label,
  panel,
  onAgain,
  ...of
}: Parameters<Pages>[0] & {
  pages: Pages
  label: string
  panel: string
  /** It is asked for once more, and the button that did it has gone. */
  onAgain: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const { html, again } = usePage(pages, of, true)
  if (again !== null)
    return (
      <NotLoaded
        size={of.size}
        isSaid
        of={panel}
        onAgain={() => {
          again()
          onAgain()
        }}
      />
    )
  return (
    <>
      {/*
       * Nothing in a cleaned page takes the keyboard, so Tab goes past it. This puts the keyboard in it: then the arrows
       * scroll it, and Tab leads out again.
       */}
      {html === null ? null : (
        <button
          type="button"
          className="closer__scroll"
          onClick={() => frame.current?.focus()}
        >
          {w.scroll}
        </button>
      )}
      <SealedFrame
        name={frameName(of.design, of.page)}
        size={of.size}
        html={html}
        describedBy={label}
        frame={frame}
      />
    </>
  )
}
