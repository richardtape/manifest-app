import type { Rooms } from '../rooms.js'
import { inFolders, type Files } from './goes-to.js'
import type { Room } from './kit/room.env.mjs'
import { JOB, PI, ROOM, WORKSPACE } from './paths.js'

/**
 * WHERE THINGS ARE IN A ROOM OF THE PLATFORM'S: its door, by one port for pi's model, one for the app's and one for
 * npm's mirror, and its database. `models` null: the app asks for those its manifest.yaml names, and the door refuses
 * what its data level may not have.
 */
export const ROOM_HERE: Room = {
  agentModels: 'http://door:4100/v1',
  appModels: 'http://door:4101/v1',
  mirror: 'http://door:4102/',
  database: 'mongodb://mongo:27017',
  models: null,
}
/** The same, as the kit reads it (kit/room.env.mjs). */
export const SAYS_WHERE: Files = [
  { path: ROOM, bytes: Buffer.from(JSON.stringify(ROOM_HERE)) },
]

type Where = Parameters<Rooms['put']>[0]
/** The platform's names for the folders, and how a path in each begins: its `home` is all of pi's home. */
const AS: Record<string, { where: Where; before: string }> = {
  [JOB]: { where: 'job', before: '' },
  [WORKSPACE]: { where: 'workspace', before: '' },
  [PI]: { where: 'home', before: '.pi/agent/' },
}

/** The files of `Place.put`, as `Rooms.put` takes them: one call for each folder that has any. */
export const forRoom = (files: Files): { where: Where; files: Files }[] =>
  inFolders(files).map(({ folder, files: its }) => {
    const { where, before } = AS[folder]!
    return {
      where,
      files: its.map(({ path, bytes }) => ({
        path: before + path.slice(folder.length + 1),
        bytes,
      })),
    }
  })
