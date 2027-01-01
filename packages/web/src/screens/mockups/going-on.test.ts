import { BEFORE_THE_BUILD as OURS } from '@manifest-app/server/progress'
import { expect, it } from 'vitest'
import { BEFORE_THE_BUILD } from './going-on.js'

it('where a drawing may go on is as our server has it, exactly', () => {
  expect(BEFORE_THE_BUILD).toEqual(OURS)
})
