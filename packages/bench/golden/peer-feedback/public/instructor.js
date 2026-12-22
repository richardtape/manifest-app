const $ = (selector) => document.querySelector(selector)
function notice(text, bad = false) {
  $('#message').textContent = text
  $('#message').className = `message${bad ? ' error' : ''}`
  $('#message').hidden = false
}
async function request(url, options) {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'We could not complete that request.')
  return data
}
function addCard(container, title, text, className) {
  const article = document.createElement('article')
  article.className = 'card review'
  const heading = document.createElement('h3')
  heading.textContent = title
  const body = document.createElement('p')
  body.className = className
  body.textContent = text
  article.append(heading, body)
  container.append(article)
}
function stillToDo(student, started) {
  if (!started) return 'Nothing until the reviewing starts'
  const left = student.reviews.filter((review) => review.text === null)
  return left.length ? `Comment on ${left.map((review) => `${review.of}’s draft`).join(' and ')}` : 'Finished'
}
async function load() {
  const { startedAt, fewest, students } = await request('/instructor/api/overview')
  const count = `${students.length} ${students.length === 1 ? 'student has' : 'students have'} handed in a paragraph.`
  $('#start').hidden = Boolean(startedAt)
  $('#start').disabled = students.length < fewest
  if (startedAt) {
    $('#round-status').textContent = `The reviewing started: ${new Date(startedAt).toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' })}`
    $('#round-note').textContent = 'Handing in is closed. Each student has two classmates’ drafts to comment on, and reads the comments on their own draft as soon as they are written.'
  } else {
    $('#round-status').textContent = `Students can hand in their paragraphs now. ${count}`
    $('#round-note').textContent = students.length < fewest
      ? `You can start the reviewing once at least ${fewest} students have handed in.`
      : 'When you start the reviewing, we give each student two classmates’ drafts, never their own. Paragraphs can then no longer be handed in or changed, and this cannot be undone, so start when everyone is in.'
  }

  $('#progress').replaceChildren()
  $('#comments').replaceChildren()
  $('#submissions').replaceChildren()
  for (const student of students) {
    const written = student.reviews.filter((review) => review.text !== null)
    const tr = document.createElement('tr')
    for (const value of [
      student.name,
      student.mail,
      stillToDo(student, startedAt),
      startedAt ? `${written.length} of ${student.reviews.length}` : '–',
      startedAt ? `${student.received} of 2` : '–',
    ]) {
      const td = document.createElement('td')
      td.textContent = value
      tr.append(td)
    }
    $('#progress').append(tr)
    for (const review of written)
      addCard($('#comments'), `${student.name} commented on ${review.of}’s draft`, review.text, 'draft-text')
    addCard($('#submissions'), `${student.name}’s draft`, student.draft, 'draft-text')
  }
  if (!students.length) $('#submissions').textContent = 'No paragraphs have been handed in yet.'
  if (!$('#comments').children.length) $('#comments').textContent = 'No comments have been written yet.'
}
$('#start').addEventListener('click', async () => {
  $('#start').disabled = true
  try {
    const { students } = await request('/instructor/api/start', { method: 'POST' })
    notice(`The reviewing has started. Each of the ${students} students now has two classmates’ drafts to comment on.`)
  } catch (error) {
    notice(error.message, true)
  }
  await load().catch((error) => notice(error.message, true))
})
load().catch((error) => notice(error.message, true))
