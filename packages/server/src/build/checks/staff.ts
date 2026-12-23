import { packagesOf, SIGNIN_PACKAGE } from '../../platform/optional.js'
import type { Change, Unreadable } from '../../platform/source.js'

export const STAFF_FILE = 'config/staff.json'

/** The emails config/staff.json has, as they are compared; none when it cannot be read. */
export function emailsIn(staff: string | null): string[] {
  try {
    const { emails } = JSON.parse(staff ?? '{}') as { emails?: unknown }
    return Array.isArray(emails) ? emails.map((e) => String(e).trim().toLowerCase()) : []
  } catch {
    return []
  }
}

/** The staff guard's emails: with sign-in installed, somebody already a helper may stay one (Task 8). */
export function newStaff(emails: string[], staffFile: string | null): string[] {
  const present = emailsIn(staffFile)
  return emails.filter((email) => !present.includes(email.trim().toLowerCase()))
}

/** Every staff email a change writes into config/staff.json, for the staff guard. */
export function staffEmails(changes: Change[]): string[] {
  const staff = changes.find((c) => c.op === 'write' && c.path === STAFF_FILE)
  if (staff === undefined || staff.op !== 'write') return []
  try {
    const emails = (JSON.parse(staff.content) as { emails?: unknown }).emails
    return Array.isArray(emails) ? emails.map(String) : ['(not a list)']
  } catch {
    return ['(not JSON)']
  }
}

/** The PUIDs a text of config/staff.json has, as they are compared; null when they are no list of strings. */
export function puidsIn(staff: string): string[] | null {
  try {
    const { puids } = JSON.parse(staff) as { puids?: unknown }
    return Array.isArray(puids) && puids.every((puid) => typeof puid === 'string')
      ? puids.map((puid) => puid.trim())
      : null
  } catch {
    return null
  }
}

/** The PUIDs a commit writes into config/staff.json; none when it does not write it. */
export function staffPuids(changes: Change[]): string[] | null {
  const staff = changes.find((c) => c.op === 'write' && c.path === STAFF_FILE)
  return staff === undefined || staff.op !== 'write' ? [] : puidsIn(staff.content)
}
export const PUIDS_UNREADABLE = 'config/staff.json: puids must be a list of strings'
/** Never which PUID: it is somebody's. */
const PUID_UNNAMED =
  "config/staff.json: puids may have only the instructor's own PUID and those already there. Ask the sign-in specialist (ask_cwl) who is staff"

/** When we cannot tell who the instructor is, the specialist cannot be asked either: neither sends to the other. */
export const OWNERS_AS_THEY_ARE =
  'Leave the owners in config/staff.json as they are, and go on with the rest: do not ask the sign-in specialist who is staff'
const PUID_UNKNOWN = `config/staff.json: whoever asked for this is not one of the app's people, so puids may have only those already there. ${OWNERS_AS_THEY_ARE}`

const OWNER_DROPPED =
  'config/staff.json: a change never takes an owner off, and we cannot do that yet: keep every PUID the file has in puids. If they asked for it, say so plainly in your line and your account, never in cannot, which is for a piece we cannot install'

/**
 * WHO A COMMIT MAKES STAFF BY PUID (Task 8): nobody nobody named, since an app's own staff check and
 * the installed one read the same list; and with sign-in installed, no owner already there is taken
 * off. Whose PUID the instructor's is, the platform says (listMembers), and who is there already,
 * the file at the commit's base: each asked only when it is needed. Null, or why it is refused.
 */
export async function ownersRefused(
  changes: Change[],
  app: {
    packageJson: unknown
    /** config/staff.json at the commit's base. */
    staffFile(): Promise<{ content: string } | { unreadable: Unreadable }>
    instructor(): Promise<{ puid: string } | undefined>
  },
): Promise<string | null> {
  if (!changes.some(({ path }) => path === STAFF_FILE)) return null
  const there = async () => {
    const file = await app.staffFile()
    return 'content' in file ? (puidsIn(file.content) ?? []) : []
  }
  const puids = staffPuids(changes) ?? []
  const signin = packagesOf(app.packageJson).includes(SIGNIN_PACKAGE)
  const present = signin ? await there() : null
  if (present?.some((puid) => !puids.includes(puid))) return OWNER_DROPPED
  if (puids.length === 0) return null
  const own = (await app.instructor())?.puid
  const others = puids.filter((puid) => puid !== own)
  if (others.length === 0) return null
  const known = present ?? (await there())
  if (others.every((puid) => known.includes(puid))) return null
  return own === undefined ? PUID_UNKNOWN : PUID_UNNAMED
}

/** Decision 13: every staff email is one the person wrote themselves. */
export function staffRefused(emails: string[], theirWords: string[]): string | null {
  const said = theirWords.join('\n').toLowerCase()
  const invented = emails.find((email) => {
    const address = email.trim().toLowerCase()
    const escaped = address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return !new RegExp(`(^|[^\\w.+-])${escaped}(?![\\w-]|\\.\\w)`).test(said)
  })
  return invented === undefined
    ? null
    : `only people the person named may be staff, and nobody wrote ${invented}`
}
