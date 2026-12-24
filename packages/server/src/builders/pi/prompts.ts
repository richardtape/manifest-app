/** ONE PROMPT TO pi: how it ended, and what rpc.ts keeps of it until then. */
export interface Ended {
  /**
   * `settled`: pi will do nothing more by itself. So it is too when it was stopped, by `abort` or after
   * a `wait`: the caller knows, for it called the one or answered the other, and a failure then is ours.
   * `error`: its last answer ended in an error its own tries did not mend, or it refused the prompt.
   * `closed`: its process has gone, or did not stop when told to and has had its pipe closed.
   */
  ended: 'settled' | 'error' | 'closed'
  /** The words of its last message; null when it had none, as one that only used a tool. */
  last: string | null
  /**
   * With `error`: why, in pi's words, at most 300 characters, or one of `LOST`, which is ours. For telling
   * which: never a log or a page.
   */
  error: string | null
}

export interface Prompt {
  words: string
  /** pi has taken it: only now can `agent_settled` be about it. */
  taken: boolean
  /** Its own words have come back, as pi's conversation begins: the next like them are a message's. */
  begun: boolean
  /** We told pi to stop. */
  stopping: boolean
  /** Why, when it was not for the caller: then the prompt is an error. */
  stuck: string | null
  last: string | null
  failed: string | null
  /** How it ended, once pi has settled; its promise waits until no message is left in pi's queue. */
  outcome: Ended | null
  ended: Promise<Ended>
  end(ended: Ended): void
}
