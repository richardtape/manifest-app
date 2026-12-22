import express from 'express'
import passport from 'passport'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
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

function required(name) {
  const value = RAW[name]
  if (!value) throw new Error(`${name} is required and was not injected (§8)`)
  return value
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

const staff = JSON.parse(readFileSync(new URL('./config/staff.json', import.meta.url), 'utf8'))
const isStaff = ({ ubcEduCwlPuid, mail }) => staff.puids.includes(ubcEduCwlPuid) ||
  (typeof mail === 'string' && staff.emails.includes(mail.toLowerCase()))
// Someone who opened a page gets a page back, and our own scripts get JSON.
const refuse = (req, res, status, error) => req.accepts(['json', 'html']) === 'html'
  ? res.status(status).send(`<p>${error} <a href="/">Go to the first page</a></p>`)
  : res.status(status).json({ error })
const signedIn = (req, res, next) => {
  if (!req.user?.user?.ubcEduCwlPuid) return refuse(req, res, 401, 'Please sign in first.')
  next()
}
const instructorOnly = (req, res, next) => signedIn(req, res, () => {
  if (!isStaff(req.user.user)) return refuse(req, res, 403, 'This page is for the instructor.')
  next()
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

// Every address under /instructor, the pages, what they ask for and every change, is staff only.
app.use('/instructor', instructorOnly)

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
const quizzes = () => db().collection('quizzes')
const answers = () => db().collection('quiz_answers')

app.get(['/me', '/api/me'], signedIn, (req, res) => res.json({ ...req.user.user, staff: isStaff(req.user.user) }))

// What a student is sent. Drafts are not there, and neither are the right answers and the
// explanations: those come only with the result of an attempt.
app.get('/api/quizzes', signedIn, asyncRoute(async (_req, res) => {
  const rows = await quizzes().find({ published: true }).sort({ updatedAt: -1 }).toArray()
  res.json(rows.map(({ _id, title, week }) => ({ _id, title, week })))
}))

app.get('/api/quizzes/:id', signedIn, asyncRoute(async (req, res) => {
  const quiz = await quizzes().findOne({ _id: req.params.id, published: true })
  if (!quiz) return res.status(404).json({ error: 'This quiz is not open.' })
  res.json({ _id: quiz._id, version: quiz.version, title: quiz.title, week: quiz.week, description: quiz.description,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options.map((text) => ({ text })),
    })) })
}))

app.post('/api/quizzes/:id/answers', signedIn, asyncRoute(async (req, res) => {
  // One update both finds the quiz and marks it as answered: it is taken only while it is open and
  // as the student saw it, and from then on it cannot be deleted.
  const quiz = await quizzes().findOneAndUpdate(
    { _id: req.params.id, published: true, version: String(req.body?.version) },
    { $set: { answered: true } }, { returnDocument: 'after' })
  if (!quiz) return res.status(409).json({ error: 'This quiz was closed or changed after you opened it. Please open it again.' })
  const chosen = req.body.answers ?? {}
  if (quiz.questions.some(q => !Number.isInteger(chosen[q.id]) || chosen[q.id] < 0 || chosen[q.id] >= q.options.length))
    return res.status(400).json({ error: 'Choose one answer for every question.' })
  // The attempt keeps its own words, so it still reads right if the quiz is changed later.
  const review = quiz.questions.map(q => ({
    questionId: q.id,
    question: q.prompt,
    chosen: q.options[chosen[q.id]],
    correct: chosen[q.id] === q.correctIndex,
    explanation: q.explanation,
  }))
  const attempt = {
    _id: randomUUID(), quizId: quiz._id, quizTitle: quiz.title,
    studentPuid: req.user.user.ubcEduCwlPuid, studentMail: req.user.user.mail ?? '',
    answers: review, score: review.filter(item => item.correct).length, total: review.length, submittedAt: new Date(),
  }
  await answers().insertOne(attempt)
  res.status(201).json(attempt)
}))

app.get('/api/my-answers', signedIn, asyncRoute(async (req, res) => {
  const rows = await answers().find({ studentPuid: req.user.user.ubcEduCwlPuid })
    .sort({ submittedAt: -1 }).toArray()
  res.json(rows)
}))

app.get('/instructor', (_req, res) => res.sendFile(new URL('./public/instructor.html', import.meta.url).pathname))
app.get('/instructor/api/quizzes', asyncRoute(async (_req, res) => {
  res.json(await quizzes().find({}).sort({ updatedAt: -1 }).toArray())
}))
app.post('/instructor/api/quizzes', asyncRoute(async (req, res) => {
  const quiz = validateQuiz(req.body)
  if (quiz.error) return res.status(400).json({ error: quiz.error })
  const now = new Date()
  const document = { _id: randomUUID(), ...quiz.value, version: randomUUID(), answered: false,
    createdBy: req.user.user.ubcEduCwlPuid, createdAt: now, updatedAt: now }
  await quizzes().insertOne(document)
  res.status(201).json(document)
}))
app.put('/instructor/api/quizzes/:id', asyncRoute(async (req, res) => {
  const quiz = validateQuiz(req.body)
  if (quiz.error) return res.status(400).json({ error: quiz.error })
  const updated = await quizzes().findOneAndUpdate({ _id: req.params.id }, { $set: { ...quiz.value, version: randomUUID(), updatedAt: new Date() } }, { returnDocument: 'after' })
  if (!updated) return res.status(404).json({ error: 'Quiz not found.' })
  res.json(updated)
}))
app.put('/instructor/api/quizzes/:id/published', asyncRoute(async (req, res) => {
  const updated = await quizzes().findOneAndUpdate({ _id: req.params.id }, { $set: { published: req.body?.published === true } }, { returnDocument: 'after' })
  if (!updated) return res.status(404).json({ error: 'Quiz not found.' })
  res.json(updated)
}))
app.delete('/instructor/api/quizzes/:id', asyncRoute(async (req, res) => {
  const result = await quizzes().deleteOne({ _id: req.params.id, answered: false })
  if (!result.deletedCount) return res.status(409).json({ error: 'Students have answered this quiz, so we keep it and its results. Unpublish it to close it.' })
  res.json({ deleted: true })
}))

app.get('/instructor/results/:id', (_req, res) => res.sendFile(new URL('./public/results.html', import.meta.url).pathname))
app.get('/instructor/results/:id/data', asyncRoute(async (req, res) => {
  const results = await resultsOf(req.params.id)
  if (!results) return res.status(404).json({ error: 'Quiz not found.' })
  res.json(results)
}))
app.get('/instructor/results/:id/download', asyncRoute(async (req, res) => {
  const results = await resultsOf(req.params.id)
  if (!results) return res.status(404).json({ error: 'Quiz not found.' })
  const { title, questions, attempts } = results
  const header = ['Submitted (Vancouver time)', 'Student', 'Score', 'Out of', ...questions.map((q, i) => `${i + 1}. ${q.question}`)]
  const lines = attempts.map(attempt => [
    attempt.submittedAt.toLocaleString('sv-SE', { timeZone: 'America/Vancouver' }),
    attempt.studentMail || attempt.studentPuid, attempt.score, attempt.total,
    ...questions.map(q => {
      const answer = attempt.answers.find(item => item.questionId === q.id)
      return answer ? (answer.correct ? 'Right' : 'Wrong') : ''
    }),
  ])
  // The mark at the start tells Excel that the file is UTF-8.
  res.attachment(`${title} results.csv`)
    .send('\uFEFF' + [header, ...lines].map(line => line.map(csvCell).join(',') + '\r\n').join(''))
}))

/** A quiz's attempts, newest first, and how often each of its questions was answered wrong in them. */
async function resultsOf(quizId) {
  const quiz = await quizzes().findOne({ _id: quizId })
  if (!quiz) return null
  const attempts = await answers().find({ quizId }).sort({ submittedAt: -1 }).toArray()
  const questions = new Map(quiz.questions.map(q => [q.id, { id: q.id, question: q.prompt, answered: 0, missed: 0 }]))
  for (const answer of attempts.flatMap(attempt => attempt.answers)) {
    // A question taken out of the quiz since still has its answers.
    if (!questions.has(answer.questionId))
      questions.set(answer.questionId, { id: answer.questionId, question: answer.question, answered: 0, missed: 0 })
    const count = questions.get(answer.questionId)
    count.answered += 1
    if (!answer.correct) count.missed += 1
  }
  return { title: quiz.title, questions: [...questions.values()], attempts }
}

/** Quoted, and never read as a formula by a spreadsheet. */
function csvCell(value) {
  const text = String(value)
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
}

function validateQuiz(body) {
  if (!body || typeof body.title !== 'string' || !body.title.trim()) return { error: 'Add a quiz title.' }
  if (!Array.isArray(body.questions) || body.questions.length < 1) return { error: 'Add at least one question.' }
  const questions = []
  for (const question of body.questions) {
    if (typeof question?.prompt !== 'string' || !question.prompt.trim() ||
        !Array.isArray(question.options) || question.options.length < 2 ||
        question.options.some(option => typeof option !== 'string' || !option.trim()) ||
        !Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex >= question.options.length ||
        typeof question.explanation !== 'string' || !question.explanation.trim())
      return { error: 'Each question needs text, two or more choices, a correct choice, and an explanation.' }
    // A question keeps its id when the quiz is edited, so that its results stay together.
    const known = typeof question.id === 'string' && question.id && !questions.some(({ id }) => id === question.id)
    questions.push({ id: known ? question.id : randomUUID(), prompt: question.prompt.trim(),
      options: question.options.map(option => option.trim()), correctIndex: question.correctIndex, explanation: question.explanation.trim() })
  }
  return { value: { title: body.title.trim(), week: String(body.week ?? '').trim(), description: String(body.description ?? '').trim(),
    published: body.published === true, questions } }
}

app.use(express.static(new URL('./public', import.meta.url).pathname))
app.get('/', (_req, res) => res.sendFile(new URL('./public/index.html', import.meta.url).pathname))
app.use(errorHandler)

await client.connect()
const port = Number(required('PORT'))
app.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'info', msg: 'listening', port, auth: CWL_ENABLED })))
