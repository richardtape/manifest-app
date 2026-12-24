import { expect, it } from 'vitest'
import {
  commit,
  done,
  PAGE,
  read,
  startedRound,
  untilStatus,
  write,
} from '../testing/harness.js'

it('a manifest.yaml with a wrapped description, a model and a level is committed at the first try, by our own builder', async () => {
  const manifest = [
    'name: reading-responses',
    'description: "A page where students answer',
    '  the reading of the week"',
    'ai:',
    '  models: [ubc-luna]',
    'data:',
    '  classification: high',
    '',
  ].join('\n')
  const { h, id } = await startedRound({
    autoBuild: true,
    script: {
      lead: [
        read('manifest.yaml'),
        commit([write('manifest.yaml', manifest), write('public/weeks.html', PAGE)]),
        done(),
      ],
    },
  })
  await untilStatus(h, id, 'done')
  expect(h.model.calls).toHaveLength(3)
  expect(h.attempts).toHaveLength(1)
  expect(h.commits).toHaveLength(1)
})
