const notice = document.querySelector('#notice')
const questionList = document.querySelector('#question-list')
let quizzes = []
let questionsMade = 0
// Whether the form holds something that is not saved.
let unsaved = false

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    if (response.status === 401) throw Object.assign(new Error('Please sign in with your CWL.'), { signIn: true })
    if (response.status === 403) throw new Error('This page is for the instructor.')
    throw new Error(data.error || 'We could not complete that action.')
  }
  return response.json()
}
function tell(text, signIn = false) {
  notice.innerHTML = `${escapeHtml(text)}${signIn ? ' <a href="/login">Sign in</a>' : ''}`
  notice.classList.add('show')
}
function clearNotice() { notice.textContent = ''; notice.classList.remove('show') }
function addQuestion(data = {}) {
  const index = questionList.children.length
  const block = document.createElement('section')
  block.className = 'question-editor'
  // The right-answer buttons of one question share a name, so marking one unmarks the others.
  block.dataset.mark = `right-answer-${++questionsMade}`
  block.innerHTML = `<input type="hidden" class="question-id"><h3>Question ${index + 1}</h3><label>Question text<textarea class="prompt" rows="2" required></textarea></label><p class="muted">Write the choices, and mark the one that is right.</p><div class="options"></div><button type="button" class="secondary tiny-button add-option">Add a choice</button><label>Explanation for the student<textarea class="explanation" rows="2" required placeholder="Say why the right answer is right."></textarea></label><button type="button" class="secondary tiny-button remove-question">Remove question</button>`
  block.querySelector('.question-id').value = data.id || ''
  block.querySelector('.prompt').value = data.prompt || ''
  block.querySelector('.explanation').value = data.explanation || ''
  const options = data.options?.length ? data.options : ['', '']
  options.forEach((text, i) => addOption(block, text, i === data.correctIndex))
  block.querySelector('.add-option').addEventListener('click', () => addOption(block, '', false))
  block.querySelector('.remove-question').addEventListener('click', () => { block.remove(); unsaved = true; renumber() })
  questionList.append(block)
  renumber()
}
function addOption(block, text = '', correct = false) {
  const row = document.createElement('div')
  row.className = 'option-row'
  row.innerHTML = `<input type="text" required><label class="mark"><input type="radio" name="${block.dataset.mark}" required> Right answer</label><button type="button" class="secondary tiny-button">Remove</button>`
  row.querySelector('input[type=radio]').checked = correct
  row.querySelector('input[type=text]').value = text
  row.querySelector('button').addEventListener('click', () => {
    if (block.querySelectorAll('.option-row').length <= 2) return tell('A question needs at least two choices.')
    row.remove()
    unsaved = true
    renumber()
  })
  block.querySelector('.options').append(row)
  renumber()
}
function renumber() {
  questionList.querySelectorAll('.question-editor').forEach((block, i) => {
    block.querySelector('h3').textContent = `Question ${i + 1}`
    block.querySelectorAll('.option-row').forEach((row, j) => {
      const text = row.querySelector('input[type=text]')
      text.placeholder = `Choice ${j + 1}`
      text.setAttribute('aria-label', `Choice ${j + 1}`)
      row.querySelector('input[type=radio]').setAttribute('aria-label', `Choice ${j + 1} is the right answer`)
      row.querySelector('button').setAttribute('aria-label', `Remove choice ${j + 1}`)
    })
  })
}
function readQuestions() {
  return [...questionList.querySelectorAll('.question-editor')].map(block => {
    const rows = [...block.querySelectorAll('.option-row')]
    return { id: block.querySelector('.question-id').value || undefined, prompt: block.querySelector('.prompt').value,
      options: rows.map(row => row.querySelector('input[type=text]').value),
      correctIndex: rows.findIndex(row => row.querySelector('input[type=radio]').checked),
      explanation: block.querySelector('.explanation').value }
  })
}
async function load() {
  try {
    quizzes = await api('/instructor/api/quizzes')
    document.querySelector('#quiz-list').innerHTML = quizzes.length ? quizzes.map(q => `<div class="quiz-admin" data-id="${escapeAttr(q._id)}"><strong>${escapeHtml(q.title)}</strong><p class="muted">${q.published ? 'Published: students can take it.' : 'Draft: students cannot see it.'}</p><button class="secondary" data-act="edit">Edit</button><button class="secondary" data-act="publish">${q.published ? 'Unpublish' : 'Publish'}</button>${q.answered ? '' : '<button class="secondary" data-act="delete">Delete</button>'}<a href="/instructor/results/${encodeURIComponent(q._id)}">Results</a></div>`).join('') : '<p class="muted">No quizzes yet.</p>'
    const acts = { edit: openInForm, publish: setPublished, delete: deleteQuiz }
    document.querySelectorAll('[data-act]').forEach(button => button.addEventListener('click', () =>
      acts[button.dataset.act](quizzes.find(q => q._id === button.closest('.quiz-admin').dataset.id))))
  } catch (error) { tell(error.message, error.signIn) }
}
function openInForm(quiz) {
  if (unsaved && !confirm('What you have written in the form is not saved. Leave it?')) return
  clearNotice()
  editQuiz(quiz)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
async function setPublished(quiz) {
  if (unsaved && document.querySelector('#quiz-id').value === quiz._id)
    return tell('This quiz has changes in the form that are not saved. Save them there first.')
  try {
    const { published } = await api(`/instructor/api/quizzes/${encodeURIComponent(quiz._id)}/published`, { method: 'PUT', body: JSON.stringify({ published: !quiz.published }) })
    tell(published ? `“${quiz.title}” is published. Students can take it now.` : `“${quiz.title}” is a draft again. Students cannot see it.`)
    await load()
  } catch (error) { tell(error.message, error.signIn) }
}
function editQuiz(quiz) {
  document.querySelector('#form-heading').textContent = 'Edit quiz'
  document.querySelector('#quiz-id').value = quiz._id
  document.querySelector('#title').value = quiz.title
  document.querySelector('#week').value = quiz.week || ''
  document.querySelector('#description').value = quiz.description || ''
  questionList.innerHTML = ''
  quiz.questions.forEach(question => addQuestion(question))
  document.querySelector('#cancel-edit').classList.remove('hidden')
  unsaved = false
}
function resetForm() {
  document.querySelector('#quiz-form').reset()
  document.querySelector('#quiz-id').value = ''
  document.querySelector('#form-heading').textContent = 'Write a quiz'
  document.querySelector('#cancel-edit').classList.add('hidden')
  questionList.innerHTML = ''
  addQuestion()
  unsaved = false
}
async function deleteQuiz(quiz) {
  if (!confirm(`Delete “${quiz.title}”? It cannot be brought back.`)) return
  try {
    await api(`/instructor/api/quizzes/${encodeURIComponent(quiz._id)}`, { method: 'DELETE' })
    if (document.querySelector('#quiz-id').value === quiz._id) resetForm()
    tell(`“${quiz.title}” is deleted.`)
  } catch (error) { tell(error.message, error.signIn) }
  await load()
}
document.querySelector('#add-question').addEventListener('click', () => { addQuestion(); unsaved = true })
document.querySelector('#cancel-edit').addEventListener('click', () => {
  if (unsaved && !confirm('What you have written in the form is not saved. Leave it?')) return
  clearNotice()
  resetForm()
})
document.querySelector('#quiz-form').addEventListener('input', () => { unsaved = true })
document.querySelector('#quiz-form').addEventListener('submit', async event => {
  event.preventDefault()
  clearNotice()
  const id = document.querySelector('#quiz-id').value
  const published = event.submitter?.value === 'publish'
  const payload = { title: document.querySelector('#title').value, week: document.querySelector('#week').value,
    description: document.querySelector('#description').value, questions: readQuestions(), published }
  // One press saves one quiz, however often the button is pressed.
  const buttons = document.querySelectorAll('#quiz-form button[type=submit]')
  buttons.forEach(button => { button.disabled = true })
  try {
    const saved = await api(id ? `/instructor/api/quizzes/${encodeURIComponent(id)}` : '/instructor/api/quizzes', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) })
    // A draft stays in the form, to go on with; a published quiz is finished.
    if (published) resetForm(); else editQuiz(saved)
    if (published) window.scrollTo({ top: 0 })
    tell(published ? `“${saved.title}” is published. Students can take it now.` : `“${saved.title}” is saved as a draft. Students cannot see it yet. You can go on with it here.`)
    await load()
  } catch (error) { tell(error.message, error.signIn) }
  buttons.forEach(button => { button.disabled = false })
})
addQuestion()
load()
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) }
function escapeAttr(value) { return escapeHtml(value) }
