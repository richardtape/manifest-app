import { execFile } from 'node:child_process'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { promisify } from 'node:util'
import { dockerPlace, type Place } from './place.js'

/**
 * WHAT THE TESTS WITH REAL DOCKER SHARE (`pnpm --filter @manifest-app/server test:docker`). Each file has one
 * agent at a time, and two files run at once: as many as the product has.
 */

const run = promisify(execFile)
/** One command of docker's, whole; what it said when it failed is thrown. */
export const docker = async (...args: string[]) =>
  (await run('docker', args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim()

export const KEY = ['sk', 'made-up-for-docker-tests'].join('-')
/** These tests' own server: its containers are nobody else's, and nobody else's are its. */
export const OWNER = `tests-${process.pid}`
let count = 0
/** A run of our own, that no other test or session has. */
export const aRun = () => `test-${process.pid}-${(count += 1)}`

/** A gateway that is not one, on this laptop alone: it answers a whole stream, and keeps who asked. */
export async function pretendGateway(
  /** What it answers, a stream's pieces, by how many were asked before. */
  answers: (n: number) => object[] = () => [{ delta: { content: 'Hello' } }],
) {
  const asked: { key: string | undefined; url: string | undefined }[] = []
  const server = createServer((req: IncomingMessage, res) => {
    asked.push({ key: req.headers.authorization, url: req.url })
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const choice of answers(asked.length - 1))
        res.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`)
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return {
    asked,
    baseUrl: `http://127.0.0.1:${port}/v1`,
    close: () => new Promise((done) => server.close(done)),
  }
}

/** A program in the workspace to its end: its lines, and its code. */
export async function ran(place: Place, id: string, ...command: string[]) {
  const pipe = place.run(id, command)
  const lines: string[] = []
  for await (const line of pipe.lines) lines.push(line)
  return { lines, code: await pipe.closed }
}
export const sh = (place: Place, id: string, script: string) =>
  ran(place, id, 'bash', '-c', script)

/** A place whose log is kept, and which must be left with nothing of its runs. */
export function testPlace(owner = OWNER) {
  const log: string[] = []
  return { log, place: dockerPlace({ owner, log: (line) => void log.push(line) }) }
}
