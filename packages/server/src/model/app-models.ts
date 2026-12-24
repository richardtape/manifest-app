/**
 * THE MODELS AN APP'S OWN AI MAY ASK, by the platform's names for them (Rich, 2026-12-23): the one place our
 * server's code has them. The kit's proxy has its own copy, since its image holds nothing of ours
 * (builders/pi/kit/proxy-models.mjs), and a test holds the two together. The model that BUILDS apps is not one
 * of them (model/client.ts).
 */

/** What every new app that uses AI starts on, unless its data is very-high. */
export const SMALL = 'ubc-luna'
/** Only when the instructor asks for something better: no builder chooses it. */
export const LARGER = 'ubc-terra'
/** For data at very-high, which never leaves UBC. */
export const ON_CAMPUS = 'default-chat-onprem'
export const EMBEDDING = 'default-embed'

/** Each chat model a new app may be given, and the most sensitive data it may be given. */
export const APP_MODELS = {
  [SMALL]: 'high',
  [LARGER]: 'high',
  [ON_CAMPUS]: 'very-high',
}
