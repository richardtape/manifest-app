const root = document.querySelector('#reflections')
const notice = document.querySelector('#notice')

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

async function load() {
  try {
    const response = await fetch('/instructor/api/reflections')
    if (!response.ok) {
      if (response.status === 401) throw new Error('Please sign in to view instructor reflections.')
      if (response.status === 403) throw new Error('This page is for the instructor.')
      throw new Error('We could not load reflections. Please try again.')
    }
    const { reflections } = await response.json()
    const byWeek = new Map()
    for (const reflection of reflections) {
      if (!byWeek.has(reflection.week)) byWeek.set(reflection.week, [])
      byWeek.get(reflection.week).push(reflection)
    }
    if (!reflections.length) {
      root.append(el('section', 'panel', 'No reflections have been submitted yet.'))
      return
    }
    for (const [week, items] of byWeek) {
      const section = el('section', 'panel week-card')
      section.append(el('p', 'eyebrow', `Week ${week}`), el('h2', '', `${items.length} ${items.length === 1 ? 'reflection' : 'reflections'}`))
      for (const item of items) {
        const article = el('article', 'reflection')
        article.append(el('strong', '', item.name || 'CWL student'))
        article.append(el('p', '', item.text))
        section.append(article)
      }
      root.append(section)
    }
  } catch (error) {
    notice.textContent = error.message
  }
}

load()
