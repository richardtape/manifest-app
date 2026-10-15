import { WAITS_ON_OTHERS } from '@manifest-app/server/progress'
import { describe, expect, it } from 'vitest'
import { ADMIN, MODEL_NONE, SIGN_IN_REFUSED } from './model.js'

/**
 * MINORS m190: THE REFUSALS THAT WAIT ON SOMEONE OTHER THAN THE ROUND'S PERSON. Our server's chip, band
 * and emails and this page's chip and card read the same codes; the page never imports the server's
 * source, so it keeps a copy, held equal here.
 */
describe('the waits on others', () => {
  it('are our server’s, exactly', () => {
    expect([...ADMIN].sort()).toEqual([...WAITS_ON_OTHERS.admin].sort())
    expect([SIGN_IN_REFUSED, MODEL_NONE].sort()).toEqual(
      [...WAITS_ON_OTHERS.platform].sort(),
    )
  })
})
