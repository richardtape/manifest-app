import type { FastifyInstance } from 'fastify'
import type { Config } from '../config.js'
import { theirWorkOf } from '../keeping/their-work.js'
import type { Store } from '../store/db.js'
import { guard } from './guard.js'
import { oursOn } from './minted.js'
import type { TheirAgent } from './progress.js'

/**
 * F7 TASK 1 (design §7): THEIR AGENTS' WORK, our server's one new read, from our own `history`
 * (`theirWorkOf`): no platform call, nothing stored. Every kept member reads it (F6b D3's *see
 * all*); anyone our kept members do not name, or an app with none kept, is `404` (Review Focus 3).
 */
export function registerTheirAgents(
  app: FastifyInstance,
  { config, store }: { config: Config; store: Store },
): void {
  const check = guard(config)
  app.get<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/their-agents',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!store.members(projectId).some((member) => member.userId === who.person.id))
        return reply.code(404).send({ error: { code: 'NOT_FOUND' } })
      const answer: TheirAgent[] = theirWorkOf(
        store.historyOf(projectId),
        oursOn(store, projectId),
        new Date(),
      )
      return answer
    },
  )
}
