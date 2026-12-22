import { readFileSync } from 'node:fs'

const staff = JSON.parse(
  readFileSync(new URL('../config/staff.json', import.meta.url), 'utf8'),
)

export function staffOnly(req, res, next) {
  if (!req.user?.user) {
    return res.status(401).json({ error: 'Please sign in to continue.' })
  }

  const user = req.user.user
  const puid = user.ubcEduCwlPuid
  const email = typeof user.mail === 'string' ? user.mail.toLowerCase() : ''

  if (staff.puids.includes(puid) || staff.emails.includes(email)) return next()
  return res.status(403).json({ error: 'This page is for the instructor.' })
}
