const show = (selector, html) => { document.querySelector(selector).innerHTML = html }
const times = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

async function load() {
  // The page's own address, /instructor/results/<quiz>, with what is asked for after it.
  const response = await fetch(`${location.pathname}/data`)
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}))
    throw new Error(error || 'We could not load these results. Please try again.')
  }
  const { title, questions, attempts } = await response.json()
  document.querySelector('#title').textContent = title
  document.querySelector('#download').href = `${location.pathname}/download`
  document.querySelector('#download').classList.remove('hidden')

  const most = Math.max(0, ...questions.map(q => q.missed))
  const missedMost = questions.filter(q => q.missed === most).map(q => `“${q.question}”`).join(' and ')
  document.querySelector('#summary').textContent = !attempts.length ? 'No student has taken this quiz yet.'
    : `${times(attempts.length, 'attempt')} so far. ${most ? `Missed most: ${missedMost}, answered wrong ${times(most, 'time')}.` : 'No question was answered wrong.'}`
  show('#questions', `<table><thead><tr><th>Question</th><th>Times answered wrong</th><th>Times answered</th></tr></thead><tbody>${questions.map((q, i) => `<tr><td>${i + 1}. ${escapeHtml(q.question)}</td><td>${q.missed}</td><td>${q.answered}</td></tr>`).join('')}</tbody></table>`)
  show('#attempts', attempts.length ? attempts.map(a => `<div class="response-card"><strong>${escapeHtml(a.studentMail || a.studentPuid)} · ${a.score}/${a.total}</strong><span>${new Date(a.submittedAt).toLocaleString()}</span><details><summary>Review answers</summary>${a.answers.map((item, i) => `<p>${i + 1}. ${escapeHtml(item.question)} ${item.correct ? 'Right' : 'Wrong'}: chose “${escapeHtml(item.chosen)}”.</p>`).join('')}</details></div>`).join('') : '<p class="muted">Students’ attempts will appear here.</p>')
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) }

load().catch(error => {
  document.querySelector('#notice').textContent = error.message
  document.querySelector('#notice').classList.add('show')
})
