import { ModelError } from '../../model/client.js'
import type { Place } from './place.js'
import { HAS_THE_BRIEF } from './telling.js'

/**
 * Yes or no, in words: how a command ends does not tell a conversation that has gone from a Docker that failed. Of
 * `grep`'s own endings, 1 is that the words are not there; any above it is that it could not look, which is no answer.
 */
const ASKS = `if [ ! -f "$2" ]; then echo no
elif grep -qF -- "$1" "$2"; then echo yes
elif [ $? -eq 1 ]; then echo no
fi`
const MOST_MS = 60_000

/**
 * WHETHER THE CONVERSATION WE KEEP IS THERE, WITH THE BRIEF IN IT. pi writes it once it has first answered; and asked to
 * go on with one that is not there, it begins another under the same name and says nothing of it. No answer is not a
 * no: then Docker is away, which is thrown as that is, and the conversation is still the one we keep.
 */
export async function hasTheBrief(
  place: Place,
  run: string,
  session: string,
): Promise<boolean> {
  // As a text in its JSON begins, so that no answer that only names the brief is taken for it.
  const pipe = place.run(run, ['sh', '-c', ASKS, 'sh', `"${HAS_THE_BRIEF}`, session])
  const late = setTimeout(() => pipe.end(), MOST_MS)
  const said: string[] = []
  for await (const line of pipe.lines) said.push(line)
  const code = await pipe.closed
  clearTimeout(late)
  if (code === 0 && said.length === 1 && (said[0] === 'yes' || said[0] === 'no'))
    return said[0] === 'yes'
  await place.there(run)
  throw new ModelError('MODEL_UNREACHABLE')
}
