/**
 * WHERE THINGS ARE, SEEN FROM pi: the model, npm's mirror and the database. One image works beside our own proxy and
 * database (builders/pi/place.ts) and in one of the platform's closed rooms, where each is at another address: so our
 * server writes them in /job, which pi can read and not change, and everything of the kit asks here.
 *
 *   room.env.mjs mirror    prints that one, for a program that is no JavaScript (in-room)
 */
import { readFileSync, writeSync } from 'node:fs'

const ROOM = '/job/room.json'

/**
 * `agentModels` and `appModels`: where pi asks its model, and the app under trial its own, `/v1` included. `mirror`:
 * where npm installs from, with its last `/`. `models`: those the app is answered by, in the place of the ones its
 * manifest.yaml names; null for those it names. The app is given the first chat model of them and the first embedding
 * model (app.mjs), even when the manifest's own is further down: so they are in the order they are wanted.
 *
 * @typedef {{ agentModels: string, appModels: string, mirror: string, database: string, models: string[] | null }} Room
 */

/**
 * As it is beside our own proxy and database, and the only place where the kit has these addresses.
 *
 * @type {Readonly<Room>}
 */
export const TODAY = {
  agentModels: 'http://127.0.0.1:4100/v1',
  appModels: 'http://127.0.0.1:4101/v1',
  mirror: 'http://host.docker.internal:7108/',
  database: 'mongodb://127.0.0.1:27017',
  models: null,
}

const like = (shape) => (its) => typeof its === 'string' && shape.test(its)
const IS = {
  agentModels: like(/^https?:\/\/\S+$/),
  appModels: like(/^https?:\/\/\S+$/),
  mirror: like(/^https?:\/\/\S+\/$/),
  database: like(/^mongodb(\+srv)?:\/\/\S+$/),
  models: (its) =>
    its === null ||
    (Array.isArray(its) && its.every((one) => typeof one === 'string' && one !== '')),
}

/**
 * Today's when there is no file, as before our server has written it. One that is there and is not right is thrown, and
 * never passed over: pi would ask at an address where nobody is, and nothing would say why.
 *
 * @returns {Room}
 */
export function roomHere(path = ROOM) {
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { ...TODAY }
    throw new Error(`${path} cannot be read: ${error.message}`)
  }
  let said
  try {
    said = JSON.parse(text)
  } catch {
    throw new Error(`${path} is no JSON`)
  }
  const names = Object.keys(IS)
  const wrong = names.filter((name) => !IS[name](said?.[name]))
  if (wrong.length > 0) throw new Error(`${path} is not right about ${wrong.join(', ')}`)
  return Object.fromEntries(names.map((name) => [name, said[name]]))
}

if (import.meta.main) {
  const name = process.argv[2]
  if (!Object.hasOwn(TODAY, name)) process.exit(2)
  writeSync(1, `${roomHere()[name]}\n`)
}
