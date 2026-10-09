/**
 * MANIFEST-MOCK ON 7102, FROM SOURCE (F1 sitting 1, M5; FE-26). The mock's own `dev`
 * script runs `tsc` and writes `packages/mock/dist` inside manifest, which we never do.
 * So `createMockServer()` is imported through our `link:` and run by tsx. The mock imports
 * only types from the contract, so nothing of manifest's is built to run it.
 *
 * It reads its own switches: `MANIFEST_MOCK_ROLE=admin`, `MANIFEST_MOCK_FAIL=1`.
 *
 * And one of ours: `MANIFEST_APP_MOCK_REQUESTS=<file>` (F5b Task 8, `check-clocks.sh`) appends a
 * line of JSON for every request the mock is asked: when, the method, the path without its query,
 * and who asked by what they carried, `token` (a delegated token: our server) or `session` (the
 * person's cookie: the page, through our proxy). Never the credential itself. The mock keeps
 * nothing (FE-27), so this is how an acceptance reads what our server SENT.
 */
import { createMockServer } from '@manifest/mock'
import { appendFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'

const PORT = 7102
const REQUESTS = process.env['MANIFEST_APP_MOCK_REQUESTS']

const byOf = (request: IncomingMessage) =>
  /^Bearer /i.test(request.headers.authorization ?? '')
    ? 'token'
    : /(^|;\s*)(__Host-)?manifest_session=/.test(request.headers.cookie ?? '')
      ? 'session'
      : 'none'

const server = createMockServer()
if (REQUESTS)
  server.prependListener('request', (request: IncomingMessage) => {
    const line = {
      at: new Date().toISOString(),
      method: request.method,
      path: (request.url ?? '').split('?')[0],
      by: byOf(request),
    }
    appendFileSync(REQUESTS, `${JSON.stringify(line)}\n`)
  })

server
  .on('error', (error) => {
    console.error(`manifest-mock could not listen on ${PORT}: ${error.message}`)
    process.exit(1)
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(
      `manifest-mock on http://127.0.0.1:${PORT} (from source)${REQUESTS ? `, its requests to ${REQUESTS}` : ''}`,
    )
  })
