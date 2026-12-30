/** WHERE EACH THING IS IN pi's CONTAINER, as its Dockerfile makes it (kit/Dockerfile). */

/** The app, pi's to change. */
export const WORKSPACE = '/workspace'
/** Our server's own words about the work: root's, so pi can read them and not change them. */
export const JOB = '/job'
/** Where things are from in there: the model, npm's mirror and the database (kit/room.env.mjs). */
export const ROOM = `${JOB}/room.json`
/** pi's own folder, made afresh at each `up`. */
export const PI = '/home/agent/.pi/agent'
/** Where pi keeps its conversations: out of its home, which is memory in a room of the platform's. */
export const SESSIONS = '/sessions'
/** The kit's programs. */
export const KIT = '/opt/manifest-pi'
