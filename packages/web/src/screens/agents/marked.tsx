import { MONO } from './model.js'

/**
 * A sentence with a value of the request's own in mono, where `MONO` marks it (D15.2): the question's
 * card and an agent's page (m213) say a CWL login or an email as the request gave it, the same way.
 */
export function Marked({ text, mono }: { text: string; mono: string | null }) {
  if (mono === null) return <>{text}</>
  const [before = '', after = ''] = text.split(MONO)
  return (
    <>
      {before}
      <span className="mono">{mono}</span>
      {after}
    </>
  )
}
