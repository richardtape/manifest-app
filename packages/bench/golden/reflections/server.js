import express from 'express'
import passport from 'passport'
import { MongoClient } from 'mongodb'
import { configureCwl } from './auth/ubcshib.js'
import { sessionMiddleware } from './auth/session.js'
import { staffOnly } from './auth/staff.js'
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
    throw new Error(
      `${name} is required and was not injected (§8)` + (hint ? `. ${hint}` : ''),
    )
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

const app = express()
app.use(express.urlencoded({ extended: false }))
app.use(express.json({ limit: '16kb' }))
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
    res.status(401).send('Sign-in did not complete. Please try again.'),
  )
  app.get('/auth/logout', cwl.logout(required('MANIFEST_APP_URL')))
}

// Everything under /instructor, page and answers alike, is for the staff in config/staff.json.
app.use('/instructor', staffOnly)

// Express 4 does not catch a rejected handler: this hands it to errorHandler.
const route = (handler) => (req, res, next) => handler(req, res).catch(next)

function signedIn(req, res, next) {
  const user = req.user?.user
  if (!user?.ubcEduCwlPuid) {
    return res.status(401).json({ error: 'Please sign in to continue.' })
  }
  req.reflectionUser = {
    puid: user.ubcEduCwlPuid,
    name: [user.givenName, user.sn].filter(Boolean).join(' ') || 'CWL student',
  }
  next()
}

const weeks = Array.from({ length: 12 }, (_, index) => ({
  week: index + 1,
  title: `Week ${index + 1} reading`,
}))

app.get('/api/me', (req, res) => {
  if (!req.user?.user) return res.status(401).json({ error: 'Please sign in.' })
  const user = req.user.user
  res.json({ name: [user.givenName, user.sn].filter(Boolean).join(' ') || 'CWL student' })
})

app.get('/api/weeks', signedIn, route(async (req, res) => {
  const reflections = db().collection('reflections')
  const own = await reflections
    .find({ puid: req.reflectionUser.puid }, { projection: { _id: 0, puid: 0 } })
    .toArray()
  const ownByWeek = new Map(own.map((item) => [item.week, item]))
  const results = await Promise.all(
    weeks.map(async (reading) => {
      const posted = ownByWeek.get(reading.week)
      // Sent only to someone who has posted for this same week.
      const classmates = posted
        ? await reflections
            .find(
              { week: reading.week, puid: { $ne: req.reflectionUser.puid } },
              { projection: { _id: 0, puid: 0, week: 0 } },
            )
            .sort({ createdAt: 1 })
            .toArray()
        : []
      return { ...reading, ownReflection: posted ?? null, classmates }
    }),
  )
  res.json({ weeks: results })
}))

app.post('/api/reflections', signedIn, route(async (req, res) => {
  const week = Number(req.body?.week)
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!Number.isInteger(week) || week < 1 || week > weeks.length) {
    return res.status(400).json({ error: 'Choose a week from the list.' })
  }
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Write a reflection of up to 2,000 characters.' })
  }

  // One each per week: the unique index below settles two posts at once.
  const now = new Date()
  await db().collection('reflections').updateOne(
    { puid: req.reflectionUser.puid, week },
    {
      $set: { text, name: req.reflectionUser.name, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  )
  res.json({ saved: true })
}))

app.get('/instructor', (_req, res) => res.sendFile(new URL('./pages/instructor.html', import.meta.url).pathname))
app.get('/instructor/api/me', (_req, res) => res.json({ instructor: true }))
app.get('/instructor/api/reflections', route(async (_req, res) => {
  const reflections = await db()
    .collection('reflections')
    .find({}, { projection: { _id: 0, puid: 0 } })
    .sort({ week: 1, createdAt: 1 })
    .toArray()
  res.json({ reflections })
}))

app.get('/me', (req, res) =>
  req.user ? res.json(req.user.user) : res.status(401).json({ error: 'Please sign in.' }),
)
app.use(express.static(new URL('./public/', import.meta.url).pathname))
app.get('/', (_req, res) => res.sendFile(new URL('./public/index.html', import.meta.url).pathname))

app.use(errorHandler)

await client.connect()
await db().collection('reflections').createIndex({ puid: 1, week: 1 }, { unique: true })
const port = Number(required('PORT'))
app.listen(port, '0.0.0.0', () =>
  console.log(JSON.stringify({ level: 'info', msg: 'listening', port, auth: CWL_ENABLED })),
)
