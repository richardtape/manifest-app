import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'
import {
  LIVE,
  STAGING,
  fixing,
  fixingLive,
  DRY_RUN,
  fixingDryRun,
  OUTAGE,
  fixingOutage,
  LOAD,
  fixingLoad,
  started,
  firstPrompt,
} from '../testing/changes.js'
import { PROJECT, type H, viewOf } from '../testing/harness.js'

describe('the lead on an app that exists (F4 Task 8)', () => {
  it("a fix's round starts at the pages, no plan agreed, with staging's incident in its view", async () => {
    const { h, id } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) =>
          environment === 'staging' && incidentId === STAGING.id ? STAGING : undefined,
      },
      fixing,
    )
    const prompt = await firstPrompt(h)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.did).toContain(`listIncidents staging ${STAGING.id}`)
    for (const said of [
      STAGING.exitReason,
      STAGING.failedCheck,
      STAGING.logTail,
      STAGING.prompt,
      STAGING.diffSinceHealthy,
    ])
      expect(prompt).toContain(said)
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("a staging incident refused to our token (a high or very-high app's): only that it did not start, and why we cannot read it; nothing shown as a problem", async () => {
    const { h, id } = started({ script: { lead: [] }, incident: () => 'high' }, fixing)
    const prompt = await firstPrompt(h)
    expect(prompt).toMatch(/did not start on the trying-out address/)
    expect(prompt).toMatch(/cannot read why/i)
    expect(prompt).not.toContain(STAGING.logTail)
    expect(viewOf(h, id)).toMatchObject({
      status: 'working',
      needs: null,
      reference: null,
    })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([])
  })

  it("a fix of a start on the live address reads production's incident, and its view says the live address (F5 Decision 13)", async () => {
    const { h, id } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) =>
          environment === 'production' && incidentId === LIVE.id ? LIVE : undefined,
      },
      fixingLive,
    )
    const prompt = await firstPrompt(h)
    expect(h.did).toContain(`listIncidents production ${LIVE.id}`)
    expect(h.did).not.toContain(`listIncidents staging ${LIVE.id}`)
    expect(prompt).toMatch(/did not start on the live address/)
    expect(prompt).not.toMatch(/trying-out address/)
    for (const said of [LIVE.exitReason, LIVE.logTail, LIVE.prompt])
      expect(prompt).toContain(said)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
  })

  it("a high or very-high app's live incident refused to our token: only that it did not start there, and why we cannot read it", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => 'high' },
      fixingLive,
    )
    const prompt = await firstPrompt(h)
    expect(h.did).toContain(`listIncidents production ${LIVE.id}`)
    expect(prompt).toMatch(/did not start on the live address/)
    expect(prompt).toMatch(/cannot read why/i)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)).toMatchObject({
      status: 'working',
      needs: null,
      reference: null,
    })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([])
  })

  it("a dry run's fix reads no incident: its view says the dry run signed nobody in, what the sign-in answered, and which details it asked for and never got (F5 Decision 8)", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => LIVE },
      fixingDryRun,
    )
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/dry run on the live setup did not sign anyone in/)
    expect(prompt).toMatch(/no sign-in was completed/i)
    expect(prompt).toContain('The details its registration asks for: ubcEduCwlPuid, mail')
    expect(prompt).toContain('The details the sign-in carried: mail')
    expect(prompt).toContain('Asked for and never carried: ubcEduCwlPuid')
    expect(prompt).not.toMatch(/did not start/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("m280: a load rehearsal's fix reads no incident: its view says the test with everyone at once didn't keep up on the trying-out address, with the platform's reason", async () => {
    const { h, id } = started({ script: { lead: [] }, incident: () => LIVE }, fixingLoad)
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/test with everyone at once did not keep up/)
    expect(prompt).toContain(`What Manifest measured, in its words: ${LOAD.reason}`)
    expect(prompt).not.toMatch(/did not start|dry run/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(prompt).not.toContain(LOAD.loadRehearsalId)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("an outage's fix reads no incident: its view says when the live address stopped answering, that nothing records why, and nothing it wrote can be read (F6 Decision 9)", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => LIVE },
      fixingOutage,
    )
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/stopped answering on its live address/)
    expect(prompt).toContain(`between ${OUTAGE.from} and ${OUTAGE.to}`)
    expect(prompt).toMatch(/no record of why/)
    expect(prompt).toMatch(/nothing it wrote while it ran can be read/)
    expect(prompt).not.toMatch(/did not start/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it('m198: an outage whose live member was heard stopping in its window: its fix reads that exit’s Incident, and its lead is told what Manifest recorded', async () => {
    const heardStopping = (h: H) => {
      const fix = fixingOutage(h)
      const production = (more: Record<string, unknown>) => ({
        instanceId: 'i-9',
        releaseId: 'r-1',
        environment: 'production',
        ...more,
      })
      // An unhealthy exit is said about a minute in: before the outage's first miss.
      h.store.addHistory({
        id: 'e-incident',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:10.000Z',
        type: 'incident.opened',
        detail: production({ incidentId: 'incident-live' }),
      })
      h.store.addHistory({
        id: 'e-exited',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:11.000Z',
        type: 'instance.exited',
        detail: production({ reason: 'unhealthy', replacement: 'scheduled' }),
      })
      return fix
    }
    const read: string[] = []
    const { h } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) => {
          read.push(`${environment} ${incidentId}`)
          return LIVE
        },
      },
      heardStopping,
    )
    const prompt = await firstPrompt(h)
    expect(read).toEqual(['production incident-live'])
    expect(prompt).toMatch(/stopped answering on its live address/)
    expect(prompt).toMatch(/Manifest saw it stop, and recorded this:/)
    expect(prompt).toContain(LIVE.logTail)
    expect(prompt).not.toMatch(/no record of why/)

    const high = started({ script: { lead: [] }, incident: () => 'high' }, heardStopping)
    const unread = await firstPrompt(high.h)
    expect(unread).toMatch(/Manifest saw it stop, but we cannot read its record/)
    expect(unread).not.toContain(LIVE.logTail)
  })

  it('m198 (the review’s Minor 9): that Incident’s read refused: the fix goes on with no record, as before', async () => {
    const heardStopping = (h: H) => {
      const fix = fixingOutage(h)
      h.store.addHistory({
        id: 'e-incident-2',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:10.000Z',
        type: 'incident.opened',
        detail: {
          instanceId: 'i-9',
          environment: 'production',
          incidentId: 'incident-live',
        },
      })
      h.store.addHistory({
        id: 'e-exited-2',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:11.000Z',
        type: 'instance.exited',
        detail: {
          instanceId: 'i-9',
          environment: 'production',
          replacement: 'scheduled',
        },
      })
      return fix
    }
    const { h } = started(
      {
        script: { lead: [] },
        incident: () => {
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        },
      },
      heardStopping,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toMatch(/no record of why/)
  })

  it("a dry run's fix whose sign-in answered says what the app answered at its sign-in address", async () => {
    const answered = (h: H) => {
      const fix = fixingDryRun(h)
      h.store.addMessage(fix.id, 'we', {
        kind: 'asked',
        change: 2,
        words: "The dry run didn't sign anyone in",
        fix: {
          dryRun: {
            ...DRY_RUN,
            signInStatus: 500,
            attributesReleased: ['ubcEduCwlPuid', 'mail'],
          },
        },
      })
      return fix
    }
    const { h } = started({ script: { lead: [] } }, answered)
    const prompt = await firstPrompt(h)
    expect(prompt).toContain('What the app answered at its sign-in address: 500')
    expect(prompt).not.toMatch(/Asked for and never carried/)
  })
})
