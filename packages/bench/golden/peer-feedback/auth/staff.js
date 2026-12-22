import { readFileSync } from 'node:fs'

const staff = JSON.parse(readFileSync(new URL('../config/staff.json', import.meta.url), 'utf8'))
const puids = new Set(staff.puids)
const emails = new Set(staff.emails)

/** Allow only the instructor and people listed in config/staff.json. */
export function staffOnly(req, res, next) {
  const user = req.user?.user
  if (!user) return res.status(401).json({ error: 'sign-in required' })

  const email = typeof user.mail === 'string' ? user.mail.toLowerCase() : ''
  if (puids.has(user.ubcEduCwlPuid) || emails.has(email)) return next()

  return res.status(403).json({ error: 'staff access required' })
}
