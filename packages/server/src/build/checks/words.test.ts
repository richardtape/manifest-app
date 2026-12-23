import { describe, expect, it } from 'vitest'
import { questionRefused, wordsRefused } from './words.js'

describe('question: never one we know the answer to', () => {
  const REASON = 'we already know that, or it is ours to decide: go on without asking'

  it('whose CWL, or the address, is sent back', () => {
    for (const ask of [
      'Which CWL account should have the instructor view?',
      "What is this project's exact slug?",
    ])
      expect(questionRefused(ask, null)).toBe(REASON)
  })

  it('a good question is not, nor one for a value only they hold', () => {
    expect(questionRefused('Who is your TA, and how do they log in?', null)).toBeNull()
    expect(questionRefused('Is a late post still a post?', null)).toBeNull()
    expect(
      questionRefused('What is the key for the CWL directory?', 'DIRECTORY_KEY'),
    ).toBeNull()
  })
})

describe('words: what the person reads is plain (C3), and never "it works"', () => {
  it('passes a line about what people see', () => {
    expect(wordsRefused('Writing the page students post on.')).toBeNull()
    expect(wordsRefused('Two pages, and the rule about who sees what')).toBeNull()
  })

  it.each([
    'Deploying the container',
    'Running npm ci',
    'It works',
    'it works!',
    'Updating server.js',
    'Editing routes/posts.js',
    'Adding the passport middleware',
    'Committing the changes',
    'The sandbox environment is healthy',
    // m57: the ordinary phrases pass, never the machinery beside them.
    'Restarting an instance, for instance',
    'Committed to the repository',
    // The review's I2: a person's "committed to" is to someone or something, never to main.
    'Changes committed to main',
    'Committed to the branch',
    'Editing routes/posts and/or its tests',
    'Updating src/app',
  ])('refuses "%s"', (text) => {
    expect(wordsRefused(text)).not.toBeNull()
  })

  it.each([
    'Students can post a reflection, for instance about a reading.',
    'Each student is committed to one group.',
    'Instructors and/or TAs see every post.',
    'Either/or: a student picks one topic.',
    'For instance, a TA sees every group.',
  ])('m57: passes ordinary English, "%s"', (text) => {
    expect(wordsRefused(text)).toBeNull()
  })
})
