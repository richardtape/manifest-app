const $ = (selector) => document.querySelector(selector)
const message = $('#message')
function notice(text, bad = false) {
  message.textContent = text
  message.className = `message${bad ? ' error' : ''}`
  message.hidden = false
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'We could not complete that request.')
  return data
}
function renderComments(comments) {
  const container = $('#comments')
  container.replaceChildren()
  comments.forEach((comment, index) => {
    const article = document.createElement('article')
    article.className = 'card review'
    const title = document.createElement('h3')
    title.textContent = `Comment ${index + 1}`
    const text = document.createElement('p')
    text.className = 'draft-text'
    text.textContent = comment.text
    article.append(title, text)
    container.append(article)
  })
}
function renderReviews(drafts) {
  const container = $('#reviews')
  container.replaceChildren()
  drafts.forEach((draft, index) => {
    const article = document.createElement('article')
    article.className = 'card review'
    const title = document.createElement('h3')
    title.textContent = `Classmate’s draft ${index + 1} of ${drafts.length}`
    const text = document.createElement('p')
    text.className = 'draft-text'
    text.textContent = draft.text
    const label = document.createElement('label')
    label.htmlFor = `comment-${index + 1}`
    label.textContent = `Your anonymous comment on draft ${index + 1}`
    const textarea = document.createElement('textarea')
    textarea.id = label.htmlFor
    textarea.rows = 4
    textarea.maxLength = 3000
    textarea.value = draft.comment
    textarea.placeholder = 'Offer a specific, helpful response…'
    const status = document.createElement('p')
    status.className = 'status'
    const button = document.createElement('button')
    button.className = 'button secondary'
    const showState = () => {
      status.textContent = draft.comment ? 'You have commented on this draft. You can still change your comment.' : 'You have not commented on this draft yet.'
      button.textContent = draft.comment ? `Save changes to comment ${index + 1}` : `Send comment on draft ${index + 1}`
    }
    showState()
    // Only this draft is shown anew, so a comment half written on the other one stays.
    button.addEventListener('click', async () => {
      button.disabled = true
      try {
        await request(`/api/comments/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: JSON.stringify({ text: textarea.value }) })
        draft.comment = textarea.value
        showState()
        const left = drafts.filter((one) => !one.comment).length
        notice(`We have your comment on draft ${index + 1}. ${left ? 'You have one more draft to comment on.' : 'You have commented on both drafts.'}`)
      } catch (error) { notice(error.message, true) }
      finally { button.disabled = false }
    })
    article.append(title, text, label, textarea, status, button)
    container.append(article)
  })
}
async function loadStudent() {
  const { name, started, ownDraft, comments, assignedDrafts } = await request('/api/student')
  $('#welcome').textContent = `Welcome, ${name}.`
  $('#draft').value = ownDraft
  $('#draft-count').textContent = `${ownDraft.length} / 10,000`
  $('#save-draft').textContent = ownDraft ? 'Save changes' : 'Hand in paragraph'
  $('#draft-form').hidden = started
  $('#draft-final').hidden = !started || !ownDraft
  $('#draft-text').textContent = ownDraft
  if (!started) {
    $('#draft-status').textContent = ownDraft ? 'Your paragraph is handed in. You can change it until your instructor starts the reviewing.' : 'You have not handed in a paragraph yet.'
    $('#comments-note').textContent = 'Once the reviewing has started, two classmates comment on your draft, and you read their comments here.'
    $('#assignment-note').textContent = 'Your instructor starts the reviewing when the paragraphs are in. You then find two classmates’ drafts here.'
  } else if (!ownDraft) {
    $('#draft-status').textContent = 'The reviewing has started, and you did not hand in a paragraph in time. Please speak to your instructor.'
    $('#comments-note').textContent = 'There are no comments, as you have no draft here.'
    $('#assignment-note').textContent = 'You have no drafts to comment on, as only students who handed in take part.'
  } else {
    $('#draft-status').textContent = 'Your paragraph is handed in. The reviewing has started, so it can no longer be changed.'
    $('#comments-note').textContent = comments.length ? 'Comments are anonymous: we do not say who wrote them.' : 'Nobody has commented on your draft yet. Please come back later.'
    $('#assignment-note').textContent = 'Read each draft and send a comment on it. Classmates will not see who wrote your comment.'
  }
  renderComments(comments)
  renderReviews(assignedDrafts)
}
$('#draft').addEventListener('input', () => { $('#draft-count').textContent = `${$('#draft').value.length} / 10,000` })
$('#save-draft').addEventListener('click', async () => {
  const button = $('#save-draft')
  button.disabled = true
  try { await request('/api/submission', { method: 'PUT', body: JSON.stringify({ text: $('#draft').value }) }); notice('We have your paragraph.'); await loadStudent() }
  catch (error) { notice(error.message, true) }
  finally { button.disabled = false }
})
try {
  const me = await fetch('/api/me')
  if (me.status === 401) $('#signed-out').hidden = false
  else {
    await loadStudent()
    $('#workspace').hidden = false
    $('#signout').hidden = false
    const staff = await fetch('/instructor/api/me')
    $('#staff').hidden = !staff.ok
    $('#instructor-link').hidden = !staff.ok
  }
} catch (error) { notice(error.message, true) }
