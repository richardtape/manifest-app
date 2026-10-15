import type { Schemas } from '@manifest/contract'
import { Button, Card, FieldCount, StateChip } from '@manifest-app/ui'
import { useState } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { navigate } from '../../router.js'
import { words } from '../../words.js'
import { AtWork } from '../agents/working-too.js'
import { countOf, LIMITS, tooLong } from '../limits.js'
import { mintRequest } from '../making/token.js'
import { PressNotice } from './notice.js'
import { pressFailed, useFocusBack, type Notice } from './press.js'

const w = words.change

/**
 * ASK FOR A CHANGE (walk-through moment 8; F4 Task 9): their words, as they would say them to a
 * colleague. The press mints a token in their session, named for what they asked, and sends
 * their words and the token to our server in one request; then the conversation, which plans
 * the change, or waits its turn. **F7 Task 3**: an agent of theirs at work is said here, with the
 * rule at the moment it bites; the press is never held for it.
 */
export function AskForChange({
  platform,
  ours,
  project,
  me,
  expire,
  now,
}: {
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  /** F7 Task 3: the reader, whose own agent is *"Your agent"*. */
  me: Pick<Schemas['Me'], 'id'>
  expire: () => void
  /** The shell's clock, for whether their agent is at work. */
  now?: () => Date
}) {
  const [text, setText] = useState('')
  const [asking, setAsking] = useState(false)
  const [reference, setReference] = useState<Notice>()
  const focus = useFocusBack<HTMLDivElement>()
  const count = countOf(text, LIMITS.description)

  const ask = async () => {
    const theirs = text.trim()
    setReference(undefined)
    setAsking(true)
    let step = 'mintToken'
    try {
      const minted = await platform.mintToken(
        project.id,
        mintRequest(theirs, 'changing'),
        crypto.randomUUID(),
      )
      step = 'startChange'
      const made = await ours.startChange(project.id, {
        words: theirs,
        token: minted.secret,
        tokenId: minted.token.id,
      })
      navigate(
        `/apps/${encodeURIComponent(project.slug)}/conversations/${encodeURIComponent(made.id)}`,
      )
    } catch (error) {
      setAsking(false)
      const failed = pressFailed(error, step)
      if (failed.expired) expire()
      else {
        setReference(failed)
        focus.back()
      }
    }
  }

  return (
    <div className="describe">
      <div className="describe__main">
        <h1 className="page-title">{w.title}</h1>
        <p className="body-lead">{w.lead}</p>
        {reference === undefined ? null : (
          <div role="alert">
            <Card tone="attention">
              <PressNotice
                notice={reference}
                name={project.name}
                couldnt={w.couldntAsk}
              />
            </Card>
          </div>
        )}
        {/* The review's I1: above their words, never between them and the press. */}
        <AtWork
          platform={platform}
          ours={ours}
          project={project}
          me={me}
          starting
          expire={expire}
          {...(now === undefined ? {} : { now })}
        />
        <div className="mf-field">
          <label className="mf-field__label" htmlFor="change-words">
            {w.label}
          </label>
          {/* F2's description box: the field's input class, recorded (Decision 10). */}
          <textarea
            id="change-words"
            className="mf-field__input describe__words"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={count === undefined ? undefined : 'change-words-count'}
          />
          {count === undefined ? null : <FieldCount id="change-words-count" {...count} />}
        </div>
        <div className="describe__actions" ref={focus.at}>
          {asking ? (
            <StateChip state="working" label={w.asking} />
          ) : (
            <Button
              kind="primary"
              disabled={text.trim() === '' || tooLong(text, LIMITS.description)}
              onClick={() => void ask()}
            >
              {w.ask}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
