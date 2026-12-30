// ─────────────────────────────────────────────────────────────
//  The M-CATS team.
//  Photos live in src/assets/team/<id>/ and are picked up automatically
//  (see the README there). Every field except id, name and role is optional.
//
//  The Team page sorts people into place by these fields:
//    exec: true      President and Vice President, shown above the teams
//    team: 'design'  the team someone works on (ids are in `teams` below)
//    lead: true      the person who leads that team
//                    (the President or VP can also have team + lead, but only on the
//                    featured team, since their full card is already at the top)
//    also: [...]     other teams they help on without leading, shown as a note
//  Someone with no team and no exec shows under "Officers" at the bottom.
// ─────────────────────────────────────────────────────────────

export type TeamId = 'mcatalyst' | 'peer-mentors' | 'design' | 'lectures' | 'operations' | 'funds';

export type Team = {
  id: TeamId;
  name: string;
  /** One line on what the team does. */
  line: string;
  /** Which roles on the /help questionnaire belong to this team. */
  hires?: 'Content' | 'Tutoring' | 'Design' | 'Lectures';
  /** Gets the full-width row above the other teams. Keep it on one team, listed first. */
  featured?: boolean;
};

// The order here is the order on the page.
export const teams: Team[] = [
  { id: 'mcatalyst', name: 'MCatalyst', line: 'Builds our free MCAT study app. They write the practice questions, explanations and figures, and check each one before students see it.', hires: 'Content', featured: true },
  { id: 'peer-mentors', name: 'Peer Mentors', line: 'Coaches students one-on-one on study plans, resources and practice tests. Also runs our MCAT registration scholarship and supports the students who receive it.', hires: 'Tutoring' },
  // DRAFT lines for Design & Social and Lectures & Video: rewrite in your own words.
  { id: 'design', name: 'Design & Social', line: 'Designs our posters, stickers and posts, runs our social media and short videos, and reaches out to other clubs.', hires: 'Design' },
  { id: 'lectures', name: 'Lectures & Video', line: 'Teaches MCAT content live and makes our YouTube videos.', hires: 'Lectures' },
  { id: 'operations', name: 'Operations', line: 'Keeps the club organized, from meeting notes to weekly updates.' },
  { id: 'funds', name: 'Funds', line: 'Handles our grants, budget and donations.' },
];

export type Member = {
  id: string;
  name: string;
  role: string; // official title, also shown on the slideshow
  exec?: boolean;
  team?: TeamId;
  lead?: boolean;
  also?: TeamId[];
  year?: string;
  majors?: string;
  minors?: string;
  subjects?: string; // favorite MCAT subjects
  hobbies?: string;
  food?: string;
  quote?: string; // a line in their own words, shown in italics
};

export const leadership: Member[] = [
  {
    id: 'nikhil-kumar',
    name: 'Nikhil Kumar',
    role: 'President & Founder',
    exec: true,
    also: ['lectures'],
    year: 'Junior',
    majors: 'Biochemistry & Pure Mathematics',
    minors: 'Italian',
    subjects: 'All of them! (But CARS slightly less)',
    hobbies: 'Baking, reading, running, the gym',
    food: 'Not sure actually. Maybe Nashville hot chicken? No clue, honestly.',
  },
  {
    id: 'anmol-nayak',
    name: 'Anmol Nayak',
    role: 'Vice President',
    exec: true,
    team: 'mcatalyst',
    lead: true,
    also: ['lectures'],
    year: 'Senior',
    majors: 'Biochemistry, Biology, Neuroscience & Music',
    minors: 'Mathematics',
    subjects: 'Biology & Biochemistry',
    hobbies: 'Rock climbing',
    food: 'Dahi vada… or just cheesecake :P',
  },
  {
    id: 'lee-dix',
    name: 'Lee Dix',
    role: 'Officer',
    team: 'lectures',
    lead: true,
    year: 'Senior',
    majors: 'Biochemistry & Spanish',
    subjects: 'Chemistry, P/S & CARS',
    hobbies: 'Roller skating & hiking',
    food: 'Pineapple curry',
  },
  {
    id: 'nihal-jacobs',
    name: 'Nihal Jacobs',
    role: 'Officer',
    team: 'peer-mentors',
    lead: true,
    year: 'Sophomore',
    majors: 'Neuroscience & Mathematics',
    minors: 'Physics, Pharmacology & Microbiology',
    subjects: 'Chemistry',
    hobbies: 'Rock climbing',
    food: 'Marie Callender’s chicken pot pies',
  },
  {
    id: 'andrew-peng',
    name: 'Andrew Peng',
    role: 'Secretary',
    team: 'operations',
    lead: true,
    year: 'Senior',
    majors: 'Biosystems & Agricultural Engineering, Music Performance',
    subjects: 'Physics',
    hobbies: 'Playing music, tennis & golf',
    food: 'Fried rice',
  },
  {
    id: 'lara-westhafer',
    name: 'Lara Westhafer',
    role: 'Treasurer',
    team: 'funds',
    lead: true,
    year: 'Sophomore',
    majors: 'Finance & Accounting',
    minors: 'Economics',
    subjects: 'The 30 minute break 🙂',
    hobbies: 'Reading & karate',
    food: 'Not entirely sure, it changes from day to day. A nice home-cooked meal is always on the list, though.',
  },
];

// Officer application. While formUrl is empty, the Team page shows the `soon` note
// in place of a button. ?from=team-page counts people who apply from here separately
// from the flyers in GoatCounter (see the /help page).
export const officerApp = {
  formUrl: '/help/?from=team-page',
  soon: 'Applications open very soon',
  perks: ['Help run a club that makes the MCAT free for everyone', 'Leadership experience for your applications', 'Earn service hours', 'Stay sharp on MCAT content yourself'],
  process: ['Fill out the application.', 'Meet with a few members of leadership.', 'Join the officer team and pick up a role.'],
};
