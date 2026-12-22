const weeksRoot = document.querySelector('#weeks')
const notice = document.querySelector('#notice')
const signedOut = document.querySelector('#signed-out')
const instructorLink = document.querySelector('#instructor-link')

function say(text, good = false) {
  notice.className = good ? 'notice good' : 'notice'
  notice.textContent = text
}

async function request(url, options) {
  const response = await fetch(url, options)
  if (!response.ok) {
    if (response.status === 401) return { signedOut: true }
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || 'We could not load this page. Please try again.')
  }
  return response.json()
}

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function renderClassmates(reflections) {
  const section = element('section', 'classmates')
  section.append(element('h3', '', 'Classmates’ reflections'))
  if (!reflections.length) {
    section.append(element('p', 'muted', 'No classmates have posted yet.'))
    return section
  }
  for (const reflection of reflections) {
    const article = element('article', 'reflection')
    article.append(element('strong', '', reflection.name || 'CWL student'))
    article.append(element('p', '', reflection.text))
    section.append(article)
  }
  return section
}

function renderWeek(reading) {
  const card = element('article', 'panel week-card')
  const heading = element('div', 'week-heading')
  const headingText = element('div')
  headingText.append(element('p', 'eyebrow', `Week ${reading.week}`))
  headingText.append(element('h2', '', reading.title))
  heading.append(headingText)
  heading.append(element('span', reading.ownReflection ? 'badge complete' : 'badge', reading.ownReflection ? 'Posted' : 'Not posted'))
  card.append(heading)

  const form = document.createElement('form')
  form.className = 'reflection-form'
  const label = element('label', '', 'Your reflection')
  const textarea = document.createElement('textarea')
  textarea.name = 'text'
  textarea.maxLength = 2000
  textarea.rows = 4
  textarea.required = true
  textarea.placeholder = 'What stood out to you in the reading? What question would you bring to seminar?'
  textarea.value = reading.ownReflection?.text || ''
  label.append(textarea)
  form.append(label)
  const controls = element('div', 'form-controls')
  const count = element('span', 'muted', `${textarea.value.length}/2,000`)
  textarea.addEventListener('input', () => { count.textContent = `${textarea.value.length}/2,000` })
  const button = element('button', 'button', reading.ownReflection ? 'Update reflection' : 'Post reflection')
  button.type = 'submit'
  controls.append(count, button)
  form.append(controls)
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    button.disabled = true
    say('')
    try {
      const saved = await request('/api/reflections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ week: reading.week, text: textarea.value }),
      })
      if (saved.signedOut) {
        say('You are signed out, so this was not posted. Copy your text, sign in again, then post it.')
        return
      }
      // Only this week is drawn again: what is half-written for another week stays.
      const data = await request('/api/weeks')
      if (!data.signedOut) card.replaceWith(renderWeek(data.weeks.find(({ week }) => week === reading.week)))
      say(
        reading.ownReflection
          ? `Your Week ${reading.week} reflection is updated.`
          : `Your Week ${reading.week} reflection is posted. You can now read your classmates’ reflections for Week ${reading.week}, under your own.`,
        true,
      )
    } catch (error) {
      say(error.message)
    } finally {
      button.disabled = false
    }
  })
  card.append(form)
  card.append(
    reading.ownReflection
      ? renderClassmates(reading.classmates)
      : element('p', 'muted', `Post your reflection to read your classmates’ for Week ${reading.week}.`),
  )
  return card
}

async function loadWeeks() {
  try {
    const data = await request('/api/weeks')
    if (data.signedOut) {
      signedOut.hidden = false
      weeksRoot.replaceChildren()
      return
    }
    signedOut.hidden = true
    weeksRoot.replaceChildren(...data.weeks.map(renderWeek))
  } catch (error) {
    say(error.message)
  }
}

async function start() {
  try {
    const me = await request('/api/me')
    if (me.signedOut) {
      signedOut.hidden = false
      weeksRoot.replaceChildren()
      return
    }
    signedOut.hidden = true
    // The server decides who is staff: this only spares students a link that would refuse them.
    instructorLink.hidden = !(await fetch('/instructor/api/me')).ok
    await loadWeeks()
  } catch (error) {
    say(error.message)
  }
}

start()
