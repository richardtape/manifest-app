import type { Whose } from '@manifest-app/server/progress'

/**
 * EVERY SENTENCE WE SHOW (F1 Decision 9), copied from the walk-through, which is the design.
 * The prototype's words were a starting point; where the walk-through changed one, this is
 * the walk-through's. A screen never writes a sentence of its own.
 */

/** 1 is "next"; 2 to 10 in words; beyond, a number. */
function ordinal(place: number, capital: boolean): string {
  const said =
    [
      'next',
      'second',
      'third',
      'fourth',
      'fifth',
      'sixth',
      'seventh',
      'eighth',
      'ninth',
      'tenth',
    ][place - 1] ?? `number ${place}`
  return capital ? said.charAt(0).toUpperCase() + said.slice(1) : said
}

const NUMBERS = [
  ...['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
  'ten',
]
/** To ten in words; beyond, a number. */
const inWords = (count: number) => NUMBERS[count] ?? String(count)
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const words = {
  signIn: {
    /** The tab's title, as the prototype names it. */
    tab: 'Sign in to Manifest',
    hero: 'Build the tool your course needs.',
    lead: 'Describe it. We build it, sign your students in with CWL, and run it at a UBC address.',
    ticks: [
      'Nothing to install',
      'Nothing to keep patched',
      'No configuration files, ever',
    ],
    title: 'Sign in',
    body: "You'll go to UBC's own sign-in page and come straight back.",
    button: 'Continue with CWL',
    /** Moment 1: changed from the prototype, because sitting 5 asks UBC for `uid`. */
    note: 'Manifest never sees your password. UBC tells us your name, your email and your CWL login.',
  },
  shell: {
    /** The tab's title where a page has no name of its own. */
    manifest: 'Manifest',
    yourApps: 'Your apps',
    startNew: 'Start something new',
    /** The keyboard's first stop, so it can reach the page and not only the rail. */
    skipToContent: 'Skip to content',
  },
  /**
   * MOCK MODE SAYS SO (F5 Task 3), Rich's words, approved with the design (2026-09-29). The one
   * sentence that names our own machinery: it is for us, and only ever shown in mock mode.
   */
  mockMode: {
    banner:
      'Mock mode: this server answers from manifest-mock on 7102, not the platform.',
  },
  /** Rich's click-through: the person, from the rail, with Sign out on it. */
  profile: {
    title: 'Your profile',
    name: 'Name',
    email: 'Email',
    source: 'UBC tells us these when you sign in with CWL.',
  },
  expired: {
    body: "You've been signed out. It happens after twelve hours. Sign in again and you'll come straight back here.",
    button: 'Sign in again',
  },
  unreachable: {
    /** Moment 2's words, in full (the final review): when to try, as well as that they can. */
    body: "We can't reach Manifest just now. Nothing of yours has changed. Try again in a minute.",
    button: 'Try again',
  },
  /** Review Focus 5: a refusal we do not name. Its code goes to the console, never here. */
  refused: {
    body: 'Something went wrong on our side. Nothing of yours has changed.',
    button: 'Try again',
    /** ✓ F6 (design §5): `409 PROJECT_ARCHIVED`, anywhere, said the same way. */
    archived: (name: string) => `${name} is switched off. Switch it back on first.`,
  },
  /**
   * F5 Decision 14, approved by Rich in the design: the model's answer stopped coming, or went on
   * past our ceiling. A round's card, and the intake's and the plan's, each with its own buttons.
   */
  stalled: {
    quiet: 'Our model stopped answering before it finished. Nothing is lost.',
    ceiling:
      "Our model's answer went on far longer than any should, so we stopped it. Nothing is lost.",
    /** Rich (2026-12-21): either, while the smaller model answers for our usual one; `press` is the card's own button. */
    smaller: (press: string) =>
      `The smaller model we're using just now stopped before it finished. Nothing is lost. ${press} now, or come back later: our usual one may be back.`,
  },
  /**
   * Rich (2026-12-21), word for word: a round of work's and the plan's, while neither of our models can be
   * reached. Its last clause is kept by our server, which tries again by itself; never said otherwise.
   */
  paused:
    "Our models can't be reached just now, so we've paused. Nothing is lost, and we'll carry on when they're back.",
  signOut: {
    title: 'Sign out',
    button: 'Sign out',
    failed: "We couldn't sign you out. Close the browser to be sure.",
  },
  /** D7 (Rich, 2026-09-29): someone who may not build. */
  notOpen: {
    title: "Manifest isn't available to you at the moment.",
    body: "It's open to UBC faculty for now.",
    /** Ours: so someone signed in with the wrong account can tell. The screen alone. */
    who: (name: string) => `You're signed in as ${name}.`,
  },
  notFound: {
    body: "There's nothing here.",
    link: 'Your apps',
  },
  /** Moments 2 and 16. */
  yourApps: {
    empty: "Nothing yet. Tell us what your course needs, and we'll build it.",
    describe: 'Describe what you need',
    /** Rich's wording, 2026-09-27: the lead time, known before anyone needs it (§13). */
    leadTime:
      'Making an app takes an afternoon. Letting your students in takes a little longer, while we move it through the steps that keep the app, and their data, safe and secure.',
    forStudents: 'For your students',
    draft: 'Your draft',
    tryingOut: 'For trying out',
    /**
     * F5 Task 5 (Decision 3): a built app not yet live, with a production clock unmet. Rich's
     * words ("each may take several days", 2026-09-29), approved with the design.
     */
    beforeStudents:
      'Before your students can use it: three things other people answer, one after another, and each may take several days.',
    goingLive: 'Going live',
  },
  /**
   * WHAT AN ADDRESS IS DOING, in the product's five states and never the platform's words
   * (C3). The working ones are the deploy's own stations (moment 9).
   */
  facts: {
    notLive: 'Not live yet',
    answering: 'Answering',
    versionFrom: 'the version from',
    waitingItsTurn: 'Waiting its turn',
    makingRoom: 'Making room',
    startingUp: 'Starting up',
    wakingUp: 'Waking up',
    neverAnswered: 'It never answered',
    /**
     * Contract 1.9.0 (A1): the live address's every member stopped while it served, so nothing answers
     * there: the band's ✓ words without its time (the card's *"…, since 10:03am"* once our watch says
     * when). Ours, for Rich (W4).
     */
    cantReach: "Your students can't reach it",
    asleep: 'Asleep until somebody opens it',
    switchedOff: 'Switched off',
    cantTell: "We can't tell right now",
  },
  /**
   * MOMENT 3, DESCRIBE IT (F2). The walk-through's words, and Rich's for the limits (after
   * F2 sitting 1): whose limit, and when it resets, in the person's own time zone.
   */
  describe: {
    tab: 'Describe what you need',
    title: 'What do you need?',
    lead: "Say it as you'd say it to a colleague.",
    label: 'In your own words',
    hint: 'Three sentences is plenty.',
    carryOn: 'Carry on',
    asideTitle: 'Nothing is built yet',
    aside:
      'Next, we say back what we understood and suggest a name. Nothing exists until you agree.',
    questionsTitle: 'A few questions, so we build the right thing.',
    /** Rich's (2026-12-21), a later round's: one question, two or three. */
    questionsMore: (count: number) =>
      `${['One more thing', 'Two more things', 'Three more things'][count - 1] ?? 'A few more things'}, because of what you told us.`,
    /** Rich's (2026-12-21): the round that *That's not it* leads to. */
    questionsAgain: 'Thank you. A few more questions, so we get it right this time.',
    /** Rich's (2026-12-21): under every question, what a blank means. */
    notSure: (usual: string) =>
      `Not sure? Leave it blank and we'll go with this: ${usual}.`,
    somethingElse: 'Something else',
    ownWords: 'In your own words',
    /** Rich's (2026-12-21), on every round. */
    enough: "That's enough — use your best guess",
    couldntRead:
      "We couldn't read that just now. Your words are kept. Try again, or name it yourself.",
    /** Rich's (2026-09-27): the walk-through names the two ways on, not their buttons. */
    tryAgain: 'Try again',
    nameItYourself: 'Name it yourself',
    pausedToday: (when: string) =>
      `You've described as many new apps today as one person can. That resets at ${when}. You can still name it yourself.`,
    pausedForEveryone: (when: string) =>
      `Describing new apps is paused for everyone until ${when}, when this month's allowance resets. You can still name it yourself.`,
    /** Rich's, agreed 2026-09-27. */
    waitingOnAdmin:
      'Describing new apps is waiting on a Manifest administrator. You can still name it yourself.',
  },
  /**
   * EACH STEP, BY ITS KEY (the server sends keys: words live here). "Reading it" is the
   * walk-through's; the other two are Rich's (2026-09-27).
   */
  steps: {
    understanding: 'Reading it',
    /** Rich's (2026-12-21). */
    stories: 'Writing down what we understood',
    naming: 'Thinking of names',
    blueprint: 'Choosing how to build it',
    /** Moment 5's two, the walk-through's. */
    reading: 'Reading how apps like this are built',
    writing: 'Writing the plan',
    /** Rich's (2026-09-27, F2 sitting 5): the agreed plan committed as docs/plan.md. */
    agreeing: 'Saving the plan with your app',
    /** At the mock-ups, what they ask to change (Rich's, 2026-12-31). */
    sorting: 'Reading what you said',
  },
  /**
   * WHAT PEOPLE WILL BE ABLE TO DO, TO AGREE OR PUT RIGHT (asking better questions): Rich's words,
   * 2026-12-21, but for the one marked. Its headings are the saved file's too (`agents/stories.ts`).
   */
  stories: {
    title: "Here's what we think you need",
    /** Written again after *That's not it*. */
    titleAgain: "Here's what we think you need now",
    lead: "Read each line, and change anything that isn't right. We build what this says.",
    headings: {
      students: 'What your students can do',
      you: 'What you can do',
      edges: "When things don't go to plan",
    },
    guess: 'Our guess',
    changed: 'Changed',
    takenOut: 'Taken out',
    youFirstSaid: (words: string) => `You first said: '${words}'`,
    change: 'Change it',
    leaveOut: 'Leave it out',
    putBack: 'Put it back',
    add: 'Add something',
    addLabel: 'What else should people be able to do?',
    yes: "Yes, that's it",
    changedToFit: 'We changed the marked lines to fit what you told us.',
    notIt: "That's not it",
    wrongTitle: 'What did we get wrong?',
    ownWords: 'In your own words',
    asideTitle: 'Nothing is built yet',
    aside: 'Next, you choose its name. Then we write the plan from this list.',
    /** Ours, for Rich: a window behind (`plan.changedElsewhere`, said of this list). */
    changedElsewhere: 'This list changed in another window. Read it again, then say yes.',
  },
  /** MOMENT 4, NAME IT (F2): the walk-through's words, with sitting 5's two things. */
  nameIt: {
    tab: 'Name it',
    understoodTitle: 'What we understood',
    notIt: "That's not it",
    cannotOne: (thing: string) =>
      `One thing we can't do yet: ${thing}. Everything else, we can.`,
    cannotMany: (things: string) =>
      `Some things we can't do yet: ${things}. Everything else, we can.`,
    callTitle: 'What should we call it?',
    somethingElse: 'Something else',
    /** Rich's (2026-09-27). */
    nameLabel: 'Its name',
    changeAddress: 'Change the address',
    addressLabel: 'Its address',
    /** The prototype's FormField hint. */
    addressHint: 'Lower case, hyphens between words. This becomes its web address.',
    /** Rich's (2026-09-27): free now, and not yet theirs. */
    addressFree: (address: string) => `Free. It will live at ${address}.`,
    /** The address could not be checked: ours or the platform's, never theirs (a deferred Minor). */
    couldntCheck: "We couldn't check that address just now.",
    checkAgain: 'Check it again',
    /** Added to SLUG_TAKEN when the platform gives no hint of its own. */
    takenExtra: 'Pick another, or ask its owner to add you.',
    whoTitle: 'Who is going to use it?',
    scale: {
      solo: { title: 'Just me', note: 'I am the only person who will open it' },
      class: { title: 'One class', note: 'A section or a seminar group' },
      large_course: { title: 'A large course', note: 'Hundreds of students at once' },
      public: { title: 'Anyone at all', note: 'Open beyond UBC' },
    },
    howTitle: 'How do they turn up?',
    burst: {
      steady: { title: 'They come and go', note: 'Spread across a week' },
      synchronised: { title: 'All at once', note: 'A deadline, or during a lab' },
    },
    guessedFrom: (from: string) => `We guessed from '${from}'.`,
    whyLabel: 'In a sentence, why',
    whyHint:
      'Optional. Shown to the people who size it, for a large course or an open app.',
    /** Rich's (2026-12-31): only for whoever will have mock-ups to choose from. */
    looksLabel: 'Anything in mind for how it looks?',
    looksOptional: '(optional)',
    looksHint: "A colour, a mood, a site you like, or something you don't want.",
    worthKnowingTitle: 'Worth knowing now',
    worthKnowing:
      "You can rename it whenever you like. Its address can't change once it's live, because UBC registers it.",
    /** FE-15. */
    footer:
      "Who it's for sets how much room we give it. You can't change that yet. Ask us and we'll do it by hand.",
    makeIt: 'Make it',
  },
  /**
   * MOMENT 4'S END, MAKING IT (F2 Task 8): three lines, each ticking on its real event from
   * the project's stream, and what is said when making it goes wrong. The walk-through's.
   */
  making: {
    yours: (name: string) => `${name} is yours.`,
    startingPoint: 'A starting point with CWL sign-in is in place.',
    addresses: 'Its three addresses are ready.',
    couldntMake: "We couldn't make it just now. Nothing was made. Try again.",
    madeNotStarted: (name: string) =>
      `${name} is made, but we couldn't start work on it. Nothing is lost.`,
    /** Two windows pressed Make it, and the other's reached us first (a deferred Minor). */
    madeElsewhere:
      "This was already made in another window. We're carrying on with that one.",
    startBuilding: 'Start building',
  },
  /** THE MOCK-UPS of a first app, drawn beside its plan: the design's words and the plan's, Rich's (2026-12-31). */
  mockups: {
    yesTitle: 'Say yes and choose how it looks',
    whileYouRead: "We're drawing three mock-ups while you read.",
    next: 'Next you pick one, and then we build it.',
    yes: 'Yes, show me the mock-ups',
    drawing: 'Drawing three mock-ups',
    ready: {
      1: 'The first mock-up is ready',
      2: 'Two mock-ups are ready',
      3: 'All three mock-ups are ready',
    },
    /** All that will come have come, and they are fewer than three. */
    allThere: { 1: 'Your mock-up is ready', 2: 'Your mock-ups are ready' },
    stillDrawing:
      "We're still drawing. You can leave: it keeps going, and the mock-ups will be here when you come back.",
    tenMinutes: 'This usually takes about ten minutes.',
    without: 'Build it without them',
    failed: "We couldn't draw the mock-ups just now. Nothing is lost.",
    /** The plan's box, when none could be drawn. */
    noneTitle: 'No mock-ups yet',
    title: 'Which one feels right?',
    lead: 'These are mock-ups: still pages with made-up people and content, and nothing on them works yet. Use them to get the feel right, and to check that everyone can see and do what they need to.',
    likeThis: 'Like this one? You can choose it now.',
    lookCloser: 'Look closer',
    back: 'Back to the mock-ups',
    /** For whoever has no pointer: it is seen only as the keyboard comes to it. */
    scroll: 'Scroll this page with the arrow keys',
    /** Rich's, 2027-01-01, with [Try again]: in the place of a page that could not be fetched. */
    notLoaded: "This page didn't load.",
    /** Rich's, 2027-01-01: the drawing's own button, when some are there and others are not. */
    drawMissing: 'Draw the missing ones',
    choose: 'Choose this one',
    /** Beside the build. */
    chosen: 'The mock-up you chose',
    /** The same, for a colleague of whoever chose it. */
    chosenByThem: 'The mock-up they chose',
    /** Another window corrected the plan as they pressed [Choose this one]. */
    changedElsewhere:
      "Your plan changed in another window, so we haven't started building. Read it, then choose again.",
    /** In a place still empty: one of the three, and one drawn again. */
    drawingThis: 'Drawing this one',
    drawingAgain: 'Drawing it with your change',
    pagesDrawn: (ready: number, of: number) =>
      `${upperFirst(inWords(ready))} of ${inWords(of)} pages drawn so far`,
    sizes: { laptop: 'Laptop', phone: 'Phone' },
    /** Something to change: in both views. */
    change: {
      title: 'Anything missing, or not quite right?',
      help: "How it looks, or what people should be able to see or do. For example: the first one with the third's colours, or students should also see who has an item.",
      button: 'Change it',
      pick: 'Choose for me',
      startFrom: 'Start from:',
      ordinals: { one: 'The first', two: 'The second', three: 'The third' },
      nothing: 'Nothing changed.',
      /** Rich's, these four, 2026-12-31. Above the mock-ups, when it is in none of the plan's parts and no line. */
      details: "We've changed the details of your plan.",
      /** Another window corrected the plan as they pressed [Change it]. */
      changedElsewhere:
        "Your plan changed in another window, so we haven't changed anything. Read it, then ask again.",
      /** What they asked could not be read, or the plan not corrected. */
      failed: "We couldn't make that change just now. Nothing is lost.",
      /** Rich's, 2026-12-31: as another window's is under way. */
      elsewhere:
        "We're already working on a change from another window. Send this one when it's done.",
      /** Rich's, 2027-01-01: under a change that waits for our models, while they may choose. */
      mayChoose:
        "You can choose now. We'd build what's already agreed, and you can ask for this again once it's built.",
      /** A redraw that came to nothing. */
      undrawn: "We couldn't draw that one. It doesn't count as one of your changes.",
      noMore:
        "That's as many mock-ups as we can draw for one app. Choose the closest: you can ask for changes once it's built.",
    },
    /** `why` is pi's sentence. */
    wePick: (why: string) => `We'd pick this one: ${why}`,
    /** On each that is older than the plan. */
    old: "Drawn before your last change. We'd still build what you asked for.",
    /** Above a mock-up looked at closely, never inside it. */
    label: {
      mockUp: 'Mock-up.',
      still: 'Nothing here can be pressed yet.',
      /** `who` is the page's own: *students*, *you*, *everybody*. */
      ask: (who: string, isOne: boolean) =>
        `Is everything here that ${who} ${isOne ? 'needs' : 'need'} to see and do?`,
      somebodyNew: 'somebody new',
      from: 'Where does all this come from? Who adds it, and who changes it?',
    },
  },
  /**
   * MOMENT 5, THE PLAN (F2 Task 9): the walk-through's words; Rich's for the allowance and
   * for what the plan waits on, and for the few sitting 5 worded (2026-09-27), marked.
   */
  plan: {
    title: "Here's what we'd build",
    lead: 'Read it as a description of the finished thing, not as instructions. Anything wrong, say so in a sentence.',
    rows: {
      studentsSee: 'What students see',
      youSee: 'What you see',
      itKeeps: 'What it keeps',
      whoGetsIn: 'Who gets in',
      ai: 'AI',
    },
    /** Rich's (2026-12-21): our usual model unreachable, so a smaller one writes it; and has written it. */
    smallerWriting:
      "Our usual model can't be reached just now, so a smaller one is writing this. It may take a few minutes.",
    smallerWrote:
      "A smaller model wrote this plan, because our usual one couldn't be reached. Read it a little more closely than you would.",
    /** Rich's (2026-09-27): a row a correction changed. */
    changed: 'Changed',
    /** Rich's (2026-12-21): the lines of the agreed list that a correction or a change alters. */
    alsoChanges: 'This also changes what you agreed',
    assumedTitle: 'Things we assumed',
    /** Rich's (better apps, D3): the button beneath the five parts. */
    readWhole: 'Read the whole plan',
    /** The walk-through's "Two things only you know"; the one-question form Rich's (2026-09-27). */
    onlyYouKnow: (count: number) =>
      count === 1 ? 'One thing only you know' : 'Two things only you know',
    yesTitle: 'Say yes and this happens',
    yesBody:
      'We build it on your draft address, and you watch. You can leave; it keeps going.',
    yes: 'Yes, build that',
    notQuite: 'Not quite — let me correct it',
    /** Rich's (2026-09-27): the one sentence box. */
    correctionLabel: 'In a sentence, what should change',
    /** Rich's (after F2 sitting 1): whose allowance, and when it resets, in their own time. */
    allowanceUsed: (amount: string, when: string) =>
      `You've used your ${amount} AI allowance for this month. It resets at ${when}. Nothing is lost; this plan will be here.`,
    /** Rich's, agreed 2026-09-27. */
    waitingOnAdmin:
      'Writing plans is waiting on a Manifest administrator. Nothing is lost.',
    /**
     * Ours, for Rich (A1): the app's session offers no model we write plans with. No
     * administrator holds it; FE-37's "Manifest's to put right" names the owner.
     */
    noModel:
      "We can't write plans for this app yet: none of the AI it may use is one we write plans with. That's Manifest's to put right, not yours. Nothing is lost.",
    /** Rich's, agreed 2026-09-27. */
    couldntWrite: "We couldn't write the plan just now. Nothing is lost.",
    /** The walk-through's: the plan came back malformed twice. */
    didntComeOut: "The plan didn't come out right. Try again. Nothing was built.",
    /** Rich's (2026-09-27): the agreed plan could not be committed. */
    couldntSave: "We couldn't save the plan with your app just now. Nothing is lost.",
    /**
     * Ours, for Rich: the plan and its list are longer than we can keep together (about 128,000
     * characters: his hard check, 2026-12-22). Nobody should ever meet it.
     */
    tooLong:
      "This plan has grown longer than we can keep in one place, so we haven't saved it. Nothing is lost. Press Not quite, and say what we can leave out.",
    /** A window behind said yes to a plan corrected in another (a deferred Minor). */
    changedElsewhere: 'The plan changed in another window. Read it again, then say yes.',
  },
  /**
   * MOMENT 6, WATCHING IT GET BUILT (F3 Task 11): the walk-through's words, and Rich's; ours
   * where neither has any, marked "ours".
   */
  building: {
    /**
     * F6b TASK 8: THE KIND OF CHANGE, ON A LAUNCHED APP (design §1, approved by Rich; the seven
     * fields' words his). An unknown field is ours (Words proposed): never its name.
     */
    kind: {
      straight: "Once you've tried it, this can go straight to your students.",
      look: (what: string) =>
        `This change needs a Manifest administrator's look before it reaches your students, because it changes ${what}.`,
      fields: {
        services: 'what it keeps',
        'auth.attributes': 'who it learns about',
        'egress.allow': 'what it can reach',
        resources: 'how much room it gets',
        'data.classification': 'how sensitive its data is',
        'ai.models': 'which AI it asks',
        blueprint: "what it's built on",
      } as Record<string, string>,
      unknown: 'something reviewed at launch',
      /** "a", "a and b", "a, b and c". */
      joined: (said: string[]) =>
        said.length <= 1
          ? (said[0] ?? '')
          : `${said.slice(0, -1).join(', ')} and ${said.at(-1)!}`,
    },
    /**
     * F6b TASK 9: A NEW DETAIL ABOUT THE PEOPLE WHO SIGN IN (design §1; Words proposed, ours until
     * Rich's word). S1: M1: only these four can reach a build; the platform refuses any other at the
     * commit. An unknown one is said generically, never by its name.
     */
    detail: {
      details: {
        givenName: 'their first name',
        sn: 'their last name',
        mail: 'their email',
        eduPersonAffiliation: 'whether they’re a student or staff',
      } as Record<string, string>,
      unknown: 'a new detail about the people who sign in',
      /** [Leave it out]'s change names it so when we could not read which. */
      theUnknown: 'the new detail about the people who sign in',
      needs: (what: string) =>
        `This change needs ${what} from UBC’s identity team, and they must agree to share it first. That may take several days.`,
      /**
       * F6b TASK 14 (FE-47), ours, for Rich: the press, never moment 8's *Ask for it* nor the
       * console's *Ask for a change* (D14.6). It sends it to the Manifest team, who send it on.
       */
      ask: 'Ask UBC’s identity team',
      asking: 'Sending it to the Manifest team…',
      couldntAsk:
        'We couldn’t send it to the Manifest team just now. Nothing has changed.',
      /**
       * MINORS m179, ours, for Rich: what else the draft would change, named on the card before it
       * is sent: a registered detail it stops asking for, and where people come back to.
       */
      alsoDrops: (what: string) =>
        `It also stops asking UBC’s identity team for ${what}.`,
      alsoMoves: 'It also changes where people come back to after they sign in or out.',
      /**
       * MINORS m177 (FE-60, contract 1.9.0), ours, for Rich: a request with the Manifest team or UBC
       * that does not ask for this detail (another one), with its days as F5b says them, and when
       * this one can be asked.
       */
      otherTeam: 'Another request is with the Manifest team',
      otherUbc: 'Another request is with UBC’s identity team',
      otherAfter: 'This one can be asked for once that’s answered.',
      /** D14.1: the draft asks for a detail the card did not name; nothing was sent. */
      somethingElse:
        'What it needs from UBC’s identity team has changed, so nothing was sent. Read it again, then ask.',
      /** The design's (§1). */
      agreed: 'UBC’s identity team agreed. We can carry on.',
      leaveOut: 'Leave it out',
      leavingOut: 'Starting that change…',
      couldntLeaveOut: 'We couldn’t start that change just now. Nothing has changed.',
      /** [Leave it out]'s change, its first words (Decision 10). */
      leaveOutChange: (what: string, title: string) =>
        `Leave ${what} out of ‘${title}’: UBC’s identity team hasn’t agreed to share it.`,
    },
    /** The five steps (Decision 5), each ticking on its own signal. */
    steps: {
      pages: 'Writing the pages',
      holds: 'Checking it holds together',
      build: 'Building it',
      draft: 'Putting it on your draft address',
      answers: 'Checking it answers',
    },
    /**
     * Rich (2026-09-28): the line under each step after the pages is ours, one per step. Under
     * the pages it is the lead's own.
     */
    stepLine: {
      /** Ours, approved with F4's plan. */
      holds: 'Checking that everything it needs is there.',
      build: 'Building it. This usually takes under a minute.',
      draft: 'Putting it on your draft address. Under a minute and a half.',
      answers: 'Opening it, and starting a sign-in, to check it answers.',
    },
    /** "Building it (second try)": the failures so far. Three tries, then it asks. */
    tries: (failures: number) =>
      failures >= 2 ? ' (third try)' : failures === 1 ? ' (second try)' : '',
    /** The state chip: one of the five states, named. */
    chip: {
      /** The design system's own example of a working label. */
      working: 'Working, a few minutes',
      paused: 'Paused, waiting for you',
      needsYou: 'Needs you',
      /** Rich (2026-09-28): stopped by them, and still, in the not-yet tone. */
      stopped: 'Stopped. Nothing is lost.',
      /** Ours: the round is done. */
      built: 'Built',
      /** Ours: every wait names its owner. */
      waitingOn: {
        platform: 'Waiting on Manifest',
        model: 'Waiting on the model we build with',
        admin: 'Waiting on a Manifest administrator',
        /** F6b Task 14 (D14.4), ours, for Rich: a new detail asked for, with each in turn. */
        team: 'Waiting on the Manifest team',
        ubc: 'Waiting on UBC’s identity team',
      },
    },
    /** Rich's (option A, 2026-09-28): only what is true; F6 adds email. */
    leave:
      'A few minutes. You can leave: it keeps going, and this page shows where it got to when you come back.',
    /** Never "It works" (FE-3). */
    startedAndAnswered: 'It started and answered.',
    /** A message of theirs waits for the lead. */
    gotIt: 'Got it, after this step.',
    /** Decision 4 (Rich: carry on, and say so), once a round. */
    fallback:
      "Our usual model can't be reached just now, so we're carrying on with a smaller one. It may take a few more tries.",
    /** Rich (2026-09-28): an app at high or above offered only the on-campus model is built with it; said once. */
    campus:
      "This app keeps personal information, so we're building it with a smaller model that runs at UBC. It may take a few more tries.",
    /**
     * Rich (2026-09-29, at his click): the platform withdrew the model we were using, and a new
     * session lists it again, so we carried on. It names no cause: the app's level rising, the
     * building setting and the capable model's level each withdraw one, and nothing says which
     * (the U1 adoption's review: ours, for Rich).
     */
    carried:
      'The model we were using was stopped part-way, then allowed again. We carried on.',
    /** Rich (2026-12-23): an app that uses AI, once it is built, where there is a larger model; once an app. */
    ownAi:
      "This app uses AI. Try it out, and if its answers aren't good enough, ask us for a larger model. It costs more to run.",
    whatChanged: 'What changed',
    exactChanges: 'The exact changes, for whoever you ask for help',
    exactWords: 'The exact words, for whoever you ask for help',
    draftAddress: 'Your draft address',
    /** Two facts, never one (TwoFacts): while a draft attempt fails. */
    facts: {
      serving: 'Serving right now',
      servingLastGood: 'The last version that worked',
      servingNothing: 'Nothing yet',
      attempt: 'The last attempt',
      /** The design system's word for an instance that failed (10-language.md). */
      attemptFailed: 'It never answered',
    },
    /** "$0.40 so far · $9.60 left this month", or either alone. */
    cost: (soFar: string | null, left: string | null) =>
      [
        soFar === null ? null : `${soFar} so far`,
        left === null ? null : `${left} left this month`,
      ]
        .filter((part) => part !== null)
        .join(' · '),
    stop: 'Stop',
    stopNote: 'Nothing is lost. Your draft address keeps whatever was last put there.',
    stopHere: 'Stop here',
    carryOn: 'Carry on',
    tryDifferent: 'Try a different way',
    tryAgain: 'Try again',
    /** One card for each thing a round needs of them. */
    needs: {
      tries: (step: 'build' | 'draft', servingBefore: boolean) =>
        `${
          step === 'build'
            ? "We couldn't get it to build after three tries."
            : /* ours: the walk-through's "the same three tries", for the draft */
              "We couldn't get it to answer on your draft address after three tries."
        } Nothing is broken: ${
          servingBefore
            ? 'your draft address still has the last version that worked.'
            : 'your draft address is still empty.'
        }`,
      checkpoint: (cap: string, monthLeft: string | null) =>
        `This piece of work has used what we allow in one go. Carry on? It can use up to ${cap} more${
          monthLeft === null ? '' : ` of the ${monthLeft} you have this month`
        }.`,
      /**
       * Rich's choice (2026-09-29, F4 sitting 5): the platform ended the session because the app's
       * data rose a level, or the platform withdrew our model for another reason it does not name
       * (FE-36's `models_withdrawn`, or a narrowing). Stop and ask first. No cause we cannot know
       * (the U1 adoption's review: ours, for Rich).
       */
      withdrawn:
        'The model we were using is no longer allowed to work on your app. Carry on continues with the on-campus model.',
      /** In their own time: the month resets at the first, 00:00 UTC. */
      month: (when: string) =>
        `Your AI allowance for this month is used up, part-way through. What's done is kept. It comes back at ${when}.`,
      conflict: 'Someone else changed the app while we worked. Nothing of yours is lost.',
      moves: 'This is taking longer than it should. Nothing is lost.',
      unreachable: {
        platform: "We can't reach Manifest just now. Nothing is lost.",
        model: "We can't reach the model we build with just now. Nothing is lost.",
      },
      /**
       * Rich (2026-12-30), word for word: only so many apps can be built at once. Kept by our server, which asks again
       * every few seconds. No place in the line is ever said.
       */
      line: "We're building a few other apps just now. Yours is in line, and will start by itself.",
      /** Rich (2026-12-30), word for word: no work can be begun at all just now. We go on trying until it can. */
      rooms:
        "We can't start work on your app just now. We'll keep trying, so there's nothing you need to do.",
      /** FE-32: `what` is the lead's own plain words. */
      cannot: (what: string) =>
        `We can't add ${what} yet: it needs a piece we can't install. Everything else is built.`,
      /** Ours, after Rich's for the plan: the model is not ours to switch on. */
      waitingOnAdmin: 'Building is waiting on a Manifest administrator. Nothing is lost.',
      /**
       * MINORS m140, ours, for Rich: the app's session offers none of the models we build with.
       * A1's sentence for the plan (`plan.noModel`), said of building: no administrator holds it.
       */
      noModel:
        "We can't build this app yet: none of the AI it may use is one we build with. That's Manifest's to put right, not yours. Nothing is lost.",
      /** Ours (FE-37): the draft answers, but signing in to it is refused on Manifest's side. */
      signInRefused:
        "It started and answered, but signing in to it is refused on Manifest's side. That's Manifest's to put right, not yours. Nothing is lost.",
      /** Ours: after Stop, under the chip, which already says it stopped and nothing is lost. */
      stopped: 'Your draft address keeps whatever was last put there.',
      /** Ours: our server restarted while it worked (Review Focus 3). */
      interrupted:
        'We were interrupted part-way through. Nothing is lost: carry on, and we pick up where we were.',
    },
    question: {
      /** A question the work cannot go past. */
      waiting: 'It is waiting, not failing.',
      /** Ours: a question with our default, which the work goes on with. */
      meanwhile: (fallback: string) => `Until you say: ${fallback}`,
      /** Ours: once built, the default we built with; a change is F4's moment 8. */
      wentWith: (fallback: string) => `We went with: ${fallback}`,
      answer: 'Answer',
      /** Ours: a secret the app needs. */
      secretHint: 'We set it where your app reads it, and never show it again.',
      /** The platform refuses a value under 6 characters (M1): said before it is sent. */
      secretShort: 'At least 6 characters.',
    },
    thread: {
      /** Ours: the two halves of layout C, named for a screen reader. */
      label: 'The conversation',
      /** Ours: their words from moment 3, at the top. */
      asked: 'What you asked for',
      /** Ours: whose words, never by colour alone. */
      you: 'You',
      /** Ours: a secret they gave, never echoed. */
      secretGiven: 'Given. We set it where your app reads it, and never show it.',
      /** An earlier round, folded: "Built and put on your draft address · 28 Sep, 9:12am". */
      built: (when: string) => `Built and put on your draft address · ${when}`,
      messageLabel: 'Add a message',
      /** The lead reads it at its next step. */
      messageHint: 'We read it at the next step.',
      send: 'Send',
    },
    /** Ours: quietly, while the page's stream reopens. */
    reconnecting: 'Reconnecting…',
    /** Ours: the other half of layout C. */
    workLabel: 'The work',
    /** Ours: Carry on just after Stop, while the stopped work finishes (409 CONVERSATION_BUSY). */
    busy: "We're still finishing what we were doing. Try again in a moment.",
    /** Ours: a press our server did not take. */
    couldntPress: "We couldn't do that just now. Nothing is lost.",
  },
  /**
   * MOMENT 7, SEEING IT (F4 Task 5): the walk-through's words, Rich's, and ours where neither has
   * any (the plan's *Words proposed for Rich*, approved with it), marked "ours".
   */
  preview: {
    /** The rail's project section (F5 Decision 2): six items, People and Agents after Going live. */
    rail: {
      overview: 'Overview',
      preview: 'Preview',
      conversations: 'Conversations',
      goingLive: 'Going live',
      /** F6b (design §2, §4): after Going live. */
      people: 'People',
      agents: 'Agents',
    },
    /** Ours: the switcher's name for a screen reader (SegmentedControl's preview says so). */
    switcherLabel: 'Which address you are looking at',
    tabs: {
      draft: 'Your draft',
      'trying-out': 'Trying out',
      students: 'For your students',
    },
    open: 'Open it in a new tab',
    draftIs:
      'Your draft is a practice copy. Everyone in it is pretend, and so is anything they post.',
    tryItAs: 'Try it as',
    who: { student: 'A student', instructor: 'An instructor' },
    /** The walk-through's "sign in as `student`, password `student`", as two labelled rows. */
    signInAs: 'Sign in as',
    password: 'Password',
    /**
     * Ours: each copy button is "Copy" to the eye, and "Copy a student's password" to a screen
     * reader: these are the words after "Copy".
     */
    copy: 'Copy',
    copyLogin: (who: string) => `${who.toLowerCase()}'s sign-in name`,
    copyPassword: (who: string) => `${who.toLowerCase()}'s password`,
    copied: 'Copied',
    /**
     * Ours (m117, under Rich's *"approve, change on sight"*): the browser refused the copy, or has
     * no clipboard here; the value stays on screen to select (a key is shown once).
     */
    copyRefused: "We couldn't copy it. Select it and copy it yourself.",
    /**
     * The laptop only (the pretend people are the laptop's IdP's, FE-3): corrected to what F4's
     * M4 measured, and approved by Rich at sitting 2's start ("Use it as written").
     */
    laptop:
      'On this laptop, Sign in takes you straight in as yourself. To try it as a student, use Sign out inside the app first, then sign in as the student.',
    /** Rich (2026-09-28): UBC's words, everywhere, the laptop included. Never a date, never "We asked…". */
    tryingOut:
      "Trying out uses UBC's real staging sign-in, so UBC's identity team registers it first. That takes some time, as several teams at UBC help make sure the app and its data are kept safe and secure. Meanwhile, your draft is ready to try now.",
    /** Waiting on someone, its owner named, still, with no number (Decision 4); gone once registered (F5b). */
    waitingOn: "Waiting on UBC's identity team",
    /**
     * F5b (D2; the design's *Words for Rich*): trying-out's registration is step 2 on Going live. `state`
     * is the step's, as part of the sentence ("with UBC's identity team, waiting 4 days"); null
     * when the records could not be read.
     */
    step: (state: string | null) =>
      state === null
        ? 'Registering it is the second of three steps on Going live.'
        : `Registering it is the second of three steps on Going live: ${state}.`,
    toGoingLive: 'Going live',
    students: 'Not live yet. This is the address your students will use.',
    notRight: 'Not right? Tell us what to change.',
    askForChange: 'Ask for a change',
    /** Opens the conversation whose round deployed the failed attempt (F4 Task 9). */
    whatWentWrong: 'What went wrong',
    /** The two facts (TwoFacts), for the chosen address. */
    facts: {
      serving: 'Serving right now',
      attempt: 'The last attempt',
      /** The walk-through's, for the draft. */
      nothingDraft: 'Nothing there yet. It appears when the first build is done.',
      /** Ours: anywhere else. */
      nothing: 'Nothing there yet.',
      same: "The same version. It's the one answering.",
      /** "Didn't start, 4 minutes ago. Nobody lost anything." (walk-through); `when` null when nothing dates it. */
      failed: (when: string | null) =>
        `Didn't start${when === null ? '' : `, ${when}`}. Nobody lost anything.`,
      underWay: 'Under way, started a moment ago.',
      /**
       * Contract 1.9.0 (A1): the version the live address reaches answered, then stopped while it served
       * (`Incident.cause` `exit` or `exit_stopped`): no attempt failed. Ours, for Rich (W4).
       */
      stopped: 'The same version. It answered, then stopped.',
    },
    /** How long ago, in their own time zone past a day. */
    ago: {
      moment: 'a moment ago',
      minute: 'a minute ago',
      minutes: (n: number) => `${n} minutes ago`,
      hour: 'an hour ago',
      hours: (n: number) => `${n} hours ago`,
      on: (when: string) => `on ${when}`,
    },
  },
  /**
   * THE APP'S OVERVIEW, ITS LANDING PAGE (F5 Task 5, Decisions 1 and 3). The band's words are
   * the walk-through's moment 10, with Rich's "may take several days"; the rows are the
   * Preview's tab names and F4's serving facts.
   */
  /**
   * F6, MOMENTS 16 AND 19 (Task 9): what happened, what needs them, and the history. *Words proposed
   * for Rich*, approved with the F6 plan, marked ✓; ours where the table has none, marked "ours"
   * (each named in sitting 5's entry for his word).
   */
  keeping: {
    lines: {
      wentLive: 'Went live', // ✓
      reachedStudents: 'A new version reached your students', // ✓
      changeFailed: "A change didn't go live. Your students kept the version before it.", // ✓
      signedOff: 'Signed off by a Manifest administrator', // ✓
      turnedDown: "A Manifest administrator didn't sign it off", // ✓
      dryRunPassed: 'The dry run signed someone in', // ✓
      dryRunFailed: "The dry run didn't sign anyone in", // ✓
      // ✓ M280: a test with everyone at once (Rich, 2026-10-16, manifest c3c25955; apostrophes curly).
      loadRehearsalKeptUp: 'The test with everyone at once kept up',
      loadRehearsalDidntKeepUp: 'The test with everyone at once didn’t keep up',
      // F5b sitting 3 (FE-46): the owner's send is to the Manifest team, who send it on to UBC or
      // hand it back. ✓ Rich, the F5b plan's (S0) "All three defaults" (2026-10-01 ~22:35 PDT).
      sentIdentity: 'The request was sent to the Manifest team', // ✓
      sentPrivacy: 'The privacy assessment was sent to the Manifest team', // ✓
      sentOnIdentity: "The Manifest team sent it on to UBC's identity team", // ✓
      sentOnPrivacy: "The Manifest team sent it on to UBC's Privacy Office", // ✓
      returnedIdentity: 'The Manifest team handed the request back', // ours, for Rich (F5b sitting 3)
      returnedPrivacy: 'The Manifest team handed the privacy assessment back', // ours, for Rich (F5b sitting 3)
      identityRegistered: "UBC's identity team registered it", // ✓
      identityChange: "UBC's identity team asked for a change", // ✓
      identityAnswered: "UBC's identity team answered", // ✓
      privacyApproved: "UBC's Privacy Office approved it", // ✓
      privacyAnswered: "UBC's Privacy Office answered", // ✓
      someone: 'Someone', // ✓ (sitting 3: a member we cannot name)
      added: (whom: string) => `${whom} was added`, // ✓
      addedBy: (who: string, whom: string) => `${who} added ${whom}`, // ours
      nowRole: (whom: string, role: 'owner' | 'collaborator') =>
        `${whom} is now ${role === 'owner' ? 'an owner' : 'a helper'}`, // ✓
      madeRole: (who: string, whom: string, role: 'owner' | 'collaborator') =>
        `${who} made ${whom} ${role === 'owner' ? 'an owner' : 'a helper'}`, // ours
      removed: (whom: string) => `${whom} was taken off it`, // ✓
      removedBy: (who: string, whom: string) => `${who} took ${whom} off it`, // ours
      switchedOff: 'Switched off', // ✓
      switchedOffBy: (who: string) => `${who} switched it off`, // ours
      switchedOn: 'Switched back on', // ✓
      switchedOnBy: (who: string) => `${who} switched it back on`, // ours
      renamed: (from: string) => `Renamed from ${from}`, // ✓
      renamedBy: (who: string, from: string) => `${who} renamed it from ${from}`, // ours
      unreachable: "Your students couldn't reach it", // ✓
      answering: (howLong: string) => `Answering again. It was down for ${howLong}.`, // ✓
      /**
       * W7 (Rich, manifest 8e04181): the platform stopped replacing a live member while the rest still
       * served. Copies, never machinery (C3); in the past, as a dated line stays true (the review's
       * Minor 2). Ours, for Rich.
       */
      oneShort:
        'One of its copies kept stopping, so we stopped starting it again. Your students could still reach it.',
      /**
       * A2's (i) (Rich, 2026-10-13 ~18:14: yes): the platform withdrew a model the app's own AI uses,
       * where, as the page names each address; the models never named. Ours, for Rich.
       */
      withdrawn: {
        narrowed: (where: string) =>
          `A model it uses ${where} is no longer allowed with the information it holds`,
        revoked: (where: string) =>
          `Its AI stopped working ${where}: the models it uses are no longer allowed with the information it holds`,
        where: {
          production: 'for your students',
          staging: 'on your trying-out address',
          sandbox: 'on your draft address',
        },
      },
      /**
       * The adoption note's question 10, Rich's words (2026-10-03, through `manifest-94`): a platform
       * administrator who is not a member, named as the platform names them in place of who did it
       * (*"Operator One, a Manifest administrator, switched it off"*); an act of theirs no other line
       * says; and the reason they gave, as they typed it, after the line.
       */
      administrator: (name: string) => `${name}, a Manifest administrator,`, // Rich's (Q10)
      workedOn: (who: string) => `${who} worked on it`, // Rich's (Q10)
      said: (line: string, reason: string) => `${line}, and said: ‘${reason}’`, // Rich's (Q10)
    },
    /** The needs-you band (design §2): each line names the app and the thing, with its button. */
    band: {
      label: 'What needs you', // ours: the band's name, for a screen reader
      question: (app: string) => `${app}: we have a question for you.`, // ✓
      open: 'Open it', // ✓
      down: (app: string, since: string) =>
        `${app}: your students can't reach it, since ${since}. We can see that, not why.`, // ✓
      downOwner: 'Starting it again usually fixes it.', // ✓
      downHelper: 'An owner can start it again.', // ✓
      /**
       * Contract 1.9.0 (FE-4's overlap): the platform is starting it again itself (a live member
       * stopped), so nobody is offered the press meanwhile. Ours, for Rich (W4).
       */
      downReplacing: "We're starting it again.",
      /**
       * Contract 1.9.0 (`manifest-coord3`'s decision under Rich's delegation, manifest 3a94028): the
       * platform tried to start it again and stopped, so never "usually fixes it". Ours, for Rich (W4).
       */
      downStopped: (app: string, since: string) =>
        `${app}: your students can't reach it, since ${since}. It kept stopping, so we stopped starting it again.`,
      downStoppedOwner: 'Give it to your agent, then start it again once it’s changed.',
      startAgain: 'Start it again', // ✓
      answering: (app: string, since: string, howLong: string) =>
        `${app}: answering again since ${since}. It was down for ${howLong}.`, // ✓
      whatHappened: 'What happened?', // ✓
      changeFailed: (app: string) =>
        `${app}: a change didn't go live. Nobody has lost anything: your students still have the version from before.`, // ✓
      giveIt: 'Give this to your agent', // ✓
      goingLive: (app: string) =>
        `${app}: something on its way to your students needs you.`, // ✓
      goingLiveButton: 'Going live', // ✓
      /** F6b Task 12 (design §4): their agent's question, answered on *Agents*. */
      /** m132, Rich's words for m129 (2026-10-03): whose agent, to the one reading. */
      agent: (app: string, whose: Whose) =>
        `${app}: ${whose === 'yours' ? 'your agent' : whose.name === null ? 'an agent' : `${whose.name}'s agent`} is asking something.`,
      /** m109, Rich's words (2026-10-03): a helper's, who cannot answer it; no button. */
      agentHelper: (app: string) => `${app}: an agent is waiting for an owner's answer.`,
      agents: 'Agents',
    },
    since: {
      title: 'Since you were last here', // ✓ (the design)
      everything: 'Everything', // ✓ (the design)
    },
    history: {
      title: 'Everything that happened', // ✓
      from: (day: string) => `From ${day}.`, // ✓
      gap: (from: string, to: string) => `We weren't watching between ${from} and ${to}.`, // ✓
      /** Ours (the review of m73, M8): a gap inside one minute, never "between 9:00am and 9:00am". */
      moment: (when: string) => `We weren't watching for a moment, around ${when}.`,
      cantReach: "We can't reach Manifest just now. Nothing of yours has changed.", // ✓ (the design)
      retry: 'Try again', // ours
      empty: 'Nothing has happened yet.', // ours
    },
    how: {
      title: 'How we keep watch', // ✓
      body: (app: string) =>
        `Once a minute, we check that your students can reach ${app}. If they can't, twice in a row, we email its owners and offer to start it again. We can't see why it stopped, we can't tell when it answers but gets things wrong, and we only watch while we're running ourselves.`, // ✓
    },
    card: {
      switchedOff: (day: string) => `Switched off, ${day}`, // ✓ (the design)
      unreachable: (since: string) => `Your students can't reach it, since ${since}`, // ✓ (the design)
    },
    /**
     * F6 TASK 10, *START IT AGAIN* (moment 19, design §4): the version the students' address was
     * serving, put back up from the person's own session, with moment 14's second sign-in.
     */
    startAgain: {
      stationsLabel: 'Starting it again', // ✓ (F5's stations, named)
      nobodyLost:
        "Nobody has lost anything: your students' address keeps what it has until this answers.", // ✓
      landed: "It's answering again.", // ✓
      /**
       * ✓ RELEASE_NOT_STAGED: trying-out has moved on, and the live address takes only what it
       * serves. `newer` and `older` are "30 September, 10:40am"; null when undated (ours).
       */
      newer: (newer: string | null, older: string | null) =>
        `Your trying-out address has a newer version${newer === null ? '' : `, from ${newer}`}. Start that one instead, or put ${older === null ? 'the one your students had' : `the version from ${older}`} back on trying-out first?`,
      startNewer: 'Start the newer one', // ✓
      /** ✓ `day` is "18 September"; null when undated (ours). */
      putBack: (day: string | null) =>
        day === null ? 'Put theirs back first' : `Put ${day}'s back first`,
      unsureLong: "We stopped waiting, and couldn't see how it ended.", // ours (F5's M1)
      gate: "It can't go to your students yet. Going live shows what it needs.", // ours
    },
    /** F6 Task 10, *What happened?*: the conversation's title (our server's OUTAGE_FIX_WORDS). */
    whatHappened: {
      fixTitle: "Your students couldn't reach it", // ✓
    },
    /**
     * F6 TASK 11, END OF TERM (moment 20, design §5): switching it off, back on, *Start it for
     * your students*, and deleting an app that never went live. An owner's alone.
     */
    switching: {
      title: 'Switching it off', // ✓
      off: 'Switch it off', // ✓
      confirmOff:
        "Your students' address will show 'This app has been switched off by its owner.' Everything is kept: its code, what students wrote, its settings. Switch it back on whenever you like.", // ✓
      keepRunning: 'Keep it running', // ✓
      untidy:
        "It's switched off, but we didn't finish tidying up. Nothing is lost, and we'll finish by ourselves.", // ✓
      backOn: 'Switch it back on', // ✓
      back: "It's back, but not running yet.", // ✓
      students: 'Start it for your students', // ✓
      /** ✓ Said of the button beside it: "[Start it for your students] puts the version…" */
      studentsWhat: (button: string) =>
        `${button} puts the version from last term back, with everything they wrote.`,
      backDraft: "It's back. Your draft starts again the next time we work on it.", // ✓
      delete: 'Delete it', // ✓
      confirmDelete:
        "Everything goes: its code, its addresses, what anyone wrote in it. This can't be undone. Its name becomes free.", // ✓
      deleteForGood: 'Delete it for good', // ✓
      keepIt: 'Keep it', // ours: the confirming step's way back
      /** Ours: a delete whose teardown did not finish, twice: archived, partly gone (the review's I2). */
      deleteUnfinished:
        "It's switched off, and we didn't finish deleting it. Delete it for good again to finish.",
      liveKept:
        "Apps that have been live are kept, because UBC's rules decide when students' data is removed.", // ✓
      liveKeptMore:
        'Switch it off, and a Manifest administrator removes it when the rules allow.', // ✓ (FE-45)
    },
  },
  overview: {
    /**
     * F6b TASK 10: WAITING TO REACH YOUR STUDENTS (moment 17; the design's §1, approved by Rich).
     * `when` is "18 September, 3:12pm" or "today, 3:12pm" (moment 9's), null when undated (ours).
     */
    newVersion: {
      title: 'Waiting to reach your students',
      /** Ours where a day cannot be read (minors m103): never newer or earlier, which we cannot know. */
      facts: (trying: string | null, students: string | null) =>
        trying === null && students === null
          ? 'Your trying-out address has a different version from the one your students have.'
          : `${trying === null ? 'A different version' : `The version from ${trying}`} is on your trying-out address. Your students have ${students === null ? 'a different one' : `the version from ${students}`}.`,
      button: 'Let your students have this version',
      helper: 'An owner lets your students have it.',
      landed: (when: string | null) =>
        when === null
          ? 'Your students have this version now.'
          : `Your students have the version from ${when}.`,
      still: (when: string | null) =>
        when === null
          ? 'Your students still have the version they had.'
          : `Your students still have the version from ${when}.`,
      /** Ours (the review's M5): the press after a launch, where F5's speak of going live. */
      changed:
        'The version on your trying-out address changed a moment ago. Let your students have the new one?',
      unsureLong:
        'We stopped waiting, and couldn’t see how it ended. Your students’ address shows which version they have.',
      stationsLabel: 'Letting your students have it',
      /**
       * Ours: another item unmet, each said here (after a launch, Going live says only that it is
       * live: the review's I2); UBC's two in our words, the rest in F5's row words.
       */
      unmet: 'Before your students can have it, this needs doing first.',
      clocks: {
        'iam-registration': "UBC's identity team registers what this version asks for.",
        'privacy-assessment': "UBC's Privacy Office approves its privacy assessment.",
      } as Record<string, string>,
    },
    /** Ours: the address rows' name, for a screen reader: no count, since fewer may be drawn (m1). */
    addresses: 'Its addresses',
    band: {
      title: 'Before your students can use it.',
      /** F5b (D2): the design's *Words for Rich*. */
      body: 'Three things other people answer, one after another, and each may take several days. Going live shows where each one is.',
      button: 'Going live',
      /** F5b: while step 1 has nothing on file. */
      start: 'Start them',
    },
    /**
     * MOMENT 15, THE HAND-OVER (F5 Task 9, Decision 12): Rich's words, then the agreed plan's two
     * rows as written. No model.
     */
    students: {
      /** ✓ */
      signIn: 'Students sign in with their CWL.',
      /** ✓ In its place, when the plan says they need not. */
      noSignIn: "Students don't need to sign in.",
      /** ✓ The message's first part; the plan's *What students see* follows it. */
      message: (name: string, address: string, signsIn: boolean) =>
        `${name} is here: ${address}.${signsIn ? ' Sign in with your CWL.' : ''}`,
      /** Ours: the field's label, and what it is for. */
      messageLabel: 'A message to send them',
      messageHint:
        'For Canvas or an email. Change it as you like: nothing here is saved.',
      /** ✓ The honest line's first part (FE-20); the plan's *Who gets in* follows it. */
      honest: 'Anyone with a CWL can sign in, not only your class.',
      /** Ours: whose value each Copy copies, for a screen reader. */
      copyAddress: 'the address',
      copyMessage: 'the message',
    },
  },
  /**
   * GOING LIVE, MOMENTS 10 AND 11 (F5 Task 6). The walk-through's words and those Rich approved
   * with the plan (✓ in its *Words proposed for Rich*); ours where neither has any, marked "ours".
   * The clocks may take several days, never weeks (Rich, 2026-09-29), and nothing on the page is
   * a stopgap: no email, and no action a card cannot honour.
   */
  goingLive: {
    title: 'Letting your students in',
    /** F5b (D2): the three are answered one after another (the design's *Words for Rich*). */
    lead: 'Going live isn’t a button. Most of it takes minutes, but three things are answered by other people, one after another, and each may take several days. That’s why this page exists from day one.',
    /** ✓ `when` is "18 September, 3:12pm" or "today, 3:12pm"; null when its date cannot be read (ours). */
    version: (when: string | null) =>
      when === null
        ? 'What goes live is the version on your trying-out address.'
        : `What goes live is the version on your trying-out address: the one from ${when}.`,
    noVersion:
      'Nothing is on your trying-out address yet. What goes live is what’s there.',
    toTryingOut: 'Trying out',
    /**
     * F5b, THE THREE STEPS IN UBC'S ORDER (D2; the design's §1 and *Words for Rich*, the plan's *Words
     * proposed for Rich*): the privacy assessment, then the trying-out address's registration, then
     * the students' address's. Each is sent to the Manifest team, who send it on to UBC (D3). F5's
     * clock words that still hold are here too, unchanged.
     */
    steps: {
      /** Ours: the list, named for a screen reader. */
      label: 'Three things other people answer, one after another',
      assessment: {
        title: 'A privacy assessment',
        body: 'Your app keeps what students write, so UBC’s Privacy Office looks at it first.',
        /** Said since there is something to start (FE-46, Decision 3). */
        yours: 'We fill in what Manifest knows; you answer the rest.',
        with: 'With UBC’s Privacy Office',
        whose: 'UBC’s Privacy Office',
        done: (day: string | null) => (day === null ? 'Approved' : `Approved ${day}`),
        /** (FE-46) With the Manifest team, and where it goes next. */
        onward: 'They send it on to UBC’s Privacy Office.',
      },
      staging: {
        title: 'Registering your trying-out address',
        body: 'Before anyone can sign in on your trying-out address, UBC’s identity team registers it.',
        with: 'With UBC’s identity team',
        whose: 'UBC’s identity team',
        done: (day: string | null) => (day === null ? 'Registered' : `Registered ${day}`),
        onward: 'They send it on to UBC’s identity team.',
      },
      production: {
        title: 'Registering your students’ address',
        body: 'Before your students can sign in, UBC’s identity team registers the live address too.',
        with: 'With UBC’s identity team',
        whose: 'UBC’s identity team',
        done: (day: string | null) => (day === null ? 'Registered' : `Registered ${day}`),
        onward: 'They send it on to UBC’s identity team.',
      },
      /**
       * A later step with nothing on file: what it waits for, the nearest step before it not done
       * (the review's I1: never one already done).
       */
      waitsFor: {
        assessment: 'Next, once the Privacy Office has approved the assessment.',
        staging: 'Next, once your trying-out address is registered.',
      },
      /** Owners, in words (the plan's). */
      owners: {
        you: 'you',
        team: 'the Manifest team',
      },
      notStarted: 'Not started',
      duration: 'May take several days',
      /** The day it went to UBC: "since 7 October". */
      since: (day: string) => `since ${day}`,
      /** (FE-46) The day it went to the Manifest team: "sent 5 October". */
      sent: (day: string) => `sent ${day}`,
      /** A record in a state we do not know: when an administrator wrote it. */
      recorded: (day: string) => `recorded ${day}`,
      /** Ours for none and one; "waiting 12 days" ✓. */
      waiting: (days: number) =>
        days <= 0
          ? 'waiting since today'
          : days === 1
            ? 'waiting 1 day'
            : `waiting ${days} days`,
      withTeam: 'With the Manifest team',
      /** Rich, 2026-09-30: a change on file with UBC (`change_requested` from `active`). */
      changeAsked: (day: string | null) =>
        day === null ? 'A change' : `A change, recorded ${day}`,
      /** UBC came back with questions (`change_requested` from `submitted`). */
      asked: 'UBC’s identity team asked about it.',
      askedNote: 'The Manifest team will be in touch with what they asked.',
      /** The assessment sent back (`draft` again, its day sent kept). */
      sentBack: 'The Privacy Office sent it back.',
      sentBackNote: 'The Manifest team will be in touch about why.',
      /** (S3, FE-46 (i)) Handed back by the Manifest team, unsubmitted. Ours, for Rich. */
      handedBack: 'The Manifest team handed it back.',
      handedBackNote: 'They’ll be in touch about why.',
      runOut: {
        said: 'Its registration has run out.',
        /** Theirs to send again. */
        again: 'Check it again and send it.',
      },
      /** Nothing on file, and theirs to start. */
      nothingStarted: 'Nothing started.',
      /** Drafted, not sent. */
      ready: 'Ready for you to check and send.',
      readyChip: 'Ready for you',
      /**
       * F5b TASK 9 (I1 (a), Rich's (a), 2026-10-09), **ours, for Rich**: UBC's registration in force
       * no longer covers what goes live, and nothing is asked. What goes live is the version on
       * trying-out, never "the newest" (F5's S3 said *"The newest version needs it changed."*).
       */
      needsChange: 'The version on your trying-out address needs it changed.',
      /** F5b Task 9, **ours, for Rich**: I1 (a)'s card; its [Start] drafts the change. */
      startChange: 'Start the change, check it, then send it to the Manifest team.',
      /**
       * F5b Task 9 (D9.1, the platform's F16(b)), **ours, for Rich**: done, and a change to it in
       * flight, which no first launch waits for: where the change is, on the step's line.
       */
      changeWith: (whose: string) => `A change is with ${whose}.`,
      changeQuestions: 'UBC’s identity team asked about a change.',
      nothingNeeded: 'Nothing more needed.',
      done: 'Done',
      /** (S1: M2) An app that signs nobody in. */
      notNeeded: 'Not needed',
      notNeededSaid: 'Not needed: it doesn’t sign anyone in.',
      cantTell: 'We can’t tell right now',
      /**
       * Ours: a step's state inside another page's sentence (*Trying out*'s line): "with UBC's
       * identity team, waiting 4 days".
       */
      phrase: {
        notStarted: 'not started yet',
        with: (whose: string, waited: string | null) =>
          waited === null ? `with ${whose}` : `with ${whose}, ${waited}`,
        done: 'done',
        notNeeded: 'not needed',
        yours: 'waiting for you',
        cantTell: 'we can’t tell where it is right now',
      },
    },
    /**
     * F5b TASK 6: THE ASSESSMENT'S CARD (the design's §2 and *Words for Rich*, approved with the
     * plan), and **ours, for Rich**, where FE-46 as it landed asks words of us: every gap is answered
     * before it is sent (Rich's FE-46 (ii)), so a gap our agent could not answer is the person's to
     * fill, never *"Only the Privacy Office can answer this one"*; a draft that fails to start; and
     * each gap asked in our words, by its id (the design's FE-9 rule, now that gaps have ids).
     */
    assessment: {
      start: 'Start',
      drafting: 'Filling in what Manifest knows…',
      /** Ours, for Rich. */
      couldntStart: 'We couldn’t start it just now. Nothing is lost.',
      filledIn: 'We’ve filled in what Manifest knows.',
      whatFilledIn: 'What Manifest filled in',
      onlyYou: 'Only you can answer these.',
      suggesting: 'Reading your app’s plan to suggest answers…',
      couldntSuggest:
        'We couldn’t suggest answers just now. You can write them yourself, or try again.',
      /**
       * MINORS m154, ours, for Rich: a spent month, as the plan says it (whose, and when it resets,
       * in their own time); the amount when our server could say it.
       */
      monthSpent: (amount: string | null, when: string) =>
        `You’ve used your ${amount === null ? '' : `${amount} `}AI allowance for this month, so we can’t suggest answers until it resets at ${when}. You can write them yourself meanwhile.`,
      /** MINORS m154, ours, for Rich: A1's sentence for the plan, said of suggesting answers. */
      noModel:
        'We can’t suggest answers for this app: none of the AI it may use is one we write with. That’s Manifest’s to put right, not yours. You can write them yourself.',
      tryAgain: 'Try again',
      suggested:
        'Suggested from your app’s plan and what it’s built from. Check it, and change anything that isn’t right.',
      /** Ours, for Rich (FE-46 (ii): in place of the design's "Only the Privacy Office can answer this one."). */
      noSuggestion:
        'We couldn’t suggest an answer to this one from your app. Say what you know.',
      /** Ours, for Rich (FE-46 (ii)). */
      everyQuestion:
        'Every question needs an answer before it’s sent. “Not decided yet” is an answer.',
      send: 'Send it to the Manifest team',
      /** MINORS m185: one act, one working word, as the new detail's card says it. */
      sending: 'Sending it to the Manifest team…',
      couldntSend:
        'We couldn’t send it just now. Nothing is lost: your answers are kept.',
      draftedAgain:
        'It was drafted again a moment ago. Here it is: check it, then send it.',
      whatYouSent: 'What you sent',
      /**
       * Ours, for Rich: each gap the platform names, asked in plain words (its ids, FE-46 Task 4:
       * stable across drafts). A gap we do not know is asked in the platform's own sentence.
       */
      gaps: {
        'collected.app-data': 'What does your app keep about the people who use it?',
        'stored.staging-cover':
          'Does this assessment cover people trying your app before your students do?',
        'flows.classification': 'How sensitive is what your app keeps?',
        'flows.unknown-model': 'Where does the AI your app uses send what it’s given?',
        'retention.removal':
          'How does your app remove what it keeps once it’s been kept long enough?',
        'retention.declare': 'How long does your app need to keep what it stores?',
        'retention.disposal':
          'What should happen to what your app keeps when you retire it?',
        'accountable.platform-contact':
          'Who at UBC answers for Manifest, the service your app runs on?',
        'accountable.breach':
          'If what your app keeps were ever exposed, who answers for it, and how are people told?',
        'hosting.production': 'Where will UBC host your app for your students?',
        'hosting.offshore-ai':
          'May what your app keeps reach an AI service outside Canada?',
        'hosting.repository':
          'May the names of the people who change your app be kept outside Canada?',
      },
    },
    /**
     * F5b TASK 7: THE REGISTRATIONS' CARDS (the design's §2, *Words for Rich*, approved with the plan),
     * and **ours, for Rich**, where it asks words of us: a registration's send that fails (it keeps
     * no answers), and an attribute we have no words for. *[Start]*, its working words, the send and
     * *"drafted again"* are the assessment's.
     */
    registration: {
      whatItAsks: 'What it asks UBC for',
      /** Each attribute the platform names, in our words, keyed on its name (Decision 14). */
      attributes: {
        ubcEduCwlPuid:
          'a number that tells each person apart, so the app knows them when they come back',
        mail: 'their email address',
        givenName: 'their first name',
        sn: 'their last name',
        eduPersonAffiliation: 'whether they’re a student, faculty or staff',
        eduPersonPrincipalName: 'their CWL name, to match them with another UBC system',
        uid: 'their CWL name, to match them with another UBC system',
      },
      /** Ours, for Rich: an attribute nothing reads whose name we have no words for. */
      something: 'one more thing about each person',
      /** `it` is an attribute in our words: "their last name". */
      unused: (it: string) =>
        `Your app asks UBC for ${it}, but nothing in it uses it. UBC’s identity team will ask why.`,
      /**
       * MINORS m168, ours, for Rich: Manifest read only part of the app (`usedAtTruncated`), so
       * nothing found is said as that, never as fact; what they can do is keep it (the review's
       * Minor 7: they cannot read the code).
       */
      unusedPartly: (it: string) =>
        `Your app asks UBC for ${it}, but we found nothing that uses it in the part of your app we could read. If you’re not sure, leave it in. UBC’s identity team will ask why it’s needed.`,
      takeOut: 'Take it out',
      /** [Take it out]'s change, in their name (the design's §2). */
      takeOutWords: (it: string) =>
        `Stop asking UBC for ${it}: nothing in the app uses it.`,
      takingOut: 'Opening a conversation',
      couldntTakeOut: 'We couldn’t open that conversation just now. Nothing is lost.',
      /** Ours, for Rich: the assessment's "…your answers are kept." has no answers here. */
      couldntSend: 'We couldn’t send it just now. Nothing is lost.',
      /**
       * Ours, for Rich (the review's I1): a refusal the page answers by reading again, said while the
       * reading still stands as it was, so a press never does nothing, silently.
       */
      refused: {
        /** LAUNCH_PIA_NOT_APPROVED: approved, with no number recorded. */
        piaNumber:
          'It can’t be sent until the Manifest team records the number the Privacy Office gave the assessment.',
        /** LAUNCH_STAGING_NOT_REGISTERED. */
        tryingOutFirst: 'It can’t be sent until your trying-out address is registered.',
        /** LAUNCH_NOT_CWL from a draft: the newest version signs nobody in. */
        notCwl:
          'Your app’s newest version doesn’t sign anyone in, so there’s nothing to register.',
        /** LAUNCH_CHANGE_EMPTY (FE-47). */
        asksNothingNew:
          'It asks UBC for exactly what they registered already, so there’s nothing to send.',
        /** LAUNCH_RECORD_SUBMITTED, LAUNCH_TRANSITION_INVALID, LAUNCH_DRAFT_REQUIRED. */
        moved: 'This changed a moment ago, somewhere else, so nothing was sent.',
      },
      /**
       * F5b TASK 9 (the review's I1), **ours, for Rich**: a change to the students' registration
       * that asks UBC for nothing new (drawn so, or refused `LAUNCH_CHANGE_EMPTY` or
       * `LAUNCH_NOT_CWL`) while trying-out's version asks more: the way out, before *Trying out*.
       */
      nothingNew:
        'Your newest version needs nothing more from UBC’s identity team: put it on your trying-out address.',
      whatYouSent: 'What you sent',
    },
    /** F5b Task 7: a draft that no longer says what would be sent, told by structure (Decision 12). */
    stale: {
      changed: 'Your app has changed since this was drafted.',
      beforeApproval: 'Drafted before the assessment was approved.',
      nothingOnTryingOut:
        'Put a version on your trying-out address first: this is drawn from it.',
      draftAgain: 'Draft it again',
    },
    shortJobs: {
      title: 'Short jobs, for the end',
      lead: 'minutes each, and not worth doing early',
    },
    /** Ours: each row's state, in a word. Five states only. */
    state: {
      working: 'Working',
      waiting: 'Waiting on someone',
      attention: 'Needs you',
      steady: 'Done',
      notyet: 'Not yet',
    },
    /** Owners, in words (the walk-through's), and ours for Decision 7's. */
    owners: {
      forYou: 'done for you',
      admin: 'a Manifest administrator',
      nobody: 'nobody yet',
      team: 'the Manifest team',
      /** Ours: a sign-off refused; what follows is theirs to start (Task 8). */
      you: 'you',
      /** ✓ The dry run's (the walk-through's table, moment 12). */
      youStart: 'you start it; minutes',
      /** ✓ M280: a test with everyone at once (Rich, 2026-10-16, manifest `c3c25955`). */
      youAboutTen: 'you, about ten minutes',
    },
    /** Each row: a name (ours) and a sentence per state (the walk-through's, and S1's). */
    rows: {
      /** S1: M3: rehearsal, scans and admin-approval with nothing on trying-out. */
      once: 'Once a version is on your trying-out address.',
      /** Ours: an item Manifest does not track yet (`not_built`). */
      notTracked: 'Manifest doesn’t check this one yet.',
      /** (S6) Ours: not built, and blocking: it holds the launch until Manifest can do it. */
      notBuiltBlocks:
        'Manifest can’t do this one yet, and your app can’t go live until it can. It comes in a later Manifest release.',
      scans: {
        name: 'A check for security problems',
        met: 'Checked for security problems. Nothing needs fixing, and we check again on every build.',
        /** Decision 7, accepted by Rich: no [Fix it] until FE-32 lands. */
        unmet:
          'Something it’s built on has a known security problem. Keeping what apps are built on up to date is the Manifest team’s job.',
      },
      rehearsal: {
        name: 'A dry run on the live setup',
        /** ✓ The walk-through's sentence: theirs to start (FE-42 (a); Rich: "Build it now"). */
        yours:
          'We put it up with nobody watching, check it answers and signs someone in, then take it down.',
        met: 'Done. It answered and signed someone in on the live setup.',
      },
      /**
       * ✓ M280: a test with everyone at once, the platform's load rehearsal (Rich approved the words, 2026-10-16, manifest
       * `c3c25955`; apostrophes curly, `manifest-coord5`'s ruling 1): a version there, theirs to start; and passed.
       */
      loadRehearsal: {
        name: 'A test with everyone at once',
        yours:
          'We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it until it ends.',
        met: 'Done. It kept up with your whole class arriving together.',
      },
      approval: {
        name: 'A Manifest administrator’s sign-off',
        /**
         * F5b (the design's §3): undecided, and theirs to ask. F5's "Manifest doesn't tell them yet that
         * it's waiting." goes: an ask is in the administrators' queue, and the Manifest team is emailed (D5).
         */
        unmet:
          'A Manifest administrator looks at what it keeps, who it lets in and what it can reach, then signs it off, so nobody’s app reaches students with something it shouldn’t have.',
        /** Ours: met, and the approval could not be read to name who and when. */
        met: 'Signed off by a Manifest administrator.',
        /** ✓ `day` is "23 September"; null when it cannot be read. */
        signedOff: (name: string, day: string | null) =>
          day === null ? `Signed off by ${name}.` : `Signed off by ${name}, ${day}.`,
        /** ✓ Met with nobody's decision: nothing sensitive to sign off. */
        nothingNeeded: 'Nothing in this version needs a sign-off.',
        /** ✓ Their reason as the administrator wrote it; none kept, ours. */
        rejected: (reason: string | null) =>
          reason === null
            ? 'Not signed off. A new version is needed, and it’s looked at afresh.'
            : `Not signed off: ‘${reason}’ A new version is needed, and it’s looked at afresh.`,
        /**
         * Ours: signed off, then rebuilt, so the approval no longer covers what would go live and
         * the checklist counts it unmet (never "Signed off" while it is).
         */
        again:
          'It has changed since it was signed off, so a Manifest administrator looks at it afresh.',
        /** F5b (the design's §3): asked, and nobody has decided. */
        asked: 'A Manifest administrator looks at this next.',
        /**
         * F5b: "asked 21 September · waiting 2 days", the wait in Vancouver days; the day alone when no
         * clock is given. Who asked is not read back (nothing reads a request), so *asked*, not *you asked*.
         */
        when: (day: string, waited: string | null) =>
          waited === null ? `asked ${day}` : `asked ${day} · ${waited}`,
        /** F5b (D7; the design's *Words for Rich*): the press, and the note it opens in place. */
        ask: 'Ask a Manifest administrator to sign this off',
        note: 'Anything they should know?',
        noteHint:
          'For example, the day your students need it. Only Manifest administrators see it.',
        askThem: 'Ask them',
        notNow: 'Not now',
        /** F5b (the plan's *Words proposed for Rich*): working, and failed. */
        asking: 'Asking',
        couldntAsk: 'We couldn’t ask just now. Nothing is lost.',
        /** F5b: RELEASE_NOT_STAGED, F5's S5 pattern. */
        changed:
          'The version on your trying-out address changed a moment ago. Ask about the new one?',
        /** Ours: the approval could not be read. */
        cantTell: 'We can’t tell right now whether it’s been signed off.',
        /** ✓ Starts a change seeded with their reason (Decision 9). */
        talk: 'Talk it through',
        /** Ours: the press, working. */
        talking: 'Opening a conversation',
        /** Ours: the token or our server said no; nothing was kept. */
        couldntTalk: 'We couldn’t open that conversation just now. Nothing is lost.',
        /**
         * The change's words (Words proposed for Rich): ours, then their reason, cut at a word to
         * the change's limit (`talkWords`); none kept, ours alone.
         */
        change: (reason: string | null) =>
          reason === null
            ? 'A Manifest administrator didn’t sign it off.'
            : `A Manifest administrator didn’t sign it off, and said: ‘${reason}’`,
      },
      domain: {
        name: 'Its address',
        met: (hostname: string | null) =>
          hostname === null
            ? 'Its address is yours for good.'
            : `Its address is ${hostname}, yours for good.`,
        /** Ours: never seen on the laptop. */
        unmet: 'Its address isn’t settled yet.',
      },
      codeReview: {
        name: 'A review of the code',
        notYet:
          'Nobody reviews the code itself yet. What keeps it safe is how it runs: it can only reach what it asks for, and only its own data.',
        /** Ours: a reviewer the platform does not have yet. */
        met: 'Its code has been reviewed.',
      },
      /** An id the platform adds tomorrow (spec D23.8): shown, never hidden. */
      unknown: {
        name: (title: string) => `Something new on the list: ${title}`,
        met: 'Done.',
        unmet: 'Not done yet.',
      },
    },
    /**
     * Decision 2: after launch the page stays, says so, and points at the Overview (ours). That it
     * is live is a fact; that it works is not ours to say without reading it (never "It works").
     */
    live: 'It’s live.',
    toOverview: 'Go to the Overview',
    /**
     * MOMENT 14, PUTTING IT LIVE (F5 Task 10, Decision 10): the walk-through's words (✓ in the
     * plan's *Words proposed for Rich*), and ours where neither has any, marked "ours".
     */
    letIn: {
      button: 'Let your students in',
      /**
       * ✓ "The version from 18 September goes to <address>. Your trying-out address stays as it
       * is.": `when` is "18 September, 3:12pm" or "today, 3:12pm"; null when undated (ours). The
       * address sits between the two parts, in mono.
       */
      goes: (when: string | null): [string, string] => [
        when === null
          ? 'The version on your trying-out address goes to '
          : `The version from ${when} goes to `,
        '. Your trying-out address stays as it is.',
      ],
      /** ✓ Back from the step-up: the same button, in the same place. */
      again: 'You’re signed in again.',
      /** ✓ The step-up card's rule, the one sentence the card on trying-out leaves out. */
      stepUpRule:
        'We ask this before anything that reaches your students, changes who can work on your app, or switches it off.',
      /** Ours: the stations, as a list, named for a screen reader. */
      stationsLabel: 'Letting your students in',
      /** ✓ "Reading responses is live.": the moment the product is for. */
      landed: (name: string) => `${name} is live.`,
      /** ✓ Ours (the plan's words): to the Overview, which leads with For your students. */
      tellThem: 'See what to tell your students',
      /** ✓ RELEASE_NOT_STAGED: trying-out's version changed between the reading and the press. */
      changed:
        'The version on your trying-out address changed a moment ago. Go live with the new one?',
      /** ✓ Its start never answered: only when the platform answered so (M1). */
      nothingReached:
        'Nothing reached your students. The address shows nothing yet, not a broken app.',
      /** Ours: the facts' heading, as trying-out's has its own. */
      address: 'Your students’ address',
      /** Ours: the gate refused it (a race: the button shows only when ready). */
      gate: 'It can’t go live yet: something on the list changed a moment ago.',
      /** Ours: beside a row that changed since the page last read it (never colour alone). */
      changedRow: 'Changed a moment ago',
      /** Ours (M1): five minutes more with no end read, we stop reading, and say so. */
      unsureLong:
        'We stopped waiting, and couldn’t see how it ended. The Overview shows whether it’s live.',
      /** Ours: the fix conversation's title (our server's LIVE_FIX_WORDS). */
      fixTitle: "It didn't start on the live address",
    },
    /**
     * MOMENT 12, THE DRY RUN PRESSED (F5 Task 7, Decision 8): the walk-through's words and the
     * plan's (*Words proposed for Rich*, ✓), and ours where neither has any, marked (S6).
     */
    dryRun: {
      button: 'Run the dry run',
      /**
       * ✓ While it runs. The plan's "About a minute and a half." is left out (S6): measured, it
       * takes seconds (S1: M4).
       */
      running: 'Putting it up with nobody watching, signing someone in, taking it down.',
      /** ✓ Measured true (S1: M4): it carries on when its caller goes. */
      leave: 'You can leave: it carries on.',
      /** ✓ It signed nobody in: one sentence for every failure, none measured (S1: M4). */
      failed: 'It didn’t sign anyone in on the live setup.',
      /** ✓ */
      fixIt: 'Fix it',
      /** ✓ REHEARSAL_DEPLOY_FAILED: its start never answered. */
      didntStart: 'It didn’t start on the live setup.',
      /** ✓ Our deadline, not its answer (Review Focus 3). */
      unsure:
        'We stopped waiting, but it may still finish. This row updates when it does.',
      /** (S6) Ours: our deadline, and five minutes of reads without the row moving. */
      unsureLong: 'We couldn’t see how it ended. You can run it again.',
      /** (S6) Ours: one already running for this app (the platform's 5b: 409 REHEARSAL_RUNNING). */
      elsewhere:
        'A dry run is already running for this app. This row updates when it ends.',
      /** (S6) Ours: the platform's 5b take-down refused (REHEARSAL_TEARDOWN_FAILED, 500). */
      teardown: 'It ran, but didn’t finish taking itself down. Run it again.',
      /**
       * ✓ M281: a test with everyone at once holds trying-out (409 LOAD_REHEARSAL_RUNNING): Rich's words of 2026-10-16
       * (manifest `c3c25955`).
       */
      loadRunning:
        'A test with everyone at once is running on your trying-out address. The dry run can start once it ends, in up to about ten minutes.',
      /** ✓ The fix conversation's title (our server's DRY_RUN_FIX_WORDS). */
      fixTitle: "The dry run didn't sign anyone in",
    },
    /**
     * ✓ M280, A TEST WITH EVERYONE AT ONCE PRESSED (the dry run's pattern): Rich's words of 2026-10-16 (manifest
     * `c3c25955`, the 1100 adoption's *Proposed for Rich*), apostrophes curly (`manifest-coord5`'s ruling 1). *"You can
     * leave: it carries on."* and *[Fix it]* are the dry run's own.
     */
    loadRehearsal: {
      button: 'Run the test',
      running:
        'Pretending to be your whole class arriving together. It takes about ten minutes.',
      failed: 'It didn’t keep up with your whole class arriving together.',
      /** LOAD_REHEARSAL_BUSY: another app's run, and Manifest runs one at a time. */
      busy: 'Another app’s test is running, and Manifest runs one at a time. Try again in about ten minutes. Nothing has changed.',
      /** `abandoned`, `teardown_failed`: it could not finish, and never counted. */
      unfinished: 'It didn’t finish. Run it again.',
      /** The fix conversation's title: its line in *what happened* (our server's LOAD_FIX_WORDS; the ruling 2). */
      fixTitle: 'The test with everyone at once didn’t keep up',
    },
  },
  /**
   * MOMENT 8, ASKING FOR A CHANGE (F4 Task 9): the walk-through's words, and those Rich approved
   * with the plan (its *Words proposed for Rich*); ours where neither has any, marked "ours".
   */
  change: {
    title: 'What should change?',
    lead: "Say it the way you'd say it to a colleague. We'll show you what we'd change before we change anything.",
    /** Ours: the box's label. */
    label: 'What should change',
    ask: 'Ask for it',
    /** Ours: the press, working. */
    asking: 'Asking for it',
    /** Ours: the token or our server said no; nothing was kept. */
    couldntAsk: "We couldn't ask for it just now. Nothing is lost.",
    /**
     * The line (walk-through; "…which is waiting for you" Rich's with the plan): "Waiting for
     * 'Word count' to finish. It starts by itself.", the title between the two, a link to it.
     */
    waitingBefore: "Waiting for '",
    /** MINORS m173, ours, for Rich: a holder whose new detail is with the Manifest team or UBC. */
    waitingAfter: (forYou: boolean, on?: 'team' | 'ubc') =>
      `' to finish${
        on === 'team'
          ? ', which is waiting on the Manifest team'
          : on === 'ubc'
            ? ', which is waiting on UBC’s identity team'
            : forYou
              ? ', which is waiting for you'
              : ''
      }. It starts by itself.`,
    /** Ours: the chip at the top of a waiting conversation (waiting on someone). */
    waitingChip: 'Waiting its turn',
    /** Ours: between one conversation ending and the next starting. */
    startsSoon: 'It starts in a moment.',
    /** Ours: its place. */
    place: (place: number) => `${ordinal(place, true)} in line.`,
    leave: 'Leave the line',
    /** Ours: what they asked, and the box that adds to it while it waits. */
    asked: 'What you asked for',
    addLabel: 'Anything to add?',
    /** Ours: true while it waits, where F3's "the next step" is not. */
    addHint: 'We add it to what you asked for.',
    send: 'Send',
    /** The change's plan (walk-through; Rich's with the plan). */
    planTitle: "Here's what we'd change",
    unchanged: 'Everything else stays as we agreed.',
    yes: 'Yes, change it',
    /** Ours: what Yes does. */
    yesBody:
      'We add it to the plan we agreed, then change it on your draft address, and you watch. You can leave; it keeps going.',
    notNow: 'Not now',
    /** Ours, for Rich: a change with nothing to do in the app; why, in the planner's words, is under it. */
    nothingTitle: "There's nothing to change",
    /** Ours, for Rich: in place of "Say yes and this happens", for there is no Yes. */
    nothingBuilt: 'Nothing will be built',
    /** Ours, for Rich: Not now's press, when there is nothing to put off. */
    nothingOk: 'OK',
    setAside: 'Set aside. Nothing was changed.',
    /** Ours: the box on a change set aside, and on a built conversation. */
    instead: 'What should change instead?',
    next: 'What should change next?',
    nextHint: "We'll show you what we'd change before we change anything.",
    /** The app's conversations (Rich's with the plan). */
    conversations: {
      title: 'Conversations',
      lead: (name: string) =>
        `Every piece of work on ${name}, and where each one left it.`,
      /** Ours: each row's chip, one of the five states. */
      working: 'Working on it',
      attention: 'Needs you',
      built: 'Built',
      setAside: 'Set aside',
      stopped: 'Stopped',
      waiting: (place: number) => `Waiting: ${ordinal(place, false)} in line`,
      /** Ours: nothing on this app yet. */
      none: 'Nothing has been asked here yet.',
    },
  },
  /**
   * MOMENT 9, PUTTING A VERSION ON THE TRYING-OUT ADDRESS (F4 Task 10): the walk-through's words,
   * Rich's, the prototype's where they are true, and ours where none has any, marked "ours".
   */
  tryingOut: {
    /** The building screen's end, once built (walk-through). */
    ready: 'Ready on your draft address.',
    tryIt: 'Try it',
    put: 'Put this version on trying-out',
    /** Ours (Words proposed): the platform would make a new instance of the same version (M3). */
    alreadyThere: 'This version is already on the trying-out address.',
    /**
     * The walk-through's question, the version fixed when it is asked. Its second sentence only
     * when something is there to keep answering (ours).
     */
    question: (version: string, somethingThere: boolean) =>
      `Put ${version} on the trying-out address?${
        somethingThere
          ? ' The one there now keeps answering until this one proves it can.'
          : ''
      }`,
    /** "the version from today, 3:12pm" (the walk-through's question). */
    today: 'today',
    /** Ours: a version whose date cannot be read is never given one. */
    thisVersion: 'this version',
    putItThere: 'Put it there',
    notNow: 'Not now',
    /** The prototype's pill, and the bound given once, in words (Timeline/README.md). */
    working: 'Working, under 90 seconds',
    real: 'Each step is the app actually reaching that point.',
    /** Ours: F4 M3 measured a deploy carrying on when its page closed. */
    leave: 'You can leave: it keeps going, and the Preview shows where it got to.',
    /** Ours: the stations, as a list, named for a screen reader. */
    stationsLabel: 'Putting it on the trying-out address',
    /** The prototype's stations, each with its note. */
    stations: {
      turn: {
        label: 'Waiting its turn',
        note: 'In the queue behind anything else going out',
      },
      room: {
        label: 'Making room',
        note: 'Somewhere to run, and a place to keep things',
      },
      starting: {
        label: 'Starting up',
        note: 'Your app is running its first few seconds',
      },
      answering: {
        label: 'Answering',
        note: 'It replied to us, so it will reply to people',
      },
      never: {
        label: 'It never answered',
        note: 'It started, then stopped replying to us',
      },
    },
    /** Rich (2026-09-28): the end, everywhere, the laptop included. Never a date, never "We asked…". */
    arrived:
      "It's on the trying-out address. Nobody can sign in there until UBC's identity team has registered it. That takes some time, as several teams at UBC help make sure the app and its data are kept safe and secure.",
    /** The prototype's: whose two facts these are, under the draft's own on the Preview. */
    address: 'Your trying-out address',
    /** Ours: the chip on either failure. */
    needsYou: 'Needs you',
    whatWentWrong: 'What went wrong',
    /** The fix conversation's title (Words proposed for Rich; our server's FIX_WORDS). */
    fixTitle: "It didn't start on the trying-out address",
    secret: {
      /** The plan's words, for a secret we asked for on the draft; ours for several. */
      asked: (several: boolean) =>
        several
          ? 'It needs settings we asked you for on your draft, before it can start there.'
          : 'It needs a setting we asked you for on your draft, before it can start there.',
      /** Ours: a name no question of ours asked for. */
      never: 'It needs a setting we never asked you for, before it can start there.',
      set: 'Set it',
    },
    /** Moment 14's step-up card, without its rule about students (not true here). Never expected (M3). */
    stepUp: {
      title: 'Sign in once more',
      body: "We're not doubting you. We're making it useless for anyone who finds your laptop open.",
      again: 'Sign in again',
    },
    /** Ours: a press that did not go through. */
    couldnt: "We couldn't do that just now. Nothing is lost.",
    /**
     * ✓ M281: a test with everyone at once holds trying-out (409 LOAD_REHEARSAL_RUNNING): Rich's words of 2026-10-16
     * (manifest `c3c25955`).
     */
    loadRunning:
      'A test with everyone at once is running on your trying-out address, so nothing new can go on it until it ends, in up to about ten minutes. Nothing has changed.',
    /**
     * M1 (F5 Decision 11): our deadline cut the wait, not the platform's answer. The words
     * approved for putting it live (Words proposed for Rich ✓), on trying-out too.
     */
    unsure:
      'We stopped waiting, but it may still be going. This shows it when it answers.',
    /** Ours (M1): five minutes more with no end read, we stop reading, and say so. */
    unsureLong:
      "We stopped waiting, and couldn't see how it ended. The Preview's Trying out shows what's there now.",
  },
  /** DECISION 11 (Rich): every problem shown carries a reference the person can quote. */
  /** How much we read at once, near and past a limit (F2's deferred Minor, Rich: say it). */
  limits: {
    count: (typed: string, most: string) => `${typed} of ${most} characters`,
    over: (typed: string, most: string) =>
      `${typed} of ${most} characters: more than we can read at once. Could you shorten it a little?`,
  },
  reference: {
    line: (reference: string) => `If you contact support, quote ${reference}.`,
    copy: 'Copy',
    copied: 'Copied',
  },
  /**
   * F6b (walk-through moment 18, design §2): WHO CAN CHANGE IT. The design's words, and F6b's
   * *Words proposed* (the plan); each marked **ours** is this sitting's, for Rich.
   */
  people: {
    title: (app: string) => `Who can change ${app}`,
    students: "Students aren't on this list. They get in once it's live.",
    you: '(you)',
    owner: 'Owner',
    helper: 'Helper',
    /** Ours: a member's CWL login, beside their email, when CWL released it. */
    login: (login: string) => `CWL login ${login}`,
    roles:
      "Helper: can change the app and try it. Only an owner can let students have a new version, change who's on this list, or switch it off.",
    helperOnly: "Only an owner can change who's on this list.",
    add: {
      /** Ours: the form's heading. */
      title: 'Add someone',
      field: 'Their CWL login or email',
      /** Ours: the role's group, for a screen reader. */
      role: 'What they can do',
      button: 'Add them',
      adding: 'Adding…',
    },
    makeOwner: 'Make owner',
    makeHelper: 'Make helper',
    /** Ours: a role being changed. */
    changing: 'Changing…',
    takeOff: 'Take off',
    /** Ours: the confirming step's two buttons. */
    takeOffConfirm: 'Take them off',
    keep: 'Keep them',
    takingOff: 'Taking them off…',
    confirmTakeOff: (who: string, app: string) =>
      `Take ${who} off ${app}? Their work on it stops.`,
    takenOff: (who: string, app: string) => `${who}'s work on ${app} has stopped.`,
    /** Ours: what an add or a role change did, said in the page's status (the review's I4). */
    added: (who: string, app: string) => `${who} can work on ${app} now.`,
    madeOwner: (who: string) => `${who} is an owner now.`,
    madeHelper: (who: string) => `${who} is a helper now.`,
    /** Ours: an owner taking themselves off (the design's hand-over: add an owner, then leave). */
    confirmLeave: (app: string) => `Take yourself off ${app}? Your work on it stops.`,
    leave: 'Take me off',
    couldnt: "We couldn't change who's on it just now. Nothing has changed.",
    /** The address in MEMBER_USER_NOT_FOUND's words, drawn in mono there (C3; minors m95). */
    ourAddress: 'app.manifest.internal',
    refused: {
      MEMBER_USER_NOT_FOUND:
        "We don't know anyone by that name yet. They need to sign in to Manifest once: send them app.manifest.internal, then try again.",
      MEMBER_USER_AMBIGUOUS: 'Two people share that email. Use their CWL login instead.',
      MEMBER_MAY_NOT_BUILD:
        "Only UBC faculty can work on apps for now, so we can't add them yet.",
      PROJECT_LAST_OWNER: 'Someone has to own it. Make someone else an owner first.',
    },
  },
  /**
   * F6b (design §3, D3): WORKING ON IT TOGETHER. Every member reads every conversation on the app;
   * only its own person acts in it; an owner may stop it. The design's words, and the plan's
   * *Words proposed* (*"<Name> · <title>"*, a removal's sentence).
   */
  together: {
    started: (who: string) =>
      `${who} started this. Only ${who} can answer it or carry it on.`,
    /** Minors m88: someone taken off the app: whose it was, and no more (`started`'s first sentence). */
    startedAlone: (who: string) => `${who} started this.`,
    onlyThey: (who: string) => `Only ${who} can answer this.`,
    stoppedBy: (who: string) => `Stopped by ${who}.`,
    removed: (who: string, app: string) =>
      `${who} was taken off ${app}. Their work on it stopped.`,
    /** A row of the app's conversations: who started it, then its title (the link). */
    row: (who: string, title: string) => `${who} · ${title}`,
    you: '(you)',
    holder: (who: string, title: string) => `${who} is working on it: ${title}.`,
    seeIt: 'See it',
    /** Ours: another's wait is theirs, never "you" (the chip, the thread's first line, a row). */
    paused: (who: string) => `Paused, waiting for ${who}`,
    needs: (who: string) => `Needs ${who}`,
    asked: (who: string) => `What ${who} asked for`,
    /** Ours: what a round needs of its person, to a colleague: theirs to read and answer. */
    waitsFor: (who: string) => `It's waiting for ${who}.`,
    onlyTheyKnow: (count: number, who: string) =>
      count === 1 ? `One thing only ${who} knows` : `Two things only ${who} knows`,
  },
  /**
   * F6b TASK 11: *AGENTS* (design §4, D4, D5; *Throughout*'s *An agent of their own*). Every agent
   * with access to the app: ours told from theirs by the ids our server keeps, theirs revoked by
   * whoever made it, and one of their own let in, its key shown once. The design's words, and the
   * plan's *Words proposed*; the rest marked ours.
   */
  agents: {
    title: (app: string) => `Agents with access to ${app}`,
    /** What a token may do: the eleven a person may mint, in the platform's order; and one that is ours alone. */
    capabilities: {
      'project:read': 'read the app',
      'project:write': 'change its settings',
      'source:write': 'change its code',
      'secret:write': 'set its secrets',
      'output:read': 'read what it printed',
      'agent:session': 'use AI on your allowance',
      'build:create': 'build it',
      'release:create': 'make a version',
      'release:deploy': 'put a version on the draft or trying-out address',
      'launch:draft': 'draft its launch records',
      'approval:request': "ask for a Manifest administrator's sign-off",
      /** Rich's (2026-12-30), word for word. Nobody is offered it (`MINTABLE`): read only on a token of ours that our store has lost. */
      'agent:room': 'work in a closed space of its own',
    } as Record<string, string>,
    ours: {
      /** Ours: the section's heading. */
      title: 'Our agents',
      conversation: (title: string) => `Working on '${title}'`,
      /** Ours: a conversation's, before it has a title. */
      untitled: 'Working on a change',
      watch: 'Keeping watch',
      privacy: 'Suggesting privacy answers',
      end: 'These are ours. They end with their conversation, or with the app.',
    },
    theirs: {
      /** Ours: the section's heading, and when it has none. */
      title: 'Your agents',
      none: 'No agent of yours has access to it.',
      /** Ours: "It may read the app, change its code and build it." */
      may: (said: string) => `It may ${said}.`,
      lastUsed: (when: string) => `Last used ${when}`,
      neverUsed: 'Never used',
      stops: (day: string) => `Stops working ${day}`,
      yours: '(yours)',
      /** Ours: an agent someone else on the app made (`Token.mintedBy`, FE-49). */
      madeBy: (who: string) => `Made by ${who}`,
      revoke: 'Revoke',
      onlyMinter: 'Only the person who made it can revoke it.',
      /** Ours: asked in place first, as *People*'s *Take off* is. */
      confirm: "Revoke it? It stops working at once, and that can't be undone.",
      revokeConfirm: 'Revoke it',
      keep: 'Keep it',
      revoking: 'Revoking…',
      revoked: (app: string) => `Revoked. It can't do anything on ${app} now.`,
      couldnt: "We couldn't revoke it just now. It still works.",
      /** Ours: refused, and the list could not be read again to say whether it still works. */
      unsure:
        "We couldn't tell whether it was revoked. Look at the list again in a minute.",
    },
    make: {
      title: 'Let an agent of your own in',
      /** Ours, after the prototype's *Token* screen. */
      name: 'What do you call it?',
      nameHint: 'Only so you can tell them apart later.',
      may: 'What may it do?',
      /**
       * F7 TASK 4 (design §2b, Rich's Q2): what the key may do on Manifest, three choices, the first
       * chosen; each preset's sentence says its set in the capabilities' words. *Choose for
       * yourself* shows the eleven boxes, nothing ticked, and names their group.
       */
      presets: {
        build: {
          title: 'Build and try it out',
          note: 'It may read the app, change its code, build it, make a version, put a version on the draft or trying-out address, and read what it printed.',
        },
        look: {
          title: 'Only look at it',
          note: 'It may read the app and what it printed.',
        },
        choose: { title: 'Choose for yourself' },
      },
      /**
       * F7 TASK 4 (design §2d): above [Make it], which powers always come back as a question —
       * D24's two that a token's requests raise today, and the person's own three.
       */
      powers: (app: string) =>
        `Whatever you choose, it never lets your students have a new version, or changes who's on ${app}, by itself: it asks, and an owner answers here. Going live, switching it off and deleting it stay yours.`,
      long: 'How long should it last?',
      days: (n: number) => `${n} days`,
      button: 'Make it',
      making: 'Making it…',
      couldnt: "We couldn't make it just now. Nothing has changed.",
      /** Ours: above its key, the one time it is shown. */
      made: 'Made. Give your agent this key:',
      once: 'This is the only time we can show it. Keep it somewhere safe.',
      /** Ours: "Copy" to the eye, "Copy its key" to a screen reader. */
      copyName: 'its key',
      how: 'How an agent uses it',
      /** Ours: what the agent needs besides the key, each followed by an address in mono. */
      sends: 'It sends the key with every request to Manifest, at',
      guide: "Its first read is Manifest's guide for agents, at",
      done: 'Done',
    },
    /**
     * F6b TASK 12: THEIR AGENT'S QUESTION (design §4, D4; Decision 13). The design's words; the honest
     * line stays until FE-5 (a) names who or which; the rest marked ours.
     */
    question: {
      /** Ours: the cards' heading. */
      title: 'What your agents are asking',
      yourAgent: (name: string) => `Your agent '${name}'`,
      /** m129, Rich's words (2026-10-03): another member's agent, by its maker's name. */
      theirAgent: (maker: string, name: string) => `${maker}'s agent '${name}'`,
      /** Ours (m129): an agent whose maker the members do not name (*"An agent"*, with its name). */
      anAgentNamed: (name: string) => `An agent '${name}'`,
      anAgent: 'An agent',
      asked: (who: string, action: string) => `${who} asked to ${action}.`,
      /** Ours: an action we do not know, followed by the platform's own summary in mono. */
      askedThis: (who: string) => `${who} asked:`,
      /** The four a token is refused (D24), in the plan's words. */
      actions: {
        'members:manage': (app: string) => `change who's on ${app}`,
        'release:promote': () => 'let your students have a new version',
        'secret:read': () => 'read one of its secrets',
        'quota:set': () => 'change how much it may use',
      } as Record<string, (app: string) => string>,
      /** FE-5's honest line, until it lands: *who* is the design's; the other three ours. */
      didntSay: {
        'members:manage': "It didn't say who.",
        'release:promote': "It didn't say which version.",
        'secret:read': "It didn't say which.",
        'quota:set': "It didn't say how much.",
      } as Record<string, string>,
      /**
       * F6b TASK 15 (FE-5 (a), contract 1.8.0): what it would act on, from the platform's
       * `PendingAction.object`; each **ours, for Rich** (the plan's *Words proposed*, Task 15). A
       * member by their name; anyone else as the request named them (a CWL login or an email, in
       * mono), or *someone* (never a PUID or an id, C3). A version by its day (`whenOf`).
       */
      object: {
        member: (name: string, role: 'owner' | 'collaborator', app: string) =>
          role === 'owner'
            ? `make ${name} an owner of ${app}`
            : `make ${name} a helper on ${app}`,
        add: (who: string, role: 'owner' | 'collaborator', app: string) =>
          `add ${who} to ${app} as ${role === 'owner' ? 'an owner' : 'a helper'}`,
        remove: (who: string, app: string) => `take ${who} off ${app}`,
        byLogin: (login: string) => `someone with the CWL login ${login}`,
        byEmail: (email: string) => `someone with the email ${email}`,
        someone: 'someone',
        cantTell: "We can't tell who that is.",
        /** Where it goes, in the walk-through's words. */
        deploy: {
          production: (version: string) => `let your students have ${version}`,
          staging: (version: string) => `put ${version} on your trying-out address`,
          sandbox: (version: string) => `put ${version} on your draft address`,
        } as Record<string, (version: string) => string>,
        versionFrom: (when: string) => `the version from ${when}`,
        aVersion: 'a version',
        unread: "We couldn't read which version just now.",
        notThisApp: (app: string) => `It isn't a version of ${app}.`,
      },
      unsure: "If you're not sure, say no.",
      once: 'Yes lets it try that one request once.',
      stops: (time: string, day: string | null) =>
        day === null
          ? `It stops waiting at ${time}.`
          : `It stops waiting at ${time} on ${day}.`,
      yes: 'Yes, once',
      no: 'No',
      why: 'Tell it why',
      /** Ours. */
      whyHint: 'If you like. It reads your words exactly as you write them.',
      /** Decision 13: what an empty *Tell it why* sends (the platform asks for a reason). */
      noReason: 'No reason given.',
      /** Ours: a press under way. */
      answering: 'Answering…',
      ownerAnswers: 'An owner answers this.',
      /**
       * Ours (m114, under Rich's *"approve, change on sight"*): the reader's role not known (the
       * members unread, or not listing them). Never *"An owner answers this."* to one who may be
       * an owner (the Overview's M6), and never nothing.
       */
      roleUnknown: "We can't tell right now whether you can answer this.",
      /** Ours: what the answer did, said in the page's status. */
      saidYes: 'You said yes. It can try that one request once.',
      /** m119, Rich's words (2026-10-03): the agent learns it at its next try. */
      saidNo: "You said no. It'll find out next time it tries.",
      stopped: 'It has stopped waiting.',
      couldnt: "We couldn't answer it just now. It's still waiting.",
    },
    /**
     * F7 TASK 2 (design §5b–§5d, §11): THEIR AGENT'S WORK, beside ours, in our words and never its
     * own. The design's words, Rich's to change at his click; the rest marked ours (new in F7's
     * sitting 2, for Rich).
     */
    work: {
      /** *Conversations*: an agent of theirs, after its maker's name (*"Sam Helper · "*). */
      theirAgent: (name: string) => `Their agent '${name}'`,
      /** m129's words, mid-sentence (ours): the page's heading. */
      yourAgent: (name: string) => `your agent '${name}'`,
      anAgentNamed: (name: string) => `an agent '${name}'`,
      anAgent: 'an agent',
      done: (who: string) => `What ${who} has done`,
      lead: (app: string) =>
        `It works on ${app} directly, not through us. This is everything we've seen it do.`,
      none: "We haven't seen it do anything yet.",
      /** On *Agents*' rows of theirs, and the way back from its page. */
      link: 'What it has done',
      back: 'Back to Agents',
      /** The page's days (ours): *Today*, *Yesterday*, *Thursday 8 October*. */
      today: 'Today',
      yesterday: 'Yesterday',
      /** One act: *"2:14pm · Built it."* */
      at: (time: string, said: string) => `${time} · ${said}`,
      revokedOn: (day: string) => `It was revoked on ${day}.`,
      stoppedOn: (day: string) => `It stopped working on ${day}.`,
      /** Its row's chip: one of its questions waits. A helper's reads who answers (FE-50). */
      asking: "It's asking something",
      needsOwner: 'Needs an owner',
      /** After its row's title: *"… · revoked"*, *"… · stopped working"*. */
      revoked: 'revoked',
      stoppedWorking: 'stopped working',
      /** Ours: their read refused, ours still listed. */
      couldntRead: "We couldn't read what other agents have done just now.",
      /**
       * F7 TASK 3 (design §5e): an agent of theirs at work, beside our line and never holding it; no
       * duration, for we cannot know one. `who` is *"Sam Helper's agent 'Claude Code'"*.
       */
      atWork: (who: string) => `${who} is working on it too.`,
      seeWhat: "See what it's done",
      /** Starting a change of their own while it works: the rule at the moment it bites (F3's D7). */
      both: 'If you both change the same thing, we read its changes first and carry on.',
      /** Design §5b: each act. A version is *"the version from 3 October, 2:10pm"*, else *"a version"*. */
      acts: {
        changed: 'Changed its code.',
        building: 'Building it now.',
        built: 'Built it.',
        buildFailed: "Tried to build it. It didn't build.",
        deployed: {
          draft: (version: string) => `Put ${version} on your draft address.`,
          'trying-out': (version: string) => `Put ${version} on your trying-out address.`,
          /** D7.3 (ours): after an owner's yes. */
          students: (version: string) => `Let your students have ${version}.`,
        },
        deployFailed: {
          draft: (version: string) =>
            `Tried to put ${version} on your draft address. It never answered.`,
          'trying-out': (version: string) =>
            `Tried to put ${version} on your trying-out address. It never answered.`,
          /** Ours. */
          students: (version: string) =>
            `Tried to let your students have ${version}. It never answered.`,
        },
        aVersion: 'a version',
        secretSet: {
          draft: 'Set one of its secrets for your draft address.',
          'trying-out': 'Set one of its secrets for your trying-out address.',
          /** Ours. */
          students: "Set one of its secrets for your students' address.",
        },
        secretCleared: {
          draft: 'Took one of its secrets away from your draft address.',
          'trying-out': 'Took one of its secrets away from your trying-out address.',
          /** Ours. */
          students: "Took one of its secrets away from your students' address.",
        },
        secretRefused:
          "Tried to put a key in the app's code. Manifest stopped it, and nothing was saved.",
        aiStarted: 'Started using AI on your allowance.',
        /** F6b's *"asked to …"*, its object read as the card reads it (ours: the agent is the page's). */
        asked: (act: string) => `Asked to ${act}.`,
        /** Ours: a question whose action we do not know. */
        askedSomething: 'Asked an owner something.',
        saidYes: (who: string) => `${who} said yes.`,
        saidNo: (who: string) => `${who} said no.`,
        /** Ours: an answer whose maker the event did not name. */
        someone: 'Someone',
        stopped: 'It stopped waiting.',
      },
    },
  },
  /** §24's two answers, in words. */
  audience: {
    scale: {
      solo: 'just you',
      class: 'one class',
      large_course: 'a large course',
      public: 'anyone at all',
    },
    burst: {
      steady: 'coming and going',
      synchronised: 'all arriving at once',
    },
  },
} as const
