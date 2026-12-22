const notice = document.querySelector('#notice')
const list = document.querySelector('#quiz-list')
const view = document.querySelector('#quiz-view')
const historyBox = document.querySelector('#history')
let currentQuiz = null

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } })
  if (!response.ok) {
    if (response.status === 401) throw Object.assign(new Error('Please sign in with your CWL to take a quiz.'), { signIn: true })
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || 'We could not load this information. Please try again.')
  }
  return response.json()
}
function message(error) {
  notice.innerHTML = `${escapeHtml(error.message)}${error.signIn ? ' <a href="/login">Sign in</a>' : ''}`
  notice.classList.add('show')
}
function clearMessage() { notice.classList.remove('show'); notice.textContent = '' }

async function load() {
  try {
    const [me, quizzes, attempts] = await Promise.all([api('/api/me'), api('/api/quizzes'), api('/api/my-answers')])
    document.querySelector('#welcome').textContent = me.mail ? `You are signed in as ${me.mail}.` : 'Welcome.'
    document.querySelector('#instructor-link').classList.toggle('hidden', !me.staff)
    list.innerHTML = quizzes.length ? quizzes.map(q => `<button class="quiz-link" data-id="${escapeAttr(q._id)}"><strong>${escapeHtml(q.title)}</strong>${q.week ? `<br><span class="muted">${escapeHtml(q.week)}</span>` : ''}</button>`).join('') : '<p class="muted">Your instructor has not posted a quiz yet.</p>'
    list.querySelectorAll('button').forEach(button => button.addEventListener('click', () => openQuiz(button.dataset.id)))
    showHistory(attempts)
  } catch (error) { message(error) }
}
async function openQuiz(id) {
  clearMessage()
  try {
    const quiz = await api(`/api/quizzes/${encodeURIComponent(id)}`)
    currentQuiz = quiz
    list.querySelectorAll('.quiz-link').forEach(button => button.classList.toggle('active', button.dataset.id === id))
    view.innerHTML = `<h2>${escapeHtml(quiz.title)}</h2>${quiz.description ? `<p class="muted">${escapeHtml(quiz.description)}</p>` : ''}<form id="answer-form">${quiz.questions.map((q, i) => `<section class="question"><h3>${i + 1}. ${escapeHtml(q.prompt)}</h3>${q.options.map((option, j) => `<label class="choice"><input type="radio" name="${escapeAttr(q.id)}" value="${j}" required><span>${escapeHtml(option.text)}</span></label>`).join('')}</section>`).join('')}<button type="submit">Submit answers</button></form>`
    view.querySelector('form').addEventListener('submit', submitAnswers)
    view.scrollIntoView({ block: 'start' })
  } catch (error) { message(error) }
}
async function submitAnswers(event) {
  event.preventDefault()
  clearMessage()
  const form = new FormData(event.currentTarget)
  const submit = event.currentTarget.querySelector('button[type=submit]')
  const answers = Object.fromEntries(currentQuiz.questions.map(q => [q.id, form.has(q.id) ? Number(form.get(q.id)) : null]))
  // One press is one attempt, however often the button is pressed.
  submit.disabled = true
  try {
    const attempt = await api(`/api/quizzes/${encodeURIComponent(currentQuiz._id)}/answers`, { method: 'POST', body: JSON.stringify({ version: currentQuiz.version, answers }) })
    showAttempt(attempt)
    showHistory(await api('/api/my-answers'))
  } catch (error) { message(error); submit.disabled = false }
}
function showAttempt(attempt) {
  clearMessage()
  view.innerHTML = `<h2>${escapeHtml(attempt.quizTitle)}</h2><p class="score">Your score: ${attempt.score} / ${attempt.total}</p>${attempt.answers.map((a, i) => `<section class="question"><h3>${i + 1}. ${escapeHtml(a.question)}</h3><p>You chose: ${escapeHtml(a.chosen)}</p><div class="feedback ${a.correct ? 'correct' : 'incorrect'}"><strong>${a.correct ? 'Correct.' : 'Not quite.'}</strong> ${escapeHtml(a.explanation)}</div></section>`).join('')}<button type="button" id="try-again">Try this quiz again</button>`
  view.querySelector('#try-again').addEventListener('click', () => openQuiz(attempt.quizId))
  list.querySelectorAll('.quiz-link').forEach(button => button.classList.remove('active'))
  view.scrollIntoView({ block: 'start' })
}
function showHistory(attempts) {
  historyBox.innerHTML = attempts.length ? attempts.map(a => `<div class="attempt"><button data-attempt="${escapeAttr(a._id)}"><strong>${escapeHtml(a.quizTitle)}</strong> · ${a.score}/${a.total} · ${new Date(a.submittedAt).toLocaleString()}</button></div>`).join('') : '<p class="muted">Your submitted quizzes will appear here.</p>'
  historyBox.querySelectorAll('[data-attempt]').forEach(button => button.addEventListener('click', () => showAttempt(attempts.find(a => a._id === button.dataset.attempt))))
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) }
function escapeAttr(value) { return escapeHtml(value) }
load()
