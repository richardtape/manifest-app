import { randomUUID } from 'node:crypto'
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
function required(name) {
  if (!RAW[name]) throw new Error(`${name} is required and was not injected (§8)`)
  return RAW[name]
}
const CWL_ENABLED = RAW.SAML_ISSUER !== undefined
const client = new MongoClient(required('MONGODB_URI'))
const db = () => client.db(required('MONGODB_DB_NAME'))
if (AI_ENABLED) configureAi()

const app = express()
app.use(express.urlencoded({ extended: false }))
app.use(express.json({ limit: '100kb' }))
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
  app.get('/login/failed', (_req, res) => res.status(401).send('Sign-in did not complete. Please try again.'))
  app.get('/auth/logout', cwl.logout(required('MANIFEST_APP_URL')))
}

// Everything under /instructor, the page, its answers and its button, is for the staff in config/staff.json.
app.use('/instructor', staffOnly)

// Express 4 does not catch a rejected handler: this hands it to errorHandler.
const route = (handler) => (req, res, next) => handler(req, res).catch(next)

function signedIn(req, res, next) {
  const user = req.user?.user
  if (!user?.ubcEduCwlPuid) return res.status(401).json({ error: 'Please sign in with CWL.' })
  req.person = user
  req.puid = user.ubcEduCwlPuid
  next()
}
const fullName = (person) => [person.givenName, person.sn].filter(Boolean).join(' ') || person.mail || 'Student'

// One draft for each student, by PUID. `draftId` is what classmates' browsers know it by.
const submissions = () => db().collection('submissions')
// One comment for each reviewer of a draft: { draftId, reviewerPuid, text }.
const comments = () => db().collection('comments')
// One document, { _id: 'round', roster, startedAt }: the PUIDs of all who handed in, and when
// the reviewing started. Whether handing in is open is settled by one update to it.
const rounds = () => db().collection('rounds')
const theRound = () => rounds().findOne({ _id: 'round' })

// The start puts the roster in a random order for good. Each student reviews the next two in
// that circle, so with three or more everyone has two drafts, never their own, and every draft
// has two reviewers.
const FEWEST = 3
function reviewedBy(puid, { roster, startedAt }) {
  const at = roster.indexOf(puid)
  if (!startedAt || at < 0) return []
  return [1, 2].map((step) => roster[(at + step) % roster.length])
}
const shuffled = (list) =>
  list
    .map((item) => ({ item, place: Math.random() }))
    .sort((a, b) => a.place - b.place)
    .map(({ item }) => item)

app.get('/api/me', (req, res) =>
  req.user ? res.json(req.user.user) : res.status(401).json({ error: 'Please sign in with CWL.' }),
)

app.get('/api/student', signedIn, route(async (req, res) => {
  const round = await theRound()
  const own = await submissions().findOne({ _id: req.puid })
  const drafts = await submissions().find({ _id: { $in: reviewedBy(req.puid, round) } }).toArray()
  const written = await comments().find({ reviewerPuid: req.puid }).toArray()
  // Only the words: nothing here says who wrote them, and their order says nothing either.
  const received = await comments()
    .find({ draftId: own?.draftId ?? null }, { projection: { _id: 0, text: 1 } })
    .sort({ text: 1 })
    .toArray()
  res.json({
    name: fullName(req.person),
    started: Boolean(round.startedAt),
    ownDraft: own?.text ?? '',
    comments: received,
    assignedDrafts: drafts.map(({ draftId, text }) => ({
      id: draftId,
      text,
      comment: written.find((comment) => comment.draftId === draftId)?.text ?? '',
    })),
  })
}))

app.put('/api/submission', signedIn, route(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text || text.length > 10000)
    return res.status(400).json({ error: 'Enter a paragraph of up to 10,000 characters.' })
  // On the roster first, and only while handing in is open: nobody is left out of a start.
  const open = await rounds().updateOne({ _id: 'round', startedAt: null }, { $addToSet: { roster: req.puid } })
  if (!open.matchedCount)
    return res.status(409).json({ error: 'The reviewing has started, so paragraphs can no longer be handed in or changed.' })
  const now = new Date()
  await submissions().updateOne(
    { _id: req.puid },
    {
      $set: { text, name: fullName(req.person), mail: req.person.mail ?? '', updatedAt: now },
      $setOnInsert: { draftId: randomUUID(), createdAt: now },
    },
    { upsert: true },
  )
  res.json({ saved: true })
}))

app.put('/api/comments/:draftId', signedIn, route(async (req, res) => {
  const { draftId } = req.params
  const mine = reviewedBy(req.puid, await theRound())
  if (!(await submissions().findOne({ draftId, _id: { $in: mine } })))
    return res.status(403).json({ error: 'This draft is not assigned to you.' })
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text || text.length > 3000)
    return res.status(400).json({ error: 'Enter a comment of up to 3,000 characters.' })
  const now = new Date()
  await comments().updateOne(
    { draftId, reviewerPuid: req.puid },
    { $set: { text, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  )
  res.json({ saved: true })
}))

app.get('/instructor', (_req, res) => res.sendFile(new URL('./pages/instructor.html', import.meta.url).pathname))
// Asked by the first page, to know whether to show the way to the instructor's view.
app.get('/instructor/api/me', (_req, res) => res.json({ staff: true }))

app.get('/instructor/api/overview', route(async (_req, res) => {
  const round = await theRound()
  const drafts = await submissions().find({}).sort({ name: 1, _id: 1 }).toArray()
  const written = await comments().find({}).toArray()
  res.json({
    startedAt: round.startedAt,
    fewest: FEWEST,
    students: drafts.map((draft) => {
      const reviewed = reviewedBy(draft._id, round)
      return {
        name: draft.name,
        mail: draft.mail,
        draft: draft.text,
        received: written.filter((comment) => comment.draftId === draft.draftId).length,
        reviews: drafts
          .filter((other) => reviewed.includes(other._id))
          .map((other) => ({
            of: other.name,
            text: written.find((one) => one.draftId === other.draftId && one.reviewerPuid === draft._id)?.text ?? null,
          })),
      }
    }),
  })
}))

app.post('/instructor/api/start', route(async (_req, res) => {
  const { roster, startedAt } = await theRound()
  if (startedAt) return res.status(409).json({ error: 'The reviewing has already started.' })
  if (roster.length < FEWEST)
    return res.status(409).json({ error: `At least ${FEWEST} students must hand in before the reviewing can start.` })
  // Done only if nobody has handed in and nobody else has started it since we looked.
  const start = await rounds().updateOne(
    { _id: 'round', startedAt: null, roster },
    { $set: { startedAt: new Date(), roster: shuffled(roster) } },
  )
  if (!start.matchedCount)
    return res.status(409).json({ error: 'Something changed just as you pressed. Please look again, and press once more if the reviewing has not started.' })
  res.json({ started: true, students: roster.length })
}))

app.use(express.static(new URL('./public', import.meta.url).pathname))
app.get('/', (_req, res) => res.sendFile(new URL('./public/index.html', import.meta.url).pathname))
app.use(errorHandler)

await client.connect()
await Promise.all([
  comments().createIndex({ draftId: 1, reviewerPuid: 1 }, { unique: true }),
  rounds().updateOne({ _id: 'round' }, { $setOnInsert: { roster: [], startedAt: null } }, { upsert: true }),
])
const port = Number(required('PORT'))
app.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'info', msg: 'listening', port, auth: CWL_ENABLED })))
