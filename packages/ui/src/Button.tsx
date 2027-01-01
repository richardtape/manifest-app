import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { cx } from './cx.js'

export interface ButtonProps {
  kind?: 'primary' | 'secondary' | 'tertiary' | 'danger' | 'ghostDanger'
  size?: 'sm'
  /** Renders an <a> instead of a <button>. */
  href?: string
  /** The bundle hands this to the element, so it receives the click (index.d.ts says `() => void`). */
  onClick?: (event: MouseEvent<HTMLElement>) => void
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  /** OURS: for a page that puts the focus back on what was pressed. */
  id?: string
  /** The id of what says which one this is, beside it (`aria-describedby`): two of one name. */
  describedBy?: string
  /** Whether what it opens is open (`aria-expanded`), and that thing's id (`aria-controls`). */
  expanded?: boolean
  controls?: string
  children?: ReactNode
  className?: string
  style?: CSSProperties
}

/** Attributes in the bundle's order, so the markup is the reference's (Decision 2). */
export function Button(props: ButtonProps) {
  const className = cx(
    'mf-btn',
    'mf-btn--' + (props.kind || 'primary'),
    props.size === 'sm' && 'mf-btn--sm',
    props.className,
  )
  if (props.href)
    return (
      <a
        id={props.id}
        className={className}
        style={props.style}
        onClick={props.onClick}
        href={props.href}
        aria-describedby={props.describedBy}
      >
        {props.children}
      </a>
    )
  return (
    <button
      id={props.id}
      className={className}
      style={props.style}
      onClick={props.onClick}
      type={props.type || 'button'}
      disabled={props.disabled}
      aria-describedby={props.describedBy}
      aria-expanded={props.expanded}
      aria-controls={props.controls}
    >
      {props.children}
    </button>
  )
}
