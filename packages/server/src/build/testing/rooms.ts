import type { PlatformRooms } from '../../platform/rooms.js'

/** The platform's rooms in memory, as recording fakes: each call with all it was given, in order. */
export function pretendRooms(
  over: (real: PlatformRooms) => Partial<PlatformRooms> = () => ({}),
) {
  const calls: unknown[][] = []
  /** Every room there is, by its work. */
  const kept = new Map<string, { id: string; runs: boolean }>()
  let made = 0
  const byId = (id: string) => [...kept.values()].find((room) => room.id === id)
  const real: PlatformRooms = {
    async open(_token, _projectId, { work }) {
      const there = kept.get(work)
      const room = there ?? { id: `room-${++made}`, runs: true }
      room.runs = true
      kept.set(work, room)
      return { state: there === undefined ? 'new' : 'as-it-was', roomId: room.id }
    },
    find: async (_token, _projectId, work) => kept.get(work)?.id ?? null,
    runs: async (_token, id) => byId(id)?.runs ?? false,
    set: async () => undefined,
    put: async () => undefined,
    run: () => ({
      write: () => undefined,
      lines: (async function* () {})(),
      closed: Promise.resolve(0),
      end: () => undefined,
    }),
    door: () => () => undefined,
    async rest(_token, id) {
      const room = byId(id)
      if (room !== undefined) room.runs = false
    },
    async remove(_token, id) {
      for (const [work, room] of kept) if (room.id === id) kept.delete(work)
    },
  }
  const does = { ...real, ...over(real) }
  const rooms = Object.fromEntries(
    Object.entries(does).map(([name, call]) => [
      name,
      (...given: unknown[]) => {
        calls.push([name, ...given])
        return (call as (...given: unknown[]) => unknown)(...given)
      },
    ]),
  ) as unknown as PlatformRooms
  return { rooms, calls, kept, did: () => calls.map(([name]) => name) }
}
