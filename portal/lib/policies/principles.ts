/**
 * Core principles: the default wording every company starts with on
 * /policies/principles, in its PDF, and in the app. A company's owners can
 * edit their own copy (saved as an override); a company that never edited
 * it shows this. Never put a company name or logo in here: it is shared by
 * every company.
 */

export interface Principle {
  /** Stable key for links (#be-pro-active) and a company's edits. */
  id: string;
  title: string;
  /** One line: the principle in a few words. */
  short: string;
  /** What it means, in two or three plain sentences. */
  body: string;
  /** Words shown struck through one by one (the weaknesses). */
  strike?: string[];
  /** What following it looks like day to day. */
  looksLike: string[];
  /** What breaking it looks like. */
  notThis?: string[];
  /** One question to ask yourself. */
  ask: string;
}

export interface PrinciplesDoc {
  intro: {
    title: string;
    body: string;
    /** The dreams, said out loud. */
    dreams: string[];
  };
  how: { title: string; body: string };
  principles: Principle[];
  closing: string;
}

export const DEFAULT_PRINCIPLES: PrinciplesDoc = {
  intro: {
    title: 'We have dreams. Big ones.',
    body: "Those who don't dare say their dreams out loud don't take them seriously. So here are ours, out loud.",
    dreams: [
      'Become millionaires. And we mean it in dollars.',
      'Inspire change in the work-world.',
      'Grow. Till our last breath on this planet.',
    ],
  },
  how: {
    title: 'Here, the how matters more than the what and the why.',
    body: "We never set out to do things the common way. We do what makes sense to us, in our own way. Society and the usual corporate rules don't get to set our path. It may be harder, but we would rather explore the patterns and systems nobody has thought of yet.",
  },
  principles: [
    {
      id: 'be-pro-active',
      title: 'Be pro-active.',
      short: "Don't wait to be asked.",
      body: 'What you do when nobody asks is what shows your real passion. Here, being pro-active is not a nice extra. It is what it takes to grow with us.',
      looksLike: [
        'You spot a broken link, fix it, then tell the team.',
        'You finish early and pick up the next thing yourself.',
        'You bring an idea before anyone asks for one.',
      ],
      notThis: [
        '"Nobody told me."',
        'Waiting for a reminder on something you knew was due.',
      ],
      ask: 'What would I do today if nobody was watching?',
    },
    {
      id: 'begin-with-the-end-in-mind',
      title: 'Begin with the end in mind.',
      short: 'Know where you are going before you take a step.',
      body: 'Have extreme clarity on what you are doing. At every step, see the finished result. Life is chess: if you want to stand at the top, picture it first, then work back from there.',
      looksLike: [
        'Before you start, you write one line: this is done when...',
        'Halfway through, you check you are still heading to the same end.',
      ],
      notThis: [
        'Getting busy without knowing what done looks like.',
        'Finishing a task that solved the wrong problem.',
      ],
      ask: 'What does done look like, and who is it for?',
    },
    {
      id: 'work-when-you-work',
      title: 'Work when you work. Play when you play.',
      short: 'Never mix the two.',
      body: "Work like it is a life-and-death battle, or don't step onto the battlefield at all. If you need a break, take a leave. Never work in exhausted spirits or without drive: half-hearted work costs more than a day off.",
      looksLike: [
        'Deep focus with notifications off.',
        'Taking a real day off when you are drained, and saying so.',
        'Coming back fully charged.',
      ],
      notThis: [
        'Working with one eye on your phone.',
        'Being online but checked out.',
      ],
      ask: 'Am I fully here right now?',
    },
    {
      id: 'think-as-a-team',
      title: 'Think as a team.',
      short: 'You are not alone.',
      body: 'Everyone who joins brings ambition and ability. Ask for help, and help those who ask. Respect each other and grow together.',
      looksLike: [
        'Asking early when you are stuck, not late.',
        "Sharing what you learned so the next person doesn't start from zero.",
        "Celebrating a teammate's win like your own.",
      ],
      notThis: [
        'Keeping knowledge to yourself to look irreplaceable.',
        '"Not my job."',
      ],
      ask: 'Who can I help today, and who can help me?',
    },
    {
      id: 'look-for-a-different-angle',
      title: 'Look for a different angle.',
      short: 'There was never a rule that it has to be done that way.',
      body: 'For anything we do, look for the creative angle nobody has thought of. Things go dull when everyone just follows everyone else. Explore, fail, explore again, until a new standard is born.',
      looksLike: [
        'Asking: what if we did the opposite?',
        'Trying two approaches before choosing one.',
        'Treating a failed try as information, not defeat.',
      ],
      notThis: [
        '"That\'s how everyone does it."',
        'Copying the first result you find.',
      ],
      ask: 'How would someone who has never seen this before do it?',
    },
    {
      id: 'explore-derive-document-systemize',
      title: 'Explore, derive, document, systemize.',
      short: 'Turn what you discover into a system others can use.',
      body: 'We are seekers of new ways of working; the usual corporate way is boring. Do things with flair. Explore what nobody has built yet, work out your own answer, then write it down in an organised way. Congratulations: you just made a system that never existed before, and it will hold up everything built after it.',
      looksLike: [
        'A how-to page right after you solve something hard.',
        'A checklist or template so it never has to be figured out again.',
      ],
      notThis: [
        'Solving the same problem three times from scratch.',
        'Knowledge that lives only in your head.',
      ],
      ask: 'Could someone repeat this tomorrow without me?',
    },
    {
      id: 'curb-your-weaknesses',
      title: 'Curb your weaknesses.',
      short:
        'These are the most dangerous poisons, and there is room for none of them here.',
      body: 'Every one of them quietly kills trust and speed. Spot them in yourself first, and cut them out.',
      strike: [
        'Lying',
        'Jealousy',
        'Insecurity',
        'Procrastination',
        'Office politics',
        'Discrimination',
        'Closed groups',
      ],
      looksLike: [
        'Saying "I made a mistake" the same day.',
        'Being glad when someone else wins.',
        'Doing the hard task first.',
      ],
      ask: 'Which of these showed up in me this week?',
    },
    {
      id: 'equivalent-exchange',
      title: 'The team grows the company. The company grows you.',
      short: 'The golden rule: the law of equivalent exchange.',
      body: "When the team puts its energy into the company's growth, the company puts its energy into yours: skills, responsibility, pay and new chances. Give fully, and it comes back.",
      looksLike: [
        'Owning results, not hours.',
        'The company investing in your learning and your next step.',
      ],
      ask: 'What did I give this week, and how did I grow?',
    },
  ],
  closing:
    "That is how we work. Now go build something that didn't exist yesterday.",
};
