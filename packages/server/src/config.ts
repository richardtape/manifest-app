import {
  choiceFrom,
  piPlaceFrom,
  USUAL_PLACE,
  type BuilderChoice,
  type PiPlace,
} from './builders/choice.js'

/**
 * WHERE OUR SERVER RUNS AND WHO IT ASKS. Two modes, both on the laptop:
 * - `mock`: manifest-mock on 7102 is the platform, and we proxy `/v1` and `/auth` to it,
 *   because the browser reaches only us (`pnpm dev:mock`, at http://127.0.0.1:7105).
 * - `edge`: the platform's edge serves `https://app.manifest.internal`, sending `/v1` and
 *   `/auth` to the control plane and everything else to us (`pnpm dev`).
 */
export interface Config {
  mode: 'mock' | 'edge'
  port: 7105
  /**
   * Where the browser reaches us, and so the one `Origin` our API accepts a change from
   * (F2 Decision 3): 7105 itself in mock mode, the app's own origin through the edge.
   */
  origin: string
  /**
   * Where every call our server makes WITH A TOKEN goes (the conversation's, the watch's):
   * the control plane on 7100 in edge mode, the mock on 7102. Never the person's session:
   * that is `sessionOrigin`'s.
   */
  platformOrigin: string
  /**
   * WHERE `whoIs` REPLAYS THE PERSON'S SESSION to `getMe` (FE-2): an origin Manifest serves,
   * whose scheme names the cookie (the contract's `sessionCookieFor`). Edge mode asks through
   * the edge at our own origin, `https://app.manifest.internal`, where the control plane reads
   * `__Host-manifest_session` and the client sends it (FE-28, the platform's `7b85326` and
   * `d4291dd`): 7100 itself would read `__Host-` while the client sent the plain name. Our
   * server trusts the platform's CA by `--use-system-ca` (`pnpm dev`). Mock mode asks the mock.
   */
  sessionOrigin: string
  /**
   * The model gateway, the one base URL our server calls with an intake or agent session's
   * key (F2 Task 6). The browser hands over the key with the `baseUrl` the platform answered,
   * and any other is refused: our server never calls a URL a browser chose. Both modes: the
   * platform's `MANIFEST_AGENT_LLM_URL` default, and the mock's example.
   */
  modelGateway: string
  /**
   * THE MODEL THE PLAN IS WRITTEN ON FIRST (F2 Task 9), when the agent session offers it; else the
   * most capable it lists (A1), else our own `PLAN_MODEL_NONE`. W8: the capable model,
   * `default-chat-large`, as Rich chose (e2377ab); `MANIFEST_APP_PLAN_MODEL` names another. The
   * assessment's suggestions are written on it too.
   */
  planModel: string
  /**
   * F6 D5: WHERE EMAIL GOES, over SMTP (nodemailer). Both modes send to Mailpit on the laptop
   * (no authentication, no TLS), so nothing leaves it; `MANIFEST_APP_SMTP_URL` names another.
   */
  smtpUrl: string
  /** Who an email is from: `MANIFEST_APP_MAIL_FROM`, else Manifest at the app's own host. */
  mailFrom: string
  /**
   * THE SLOWER MODEL: whom we email, once a day, while our usual model is not answering:
   * `MANIFEST_APP_TEAM_EMAIL`. Absent, nobody: the operator's output says it either way.
   */
  teamEmail?: string
  /**
   * WHOSE APPS WHICH BUILDER MAKES: `MANIFEST_APP_BUILDER` and `MANIFEST_APP_BUILDER_PEOPLE`
   * (`choiceFrom`, which refuses what it cannot follow). Absent, neither is set: ours for everybody.
   */
  builderChoice?: BuilderChoice
  /**
   * WHERE pi WORKS: `MANIFEST_APP_PI_PLACE`, `rooms` or `docker`. Absent, it is Docker. Only in rooms may everybody
   * have pi. FROM DOCKER TO ROOMS, nothing clears the containers any more: clear them first, while still on Docker
   * (docs/ORIENTATION.md says how).
   */
  piPlace?: PiPlace
  /**
   * `MANIFEST_APP_PI_DETAIL=1`: the planner writes the long half of a plan for pi too, though pi does
   * not want it, for the one app made to compare. Anything but 1, 0 or nothing is refused.
   */
  piDetail?: boolean
}

const PLATFORM = { mock: 'http://127.0.0.1:7102', edge: 'http://127.0.0.1:7100' } as const
const ORIGIN = {
  mock: 'http://127.0.0.1:7105',
  edge: 'https://app.manifest.internal',
} as const
const SESSION = {
  mock: 'http://127.0.0.1:7102',
  edge: 'https://app.manifest.internal',
} as const

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const mode = env['MANIFEST_APP_MODE'] ?? 'edge'
  if (mode !== 'mock' && mode !== 'edge')
    throw new Error(`MANIFEST_APP_MODE is 'mock' or 'edge', never '${mode}'`)
  const piPlace = piPlaceFrom(env)
  const builderChoice = choiceFrom(env, piPlace)
  const chosen = env['MANIFEST_APP_BUILDER'] ?? env['MANIFEST_APP_BUILDER_PEOPLE']
  const detail = env['MANIFEST_APP_PI_DETAIL']?.trim() ?? ''
  if (!['', '0', '1'].includes(detail))
    throw new Error('MANIFEST_APP_PI_DETAIL is 1, or 0 as when it is not set')
  const teamEmail = env['MANIFEST_APP_TEAM_EMAIL']?.trim() ?? ''
  return {
    mode,
    port: 7105,
    origin: ORIGIN[mode],
    platformOrigin: PLATFORM[mode],
    sessionOrigin: SESSION[mode],
    modelGateway: 'http://127.0.0.1:7106/v1',
    planModel: env['MANIFEST_APP_PLAN_MODEL'] ?? 'default-chat-large',
    smtpUrl: env['MANIFEST_APP_SMTP_URL'] ?? 'smtp://127.0.0.1:7111',
    mailFrom:
      env['MANIFEST_APP_MAIL_FROM'] ?? 'Manifest <manifest@app.manifest.internal>',
    ...(teamEmail === '' ? {} : { teamEmail }),
    ...(chosen === undefined ? {} : { builderChoice }),
    ...(piPlace === USUAL_PLACE ? {} : { piPlace }),
    ...(detail === '1' ? { piDetail: true } : {}),
  }
}
