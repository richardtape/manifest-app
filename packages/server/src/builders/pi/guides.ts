import { posix } from 'node:path'
import { packageOfPiece, piecesOf } from '../../platform/optional.js'
import type { Job } from '../builder.js'
import { PI } from './paths.js'

/**
 * THE GUIDES, AS pi's SKILLS: each in a folder of its own, ~/.pi/agent/skills/<name>/SKILL.md, begun with its name and
 * what it is for, which are all pi is shown until it reads one (pi's docs/skills.md). They are in pi's system
 * prompt, so the same app gives the same words each time: the gateway keeps what does not change.
 */
const SKILLS = `${PI}/skills`
/** As pi takes a name. */
const A_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const skill = (name: string, description: string, guide: string) =>
  // A text in JSON is one in YAML too, whatever is in it.
  `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${guide.trim()}\n`

export function guideFiles(
  { pack, pieces }: Job['guides'],
  packageJson: unknown,
): { path: string; bytes: Buffer }[] {
  const files = new Map<string, string>()
  const put = (folder: string, file: string, text: string) => {
    const path = `${SKILLS}/${folder}/${file}`
    if (!files.has(path)) files.set(path, text)
  }
  if (pack.trim() !== '')
    put(
      'blueprint',
      'SKILL.md',
      skill(
        'blueprint',
        'How an app on this blueprint is built: where each kind of file goes, and what is already done for us. Read it before writing any code.',
        pack,
      ),
    )
  const its = piecesOf(pieces, packageJson).filter(
    ({ name }) => A_NAME.test(name) && name.length <= 50,
  )
  for (const { name, path, guide, builder } of its) {
    const folder = `piece-${name}`
    const has = (file: string) =>
      its.some((one) => one.name === name && one.path.endsWith(`/${file}`))
    if (builder === true) put(folder, posix.basename(path), `${guide.trim()}\n`)
    else
      put(
        folder,
        'SKILL.md',
        skill(
          folder,
          `How to use ${packageOfPiece(name)}, which this app has installed. Read it before using or changing anything it does.`,
          [
            guide.trim(),
            ...(has('GUIDE.md')
              ? [
                  'GUIDE.md, beside this file, says how to use it, setting by setting: read it too.',
                ]
              : []),
            ...(has('EXTRAS.md')
              ? [
                  'EXTRAS.md, beside it, has what few apps need: read it only when this one does.',
                ]
              : []),
          ].join('\n\n'),
        ),
      )
  }
  return [...files].map(([path, text]) => ({ path, bytes: Buffer.from(text) }))
}
