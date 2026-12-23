/** WHO THE APP UNDER TRIAL IS OPENED AS, without CWL: what a sign-in leaves behind, and nothing more. */
import { createHmac } from 'node:crypto'

const USAGE =
  'usage: sign-in-as staff | student | student2 | <PUID> <email>\nIt prints a Cookie header.'

/** Made up, and nobody: `example.ca` is kept for that. */
const STUDENTS = {
  student: {
    puid: 'STUDENT00001',
    email: 'one@student.example.ca',
    name: ['First', 'Student'],
  },
  student2: {
    puid: 'STUDENT00002',
    email: 'two@student.example.ca',
    name: ['Second', 'Student'],
  },
}

/**
 * `staff` is config/staff.json's text, or null for none: the owner is whoever the app says it is.
 *
 * @param {string[]} asked
 * @param {string | null} staff
 */
export function whoIs([who, email], staff) {
  if (who === undefined) throw new Error(USAGE)
  if (Object.hasOwn(STUDENTS, who)) return STUDENTS[who]
  if (who !== 'staff') {
    if (!email?.includes('@')) throw new Error(`Give their email too.\n${USAGE}`)
    return { puid: who, email, name: ['Another', 'Person'] }
  }
  let puid
  try {
    puid = JSON.parse(staff).puids[0]
  } catch {
    // None, or not what it should be: the same thing to say.
  }
  if (typeof puid !== 'string')
    throw new Error(
      'config/staff.json names nobody under puids: write it from the brief first, or give a PUID and an email',
    )
  return { puid, email: email ?? 'owner@example.ca', name: ['The', 'Instructor'] }
}

const DAY = 24 * 60 * 60 * 1000
export const lastsUntil = (now) => new Date(now.getTime() + DAY)

/** As the blueprint's sign-in keeps one (its auth/session.js and ubcshib.js, and ubc-manifest-signin). */
export const sessionOf = ({ puid, email, name: [givenName, sn] }, now) =>
  JSON.stringify({
    cookie: {
      originalMaxAge: DAY,
      expires: lastsUntil(now).toISOString(),
      secure: true,
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
    },
    passport: {
      user: {
        profile: { attributes: {} },
        user: { ubcEduCwlPuid: puid, mail: email, givenName, sn },
      },
    },
  })

/** A session's cookie, signed as express-session signs it. */
export function cookieOf(id, secret) {
  const signature = createHmac('sha256', secret)
    .update(id)
    .digest('base64')
    .replace(/=+$/, '')
  return `connect.sid=${encodeURIComponent(`s:${id}.${signature}`)}`
}
