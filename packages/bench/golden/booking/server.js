import { readFileSync } from 'node:fs'
import express from 'express'
import passport from 'passport'
import { MongoClient } from 'mongodb'
import { configureCwl } from './auth/ubcshib.js'
import { sessionMiddleware } from './auth/session.js'
import { AI_ENABLED, configureAi } from './ai/llm.js'
import { errorHandler } from './errors.js'

const RAW = {
  MANIFEST_ENV: process.env.MANIFEST_ENV,
  MANIFEST_APP_URL: process.env.MANIFEST_APP_URL,
  MANIFEST_PROJECT_SLUG: process.env.MANIFEST_PROJECT_SLUG,
  PORT: process.env.PORT,
  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME,
  SAML_ISSUER: process.env.SAML_ISSUER,
}

function required(name, hint) {
  const value = RAW[name]
  if (!value) {
    throw new Error(`${name} is required and was not injected (§8)` + (hint ? `. ${hint}` : ''))
  }
  return value
}

const CWL_ENABLED = RAW.SAML_ISSUER !== undefined
const client = new MongoClient(
  required(
    'MONGODB_URI',
    'node-ts-mongo@1 binds a mongo service; declare one in manifest.yaml under `services:`',
  ),
)
const db = () => client.db(required('MONGODB_DB_NAME'))

if (AI_ENABLED) configureAi()

const staff = JSON.parse(
  readFileSync(new URL('./config/staff.json', import.meta.url), 'utf8'),
)

function requireStaff(req, res, next) {
  const user = req.user?.user
  if (!user) return res.status(401).json({ error: 'Please sign in to continue.' })

  const puid = user.ubcEduCwlPuid
  const email = typeof user.mail === 'string' ? user.mail.toLowerCase() : ''
  if (staff.puids.includes(puid) || staff.emails.includes(email)) return next()
  return res.status(403).json({ error: 'Instructor access is required.' })
}

function requireLogin(req, res, next) {
  if (!req.user?.user) return res.status(401).json({ error: 'Please sign in to continue.' })
  next()
}

// A slot is 15 minutes long and starts on the quarter hour, so no two can overlap. Its id
// IS its start time ('2026-12-23T18:00:00.000Z'), so one time cannot be offered twice, and
// comparing two ids as text compares the times.
const SLOT_MS = 15 * 60 * 1000
const LONGEST_STRETCH_MS = 12 * 60 * 60 * 1000
const slots = () => db().collection('office_hour_slots')
const bookings = () => db().collection('office_hour_bookings')
const endOf = (slotId) => new Date(Date.parse(slotId) + SLOT_MS).toISOString()
const now = () => new Date().toISOString()

/** The start of every 15-minute slot from `startsAt` to `endsAt`, or what is wrong with them. */
function cutIntoSlots(body) {
  const from = Date.parse(body?.startsAt)
  const to = Date.parse(body?.endsAt)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from)
    return { error: 'Enter an end time after the start time.' }
  if (from % SLOT_MS || to % SLOT_MS)
    return { error: 'Slots are 15 minutes long: start and end on the hour, or at 15, 30 or 45 minutes past.' }
  if (from <= Date.now()) return { error: 'Enter a start time that is still to come.' }
  if (to - from > LONGEST_STRETCH_MS) return { error: 'Offer at most 12 hours in one go.' }
  const starts = []
  for (let at = from; at < to; at += SLOT_MS) starts.push(new Date(at).toISOString())
  return { starts }
}

const app = express()
app.use(express.urlencoded({ extended: false }))
app.use(express.json())
app.use(sessionMiddleware(client))
app.set('trust proxy', 1)

app.get('/healthz', async (_req, res) => {
  try {
    await db().command({ ping: 1 })
    res.json({ status: 'ok', mongo: true })
  } catch (error) {
    res.status(503).json({ status: 'error', message: String(error) })
  }
})

if (CWL_ENABLED) {
  app.use(passport.initialize())
  app.use(passport.session())
  const cwl = configureCwl(client)

  app.get('/login', cwl.login)
  app.post('/auth/ubcshib/callback', cwl.callback, (_req, res) => res.redirect('/'))
  app.get('/login/failed', (_req, res) =>
    res.status(401).json({ error: 'Sign-in did not complete. Please try again.' }),
  )
  app.get('/auth/logout', cwl.logout(required('MANIFEST_APP_URL')))
}

app.get('/api/me', (req, res) => {
  const user = req.user?.user
  if (!user) return res.status(401).json({ error: 'Please sign in to continue.' })
  const email = typeof user.mail === 'string' ? user.mail : ''
  res.json({ email, instructor: staff.puids.includes(user.ubcEduCwlPuid) || staff.emails.includes(email.toLowerCase()) })
})

app.get('/api/slots', requireLogin, async (req, res, next) => {
  try {
    const [offered, booked] = await Promise.all([
      slots().find({ _id: { $gt: now() } }).sort({ _id: 1 }).toArray(),
      bookings().find({ slotId: { $gt: now() } }).toArray(),
    ])
    const bySlot = new Map(booked.map((booking) => [booking.slotId, booking]))
    const puid = req.user.user.ubcEduCwlPuid
    // Whoever holds a slot is never named here: it is 'mine', 'taken' or 'open'.
    res.json(offered.flatMap((slot) => {
      const booking = bySlot.get(slot._id)
      const times = { id: slot._id, startsAt: slot._id, endsAt: endOf(slot._id) }
      if (booking?.studentPuid === puid) return [{ ...times, booking: 'mine' }]
      if (slot.closed) return []
      if (booking) return [{ ...times, booking: 'taken' }]
      return [{ ...times, booking: 'open' }]
    }))
  } catch (error) {
    next(error)
  }
})

app.post('/api/bookings', requireLogin, async (req, res, next) => {
  try {
    const slotId = req.body?.slotId
    if (typeof slotId !== 'string')
      return res.status(400).json({ error: 'Choose an available office-hour time.' })
    const slot = await slots().findOne({ _id: slotId, closed: false })
    if (!slot || slotId <= now())
      return res.status(409).json({ error: 'That time is no longer available.' })
    const user = req.user.user
    const studentPuid = user.ubcEduCwlPuid
    // A booking whose time has come no longer counts as the one a student may hold.
    await bookings().updateMany({ studentPuid, slotId: { $lte: now() } }, { $set: { upcoming: false } })
    // Nothing is looked up first: the two unique indexes (at the end of this file) let only
    // one booking in for a slot, and one for a student, however close together they come.
    try {
      await bookings().insertOne({
        slotId,
        studentPuid,
        studentName: [user.givenName, user.sn].filter(Boolean).join(' '),
        studentEmail: typeof user.mail === 'string' ? user.mail : '',
        bookedAt: now(),
        upcoming: true,
      })
    } catch (error) {
      if (error?.code !== 11000) throw error
      const held = await bookings().findOne({ studentPuid, upcoming: true })
      return res.status(409).json({
        error: held
          ? 'You already have a booking, and you can hold one at a time. Cancel it first to choose another time.'
          : 'That time has just been booked by someone else. Please choose another.',
      })
    }
    res.status(201).json({ booked: true })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/bookings/:slotId', requireLogin, async (req, res, next) => {
  try {
    // Only their own, and only while it is still to come.
    const { deletedCount } = await bookings().deleteOne({
      studentPuid: req.user.user.ubcEduCwlPuid,
      slotId: { $eq: req.params.slotId, $gt: now() },
    })
    if (!deletedCount) return res.status(404).json({ error: 'You have no booking at that time to cancel.' })
    res.json({ cancelled: true })
  } catch (error) {
    next(error)
  }
})

app.get('/api/instructor/data', requireLogin, requireStaff, async (_req, res, next) => {
  try {
    const [offered, booked] = await Promise.all([
      slots().find({}).sort({ _id: 1 }).toArray(),
      bookings().find({}).sort({ slotId: 1 }).toArray(),
    ])
    const taken = new Set(booked.map((booking) => booking.slotId))
    res.json({
      slots: offered.map(({ _id, closed }) => ({
        id: _id,
        startsAt: _id,
        endsAt: endOf(_id),
        closed,
        booked: taken.has(_id),
      })),
      bookings: booked.map((booking) => ({
        name: booking.studentName || 'CWL account',
        email: booking.studentEmail,
        startsAt: booking.slotId,
        endsAt: endOf(booking.slotId),
      })),
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/instructor/slots', requireLogin, requireStaff, async (req, res, next) => {
  try {
    const { starts, error } = cutIntoSlots(req.body)
    if (error) return res.status(400).json({ error })
    // One that is there already is not added twice; one that was closed is opened again.
    await slots().bulkWrite(
      starts.map((_id) => ({ updateOne: { filter: { _id }, update: { $set: { closed: false } }, upsert: true } })),
    )
    res.status(201).json({ offered: starts.length })
  } catch (error) {
    next(error)
  }
})

// Closing stops new bookings. A student who already holds the slot keeps it.
app.put('/api/instructor/slots/:id', requireLogin, requireStaff, async (req, res, next) => {
  try {
    const closed = req.body?.closed
    if (typeof closed !== 'boolean') return res.status(400).json({ error: 'Say whether to close or open that time.' })
    const result = await slots().updateOne({ _id: req.params.id }, { $set: { closed } })
    if (!result.matchedCount) return res.status(404).json({ error: 'That office-hour time was not found.' })
    res.json({ saved: true })
  } catch (error) {
    next(error)
  }
})

app.use(express.static(new URL('./public/', import.meta.url).pathname))
app.get('/', (_req, res) => res.sendFile(new URL('./public/index.html', import.meta.url).pathname))
app.get('/me', (req, res) =>
  req.user ? res.json(req.user.user) : res.status(401).json({ error: 'not signed in' }),
)

app.use(errorHandler)

await client.connect()
// One booking for each slot.
await bookings().createIndex({ slotId: 1 }, { unique: true })
// One upcoming booking for each student.
await bookings().createIndex({ studentPuid: 1 }, { unique: true, partialFilterExpression: { upcoming: true } })
const port = Number(required('PORT'))
app.listen(port, '0.0.0.0', () =>
  console.log(JSON.stringify({ level: 'info', msg: 'listening', port, auth: CWL_ENABLED })),
)
