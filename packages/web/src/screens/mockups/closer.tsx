import type { MockupView } from '@manifest-app/server/progress'
import { Button, SegmentedControl } from '@manifest-app/ui'
import { useEffect, useId, useRef, type Ref } from 'react'
import { words } from '../../words.js'
import { ChooseThis } from './choose.js'
import { frameName, SealedFrame } from './frame.js'
import { askOf, frontOf } from './model.js'
import { keyOf, usePage, type Pages, type Size } from './pages.js'

const w = words.mockups
const SIZES: Size[] = ['laptop', 'phone']

/** What is looked at: a design, one of its pages (its front page, when it has not that one), and a size. */
export interface LookedAt {
  design: string
  page: string | undefined
  size: Size
}
const pageOf = (design: MockupView, key: string | undefined) =>
  design.pages.find((page) => page.key === key) ?? frontOf(design.pages)

/** ONE MOCK-UP, AS LARGE AS THERE IS ROOM FOR: its pages by name, both sizes, and the others a press away. */
export function Closer({
  pages,
  designs,
  design,
  at,
  isEarly,
  canChoose,
  disabled,
  onLook,
  onBack,
}: {
  pages: Pages
  designs: MockupView[]
  design: MockupView
  at: LookedAt
  isEarly: boolean
  canChoose: boolean
  disabled: boolean
  onLook: (at: LookedAt) => void
  onBack: () => void
}) {
  const ids = useId()
  const [name, label, panel] = [`${ids}-name`, `${ids}-label`, `${ids}-panel`]
  const heading = useRef<HTMLHeadingElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // What was pressed is gone with the page it stood on: the focus goes to what came.
  useEffect(() => heading.current?.focus(), [])
  const page = pageOf(design, at.page)
  return (
    <section className="closer" aria-labelledby={name}>
      <div>
        <Button kind="secondary" onClick={onBack}>
          {w.proposed.back}
        </Button>
      </div>
      <div className="closer__about">
        <div>
          <h2 className="moment" id={name} ref={heading} tabIndex={-1}>
            {design.name}
          </h2>
          <p className="body-lead">{design.say}</p>
        </div>
        {canChoose ? (
          <div className="mockup__actions">
            <ChooseThis isEarly={isEarly} disabled={disabled} describedBy={name} />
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
          <div id={panel} className="closer__panel">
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
              {/*
               * Nothing in a cleaned page takes the keyboard, so Tab goes past it. This puts the keyboard in it: then
               * the arrows scroll it, and Tab leads out again.
               */}
              <button
                type="button"
                className="closer__scroll"
                onClick={() => frame.current?.focus()}
              >
                {w.proposed.scroll}
              </button>
              <Page
                key={keyOf({ design, page, size: at.size })}
                {...{ pages, design, page, size: at.size, label, frame }}
              />
            </div>
          </div>
        </>
      )}
    </section>
  )
}

/** The page itself. Another page is another one of these, and so another frame. */
function Page({
  pages,
  label,
  frame,
  ...of
}: Parameters<Pages>[0] & {
  pages: Pages
  label: string
  frame: Ref<HTMLIFrameElement>
}) {
  return (
    <SealedFrame
      name={frameName(of.design, of.page)}
      size={of.size}
      html={usePage(pages, of, true)}
      describedBy={label}
      frame={frame}
    />
  )
}
