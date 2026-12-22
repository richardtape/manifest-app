const byId = (id) => document.getElementById(id)
const notice = byId('notice')

function showNotice(message, kind = 'info') {
  notice.textContent = message
  notice.className = `notice ${kind}`
  notice.hidden = false
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  })
  if (!response.ok) {
    if (response.status === 401) {
      byId('signed-out').hidden = false
      byId('student-view').hidden = true
      byId('instructor-view').hidden = true
      throw new Error('Please sign in with CWL to continue.')
    }
    let message = 'We could not complete that request. Please try again.'
    try { message = (await response.json()).error || message } catch {}
    throw new Error(message)
  }
  return response.status === 204 ? null : response.json()
}

function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function make(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function formatDay(value) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(value))
}

/** A card for one time: when it is, a word on how it stands, and a button if there is one. */
function slotCard(slot, status, badge, button) {
  const card = make('article', `slot-card ${slot.booking === 'mine' ? 'mine' : ''}`)
  const details = make('div', 'slot-details')
  details.append(make('strong', '', formatTime(slot.startsAt)))
  details.append(make('span', 'muted', `Until ${formatTime(slot.endsAt)}`))
  const actions = make('div', 'slot-actions')
  actions.append(make('span', `status-badge ${badge}`, status))
  if (button) actions.append(button)
  card.append(details, actions)
  return card
}

/** A button that says which time it is for, does `act`, and shows `done` or what went wrong. */
function slotButton(className, label, slot, act, done) {
  const button = make('button', className, label)
  button.type = 'button'
  button.setAttribute('aria-label', `${label}: ${formatTime(slot.startsAt)}`)
  button.addEventListener('click', async () => {
    button.disabled = true
    try {
      await act()
      showNotice(done, 'success')
    } catch (error) {
      showNotice(error.message, 'error')
    }
    // Drawn again either way: what went wrong is often that the times have changed.
    await refresh().catch((error) => showNotice(error.message, 'error'))
    button.disabled = false
  })
  return button
}

async function loadStudentSlots() {
  const slots = await api('/api/slots')
  const list = byId('slots')
  list.replaceChildren()
  const mine = slots.find((slot) => slot.booking === 'mine')
  byId('holding').textContent = mine
    ? `You have booked ${formatTime(mine.startsAt)}. To choose another time, cancel it first.`
    : 'You have no booking.'
  if (!slots.length) {
    list.append(make('div', 'empty panel', 'There are no open times right now. Please check again later.'))
    return
  }
  for (const slot of slots) {
    const when = formatTime(slot.startsAt)
    if (slot.booking === 'mine') {
      const cancel = slotButton('button button-secondary', 'Cancel my booking', slot,
        () => api(`/api/bookings/${encodeURIComponent(slot.id)}`, { method: 'DELETE' }),
        `Your booking for ${when} is cancelled. You can book another time.`)
      list.append(slotCard(slot, 'Your booking', 'booked', cancel))
    } else if (slot.booking === 'taken') {
      list.append(slotCard(slot, 'Taken', 'quiet'))
    } else if (mine) {
      list.append(slotCard(slot, 'Open', 'quiet'))
    } else {
      const book = slotButton('button', 'Book this time', slot,
        () => api('/api/bookings', { method: 'POST', body: JSON.stringify({ slotId: slot.id }) }),
        `You have booked ${when}. You can cancel it below.`)
      list.append(slotCard(slot, 'Open', 'quiet', book))
    }
  }
}

async function loadInstructor() {
  const data = await api('/api/instructor/data')
  // Today and later: what is over is kept, and not listed.
  const today = new Date().setHours(0, 0, 0, 0)
  const fromToday = (one) => new Date(one.startsAt) >= today
  const times = data.slots.filter(fromToday)
  const booked = data.bookings.filter(fromToday)

  const slots = byId('instructor-slots')
  slots.replaceChildren()
  if (!times.length) slots.append(make('p', 'muted', 'No times are posted from today on.'))
  for (const slot of times) {
    const when = formatTime(slot.startsAt)
    const change = (closed) => () =>
      api(`/api/instructor/slots/${encodeURIComponent(slot.id)}`, { method: 'PUT', body: JSON.stringify({ closed }) })
    const button = slot.closed
      ? slotButton('button button-secondary', 'Open again', slot, change(false), `${when} is open again.`)
      : slotButton('button button-secondary', 'Close this time', slot, change(true),
        slot.booked ? `${when} is closed. The student who booked it still has it.` : `${when} is closed. Students can no longer book it.`)
    const status = [slot.closed && 'Closed', slot.booked && 'Booked'].filter(Boolean).join(', ') || 'Open'
    slots.append(slotCard(slot, status, slot.booked ? 'booked' : 'quiet', button))
  }

  const bookings = byId('bookings')
  bookings.replaceChildren()
  if (!booked.length) bookings.append(make('p', 'muted', 'No one has booked a time from today on.'))
  let day = ''
  for (const booking of booked) {
    if (formatDay(booking.startsAt) !== day) {
      day = formatDay(booking.startsAt)
      bookings.append(make('h4', 'day', day))
    }
    const row = make('div', 'booking-row')
    row.append(make('strong', '', `${formatTime(booking.startsAt)}: ${booking.name}`))
    row.append(make('span', '', booking.email))
    bookings.append(row)
  }
}

async function refresh() {
  if (byId('instructor-view').hidden) await loadStudentSlots()
  else await loadInstructor()
}

async function start() {
  try {
    const me = await api('/api/me')
    byId('account').append(make('span', 'account-email', me.email || 'Signed in with CWL'))
    byId('account').append(Object.assign(make('a', 'signout', 'Sign out'), { href: '/auth/logout' }))
    if (me.instructor) byId('intro').textContent = 'Offer your times below, and see who has booked each one. Students never see who booked the others.'
    byId(me.instructor ? 'instructor-view' : 'student-view').hidden = false
    await refresh()
  } catch (error) {
    if (!byId('signed-out').hidden) return
    showNotice(error.message, 'error')
  }
}

byId('new-slot').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const button = form.querySelector('button')
  button.disabled = true
  try {
    const { offered } = await api('/api/instructor/slots', {
      method: 'POST',
      body: JSON.stringify({ startsAt: new Date(form.elements.startsAt.value).toISOString(), endsAt: new Date(form.elements.endsAt.value).toISOString() }),
    })
    form.reset()
    showNotice(offered === 1 ? 'One 15-minute slot is offered.' : `${offered} slots of 15 minutes each are offered.`, 'success')
    await refresh()
  } catch (error) { showNotice(error.message, 'error') }
  finally { button.disabled = false }
})

start().catch((error) => showNotice(error.message, 'error'))
