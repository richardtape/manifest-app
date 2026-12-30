import { DATABASE } from './images.js'
import { MIRROR } from './kit/mirror.mjs'
import { JOB, KIT, SESSIONS, WORKSPACE } from './paths.js'

/**
 * WHAT pi's CONTAINERS ARE STARTED WITH: the arguments alone, for place.ts and what it is made of. No folder of the
 * laptop is mounted, no Docker network is made, and nobody has a capability but the one that closes the
 * network, for the moment that takes. The model key is in none of this: see `proxyArgs`.
 */

export const LABEL = 'manifest-app.builder=pi'
export const RUN_LABEL = 'manifest-app.run'
/** Whose it is: the id of one server's own store. Two of our servers may run on one laptop. */
export const STORE_LABEL = 'manifest-app.store'
/** Which kit an image was made from (kit-hash.mjs); each container of it has the label too. */
const KIT_LABEL = 'manifest-app.kit'
export type Part = 'agent' | 'proxy' | 'mongo' | 'rules'
export const nameOf = (run: string, part: Part) => `mfa-pi-${run}-${part}`

export const USER = 'agent'
/** Root's, and written last: a set without it was never whole. */
const WHOLE = `${JOB}/whole`

const labels = (run: string, owner: string) => [
  LABEL,
  `${RUN_LABEL}=${run}`,
  `${STORE_LABEL}=${owner}`,
]
const named = (run: string, part: Part, owner: string) => [
  ...['--pull', 'never', '--name', nameOf(run, part)],
  ...labels(run, owner).flatMap((label) => ['--label', label]),
]
/** A volume Docker names itself, which goes with its container, and says whose it is. */
const volume = (run: string, owner: string, folder: string) => [
  '--mount',
  [
    ...['type=volume', `destination=${folder}`],
    ...labels(run, owner).map((label) => `volume-label=${label}`),
  ].join(','),
]
/** With no swap: what a container may not have, it does not take from the laptop's disk. */
const most = (memory: string, processes: number) => [
  ...['--memory', memory, '--memory-swap', memory],
  ...['--pids-limit', String(processes)],
]
const SAFE = ['--cap-drop', 'ALL', '--security-opt', 'no-new-privileges']
const beside = (run: string) => ['--network', `container:${nameOf(run, 'agent')}`]

export const agentArgs = (run: string, owner: string, image: string) => [
  ...['run', '-d', '--init', ...named(run, 'agent', owner)],
  ...volume(run, owner, WORKSPACE),
  // About 20 open pages of Chromium fill 512 processes, and then pi's shell can start nothing.
  ...['--memory', '4g', '--memory-swap', '4g', '--cpus', '2', '--pids-limit', '1024'],
  ...[...SAFE, '--user', USER],
  // For every program in there. The image has none of its own: it is not the same in each place (kit/in-room).
  ...['-e', `NPM_CONFIG_REGISTRY=${MIRROR}`, image, 'sleep', 'infinity'],
]

/** Closes the private network to pi's user (kit/closed-network). `laptop`: the laptop's own addresses. */
export const rulesArgs = (
  run: string,
  owner: string,
  laptop: string[],
  image: string,
) => [
  ...[
    'run',
    '--rm',
    ...named(run, 'rules', owner),
    '--memory',
    '64m',
    '--pids-limit',
    '32',
  ],
  ...[...SAFE, '--cap-add', 'NET_ADMIN', '--user', 'root', '--read-only', ...beside(run)],
  ...[image, `${KIT}/closed-network`, new URL(MIRROR).port, ...laptop],
]

export const mongoArgs = (run: string, owner: string) => [
  ...[
    'run',
    '-d',
    '--init',
    ...named(run, 'mongo', owner),
    ...most('512m', 256),
    ...SAFE,
  ],
  // The folders its image has as volumes: they are made in any case, and this says whose they are.
  ...['/data/db', '/data/configdb'].flatMap((folder) => volume(run, owner, folder)),
  ...[...beside(run), DATABASE],
  ...['mongod', '--bind_ip', '127.0.0.1', '--wiredTigerCacheSizeGB', '0.25'],
]

/** `gateway` is an address, never a secret. The key is the first line of its standard input. */
export const proxyArgs = (run: string, owner: string, gateway: string, image: string) => [
  // Without `--sig-proxy=false` a Ctrl-C at our server's terminal would be passed on to it.
  ...['run', '-i', '--init', '--sig-proxy=false', ...named(run, 'proxy', owner)],
  ...[...most('512m', 64), ...SAFE, '--user', 'node', '--read-only', ...beside(run)],
  // To read manifest.yaml, for what the app may ask: never to write.
  ...['--volumes-from', `${nameOf(run, 'agent')}:ro`, '-e', `MODEL_GATEWAY=${gateway}`],
  ...[image, 'node', `${KIT}/proxy.mjs`],
]

/** The gateway as a container reaches it: our server's own loopback is not theirs. */
export function gatewayOf(baseUrl: string): string {
  const url = new URL(baseUrl)
  if (/^(localhost|127\.[\d.]+|\[::1\])$/.test(url.hostname))
    url.hostname = 'host.docker.internal'
  return url.href
}

/** From `/`, which pi cannot shut: in a folder that is, no program can be started. */
const inAgent = (run: string, user: string, ...command: string[]) => [
  ...['exec', '--user', user, '-w', '/', nameOf(run, 'agent'), ...command],
]
/**
 * It says which in words: an exit code of 1 may be Docker's own, of a command that never ran. `before`: whole, but from
 * when pi's conversations were in its home, where the kit of now does not look.
 */
export const isWholeArgs = (run: string) =>
  inAgent(
    run,
    USER,
    'sh',
    '-c',
    `if ! [ -e ${WHOLE} ]; then echo part; elif [ -d ${SESSIONS} ]; then echo whole; else echo before; fi`,
  )
export const nowWholeArgs = (run: string) => inAgent(run, 'root', 'touch', WHOLE)

/** pi's own folder as the kit has it, whatever pi left there, and its conversations kept (kit/fresh.mjs). */
export const freshArgs = (run: string) => inAgent(run, USER, 'node', `${KIT}/fresh.mjs`)

/** How `readyArgs` ends when the proxy or the database did not come; and when the network is not closed. */
export const NOT_READY = 3
export const NOT_CLOSED = 4
/**
 * Until the proxy and the database answer. Then the rules are tried, as pi's user: with them nothing can even
 * be sent to the laptop's port 9, where nobody listens; without them it goes, and is lost. `curl -q`: pi may
 * have written settings for it.
 */
export const readyArgs = (run: string) =>
  inAgent(
    run,
    USER,
    'bash',
    '-c',
    `for n in $(seq 200); do
  if curl -q -sf -m 2 -o /dev/null http://127.0.0.1:4100/v1/models &&
    (exec 3<>/dev/tcp/127.0.0.1/27017) 2>/dev/null; then up=1; break; fi
  sleep 0.1
done
[ -n "$up" ] || exit ${NOT_READY}
laptop=$(getent ahosts host.docker.internal | awk '$1 ~ /^[0-9.]+$/ { print $1; exit }')
[ -n "$laptop" ] || exit ${NOT_CLOSED}
if (echo >"/dev/udp/$laptop/9") 2>/dev/null; then exit ${NOT_CLOSED}; fi`,
  )

/** Its own way to end: it writes all to disk first. `mongo` is the container's id. */
export const shutdownArgs = (mongo: string) => [
  ...['exec', mongo, 'mongod', '--shutdown', '--dbpath', '/data/db'],
]
/** How a container ended. */
export const howArgs = (id: string) => [
  ...['inspect', '--format', '{{.State.Status}} {{.State.ExitCode}}', id],
]
/**
 * Whether it did not end cleanly, by that answer: a signal it could not hear (137, when it took too long), or a
 * fault. 143 is a clean end: it is Docker's own asking, heard before ours. No answer says nothing, as when the
 * container has gone since.
 */
export const isUnclean = (how: string) => {
  const code = /^exited (\d+)$/.exec(how.trim())?.[1]
  return code !== undefined && !['0', '143'].includes(code)
}

const fields = (...all: string[]) => all.map((one) => `{{${one}}}`).join('\t')
/** Ours alone, by both labels; of one run, or of all. One that does not say whose it is is nobody's to touch. */
export const oursArgs = (owner: string, run?: string) => [
  ...['ps', '-a', '--filter', `label=${LABEL}`],
  ...['--filter', `label=${STORE_LABEL}=${owner}`],
  ...(run === undefined ? [] : ['--filter', `label=${RUN_LABEL}=${run}`]),
  ...[
    '--format',
    fields('.ID', '.Names', '.State', `.Label "${RUN_LABEL}"`, `.Label "${KIT_LABEL}"`),
  ],
]
/** Whoever has a name this run's containers are to have, with their labels: ours, or another's. */
export const namesakesArgs = (run: string) => [
  ...['ps', '-a', '--filter', `name=^/?mfa-pi-${run}-(agent|mongo|proxy|rules)$`],
  ...[
    '--format',
    fields(
      '.Names',
      '.Label "manifest-app.builder"',
      `.Label "${RUN_LABEL}"`,
      `.Label "${STORE_LABEL}"`,
    ),
  ],
]
