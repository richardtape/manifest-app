/**
 * The real `Context` of one app: one Chrome, a `Tab` per person opened on first use, and one
 * `Traffic` over all they are served. `close` stops Chrome, and nothing opens after it.
 */
import { launchChrome, type Chrome } from '../../../scripts/walk/index.ts'
import { PEOPLE } from './people.ts'
import { Tab, type TabOptions } from './tab.ts'
import { Traffic } from './traffic.ts'
import type { Context, Who } from './types.ts'

export interface BenchContext extends Context {
  close(): Promise<void>
}

export function openContext(o: {
  /** The app's address. */
  origin: string
  /** Where screenshots and downloads go. */
  out: string
  launch?: () => Promise<Chrome>
  open?: (options: TabOptions) => Promise<Tab>
}): BenchContext {
  const { out, launch = () => launchChrome(), open = (t) => Tab.open(t) } = o
  const origin = new URL(o.origin).origin
  const traffic = new Traffic()
  const tabs = new Map<Who, Tab>()
  let chrome: Promise<Chrome> | undefined
  let closed = false

  /** A `Tab` that is opened by whatever is first asked of it: `tab(who)` answers at once. */
  function lazy(who: Who): Tab {
    let opened: Promise<Tab> | undefined
    const real = () => {
      if (closed) return Promise.reject(new Error("this app's browser is closed"))
      return (opened ??= (chrome ??= launch()).then((browser) =>
        open({
          chrome: browser,
          who,
          login: who === 'signedOut' ? null : PEOPLE[who].login,
          origin,
          traffic,
          out,
        }),
      ))
    }
    return {
      first: async () => (await real()).first(),
      holdChanges: async (hold) => (await real()).holdChanges(hold),
      read: async () => (await real()).read(),
      do: async (act) => (await real()).do(act),
      shot: async (name) => (await real()).shot(name),
      replay: async (request) => (await real()).replay(request),
      downloads: async () => (await real()).downloads(),
      evaluate: async <T>(expression: string) => (await real()).evaluate<T>(expression),
      setWidth: async (width) => (await real()).setWidth(width),
    } satisfies Pick<
      Tab,
      | 'first'
      | 'holdChanges'
      | 'read'
      | 'do'
      | 'shot'
      | 'replay'
      | 'downloads'
      | 'evaluate'
      | 'setWidth'
    > as Tab
  }

  return {
    tab(who) {
      let tab = tabs.get(who)
      if (!tab) tabs.set(who, (tab = lazy(who)))
      return tab
    },
    mark: (name) => traffic.mark(name),
    received: (who, needle, when) => traffic.hits(who, needle, when),
    unread: (who, when) => traffic.unread(who, when),
    list: (who) => traffic.list(who),
    async close() {
      if (closed) return
      closed = true
      // A Chrome that never started has nothing to stop.
      const browser = await chrome?.catch(() => null)
      browser?.stop()
    },
  }
}
