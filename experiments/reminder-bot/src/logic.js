// Dates and reminder rules. No Discord or database code in here.
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric',
  day: 'numeric', hour: 'numeric', minute: 'numeric',
});
export const DAY = 864e5;

export function local(ms) {
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, +x.value]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute };
}
export const dayNum = (ms) => { const p = local(ms); return Date.UTC(p.y, p.m - 1, p.d) / DAY; };

// Kentucky clock time -> timestamp, right across daylight saving changes
export function at(day, h = 0, min = 0) {
  const want = day * DAY + h * 36e5 + min * 6e4;
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = local(t);
    t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return t;
}

const show = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
export const say = (ms) => show.format(ms).replace(/\s/g, ' ').replace(':00', '');

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ALIAS = {
  tmr: 'tomorrow', tmrw: 'tomorrow', tmw: 'tomorrow', tmrow: 'tomorrow', '2moro': 'tomorrow', '2morrow': 'tomorrow', '2day': 'today', '2nite': 'tonight',
  tonite: 'tonight', nite: 'night', tues: 'tuesday', weds: 'wednesday', thur: 'thursday', thurs: 'thursday', thr: 'thursday', sept: 'september',
  eod: 'end of day', cob: 'end of day', eow: 'end of week', eom: 'end of month', midday: 'noon', wk: 'week', wks: 'weeks', hr: 'hour', hrs: 'hours',
  min: 'minute', mins: 'minutes', sec: 'second', "o'clock": 'oclock', '&': 'and',
};
// Words that are fine as they are. Anything else that's close to a date word gets corrected.
const KNOWN = new Set([...DAY_NAMES, ...MONTH_NAMES, ...NUMBERS, ...`today tonight tomorrow morning afternoon evening night noon midnight next this coming
  upcoming in from now day days week weeks weekend month months hour hours minute minutes end of the at on by before due around until till after oclock half quarter past to til
  a an and am pm ish about couple few later no than sometime please close business than`.split(/\s+/)]);
const FIX = [...DAY_NAMES, ...MONTH_NAMES, 'today', 'tonight', 'tomorrow', 'morning', 'afternoon', 'evening', 'midnight', 'weekend', 'minutes', 'hours', 'weeks', 'months'];

// Typo distance, counting a swapped pair of letters as one mistake
function typo(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function fixWord(w) {
  if (w in ALIAS) return ALIAS[w];
  if (KNOWN.has(w) || !/^[a-z]+$/.test(w) || w.length < 3) return w;
  const starts = [...DAY_NAMES, ...MONTH_NAMES].filter((n) => n.startsWith(w));
  if (starts.length === 1) return starts[0]; // fri, wed, dec, janu
  if (w.length < 5) return w;
  const most = w.length >= 8 ? 2 : 1;
  const near = FIX.map((n) => [n, typo(w, n)]).filter(([, k]) => k <= most).sort((x, y) => x[1] - y[1]);
  return near.length && (near.length === 1 || near[0][1] < near[1][1]) ? near[0][0] : w;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth',
  'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];

function tidy(text, now) {
  const near = (mo, d) => { // is "mo/d" a date in the next 4 months? Otherwise "5.30" is a time, not May 30.
    const day = mo >= 1 && mo <= 12 ? date(mo, d, null, now) : null;
    return day != null && day - dayNum(now) <= 120;
  };
  let s = text.toLowerCase().replace(/[’‘`]/g, "'")
    .replace(/\b([ap])\.\s?m\.?/g, '$1m') // p.m.
    .replace(/(\d)\s*[-_\\]\s*(?=\d)/g, '$1/') // 12-26, 2026-12-26, 12_26
    .replace(/(?<![\d/:])(\d{1,2})(?:[.: ]?(\d{2}))? ?([ap])(?:m\b|\b)/g, (_, h, mm, ap) => ` ${h}:${mm ?? '00'} ${ap}m `) // 530pm, 5 30 pm, 5.30pm, 9p
    .replace(/(?<!\d)(\d{1,2})\s*h\b/g, '$1:00') // 17h
    .replace(/(\d+)\s*-?ish\b/g, '$1')
    .replace(/(?<![\d/])(\d{2})(\d{2})(\d{2}|\d{4})(?!\d)/g, (w, a, b, y) => (+a <= 12 && +b <= 31 ? `${a}/${b}/${y}` : w)) // 122626, 12262026
    .replace(/(?<![\d/:])(\d{2})(\d{2})(?![\d/:])/g, (w, a, b) => (/^20[2-9]\d$/.test(w) ? w : +a >= 1 && +a <= 12 && +b >= 1 && +b <= 31 ? `${a}/${b}` : +a <= 23 && +b <= 59 ? `${a}:${b}` : w)) // 1226, 1700, but 2026 is a year
    .replace(/(?<![\d/:])(\d{1,2})\s*\.\s*(\d{1,2})(?![\d:])(?!\s*\.\s*\d)/g, (w, a, b) => (near(+a, +b) ? `${a}/${b}` : b.length === 2 && +a <= 23 && +b <= 59 ? `${a}:${b}` : `${a}/${b}`)) // 12.26, 5.30
    .replace(/(\d)\s*\.\s*(?=\d)/g, '$1/') // 12.26.26
    .replace(/[^a-z0-9:/'& ]+/g, ' ');
  s = s.split(/\s+/).map(fixWord).join(' ')
    .replace(/(\d)(?!(?:st|nd|rd|th)\b)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2'); // 5pm, dec26
  s = s.split(/\s+/).map(fixWord).join(' ') // words that were stuck to numbers
    .replace(/\b(?:a )?couple(?: of)?\b/g, '2').replace(/\b(?:a )?few\b/g, '3')
    .replace(/\b(?:a|an)(?= (?:minute|hour|day|week|month)s?\b)/g, '1')
    .replace(new RegExp(`\\b(${NUMBERS.join('|')})\\b`, 'g'), (w) => NUMBERS.indexOf(w))
    .replace(/\bday after tomorrow\b/g, 'in 2 days').replace(/\bclose of business\b/g, 'end of day')
    .replace(/\bno later than\b/g, 'by').replace(/\b([ap])\b(?! ?m)/g, '$1m')
    .replace(new RegExp(`\\b(?:twenty|thirty)[ -]?(${ORDINALS.slice(0, 9).join('|')})\\b`, 'g'), (w, o) => `${(w.startsWith('th') ? 30 : 20) + ORDINALS.indexOf(o) + 1}th`)
    .replace(new RegExp(`\\b(${ORDINALS.join('|')})\\b`, 'g'), (o) => `${ORDINALS.indexOf(o) + 1}th`).replace(/\bthirtieth\b/g, '30th')
    .replace(/\b12 noon\b/g, 'noon').replace(/\b(\d{1,2}) oclock\b/g, 'at $1')
    .replace(/\bhalf past (\d{1,2})\b/g, 'at $1:30').replace(/\bquarter past (\d{1,2})\b/g, 'at $1:15')
    .replace(/\bquarter (?:to|til) (\d{1,2})\b/g, (_, n) => `at ${(+n + 11) % 12 || 12}:45`);
  // month names to numbers, so "dec 26" and "12/26" read the same way
  const MN = MONTH_NAMES.join('|'), num = (n) => MONTH_NAMES.indexOf(n) + 1;
  s = ` ${s} `.replace(new RegExp(` (${MN}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?= )`, 'g'), (_, n, d) => ` ${num(n)}/${d} `)
    .replace(new RegExp(` (?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MN})(?= )`, 'g'), (_, d, n) => ` ${num(n)}/${d} `);
  // two plain numbers: "12 26" is a date if it's a near one, else "5 30" is a time
  s = s.replace(/(?<=^| )(?<!(?:at|by|around) )(\d{1,2}) (\d{1,2})(?= )(?! (?:days?|weeks?|months?|hours?|minutes?)\b)/g, (w, a, b) => (near(+a, +b) ? `${a}/${b}` : b.length === 2 && +a <= 23 && +b <= 59 ? `${a}:${b}` : w))
    .replace(/(?<=(?:at|by|around) )(\d{1,2}) (\d{2})(?= )/g, '$1:$2')
    .replace(/ (\d{1,2}\/\d{1,2})\s+(20\d\d)(?= )/g, ' $1/$2 '); // "12/26 2026"
  return ` ${s.replace(/\s+/g, ' ').trim()} `;
}

// Anything people actually type: "friday 9pm", "fri", "firday", "next tues at 5", "12/11", "12-11-26", "2026-12-11",
// "dec 11th", "11th of december", "the 11th", "tmrw noon", "tonight", "eod", "in 3 days", "a week from now",
// "end of the month", "this weekend", "monday morning". null if unsure or in the past.
export function parseWhen(text, now, hour = 21) {
  let s = tidy(text, now), h = null, min = 0, day = null, m;
  const today = dayNum(now), wd = new Date(today * DAY).getUTCDay();
  const eat = (re) => { m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };
  const done = () => !s.replace(/ (on|by|at|the|due|before|around|ish|about|until|till|sometime|please|and|of)(?= )/g, ' ').trim();
  const ymd = (y, mo, d) => { const x = new Date(Date.UTC(y, mo - 1, Math.min(d, new Date(Date.UTC(y, mo, 0)).getUTCDate()))); return x.getTime() / DAY; };
  const p = local(now);

  if (eat(/ (?:in )?(\d{1,3}) (minutes?|hours?)(?: from now)? /)) return done() ? now + m[1] * (m[2][0] === 'm' ? 6e4 : 36e5) : null;

  // The time of day
  if (eat(/ (\d{1,2})(?::(\d{2}))? ?([ap])m /)) {
    if (+m[1] < 1 || +m[1] > 12 || +(m[2] ?? 0) > 59) return null;
    h = (m[1] % 12) + (m[3] === 'p' ? 12 : 0); min = +(m[2] ?? 0);
  } else if (eat(/ (?:at |by |around )?(\d{1,2}):(\d{2}) /)) {
    if (+m[1] > 23 || +m[2] > 59) return null;
    h = +m[1] >= 1 && +m[1] <= 11 ? +m[1] + 12 : +m[1]; min = +m[2]; // "at 5:30" means the evening, "17:30" is already clear
  } else if (eat(/ (?:at |around )?noon /)) h = 12;
  else if (eat(/ (?:at |by |around )?midnight /)) { h = 23; min = 59; }

  // The day
  if (eat(/ (\d{4})\/(\d{1,2})\/(\d{1,2}) /)) day = date(+m[2], +m[3], m[1], now);
  else if (eat(/ (\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))? /)) day = date(+m[1], +m[2], m[3], now);
  else if (eat(new RegExp(` (${MONTH_NAMES.join('|')}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))? `))) day = date(MONTH_NAMES.indexOf(m[1]) + 1, +m[2], m[3], now);
  else if (eat(new RegExp(` (?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH_NAMES.join('|')})(?: (\\d{4}))? `))) day = date(MONTH_NAMES.indexOf(m[2]) + 1, +m[1], m[3], now);
  else if (eat(/ (?:the )?(\d{1,2})(?:st|nd|rd|th) /) || eat(/ the (\d{1,2}) /) || eat(/^ (1[3-9]|2\d|3[01]) $/)) { // the 26th: this month, or next if it's gone
    const d = +m[1];
    if (d < 1 || d > 31) return null;
    day = d >= p.d ? Date.UTC(p.y, p.m - 1, d) / DAY : Date.UTC(p.y, p.m, d) / DAY;
    if (new Date(day * DAY).getUTCDate() !== d) return null;
  }
  if (day === undefined) return null;

  // "friday 5": a lone number next to a day is the time
  const dayWord = new RegExp(` (today|tonight|tomorrow|weekend|${DAY_NAMES.join('|')}) `);
  if (h === null && !/ (?:at|by|around|@) \d/.test(s) && (day !== null || dayWord.test(s) || /^ ([1-9]|1[0-2]) $/.test(s)) && (s.match(/ \d{1,2}(?= )/g) ?? []).length === 1 && !/ \d+ (days?|weeks?|months?)/.test(s)) s = s.replace(/ (\d{1,2}) /, ' at $1 ');
  if (h === null && eat(/ (?:at|by|around|@) (\d{1,2}) /)) {
    if (+m[1] > 23) return null;
    h = +m[1] >= 1 && +m[1] <= 11 ? +m[1] + 12 : +m[1]; // "at 5" is 5 PM; meetings and deadlines are rarely at 5 AM
  }
  const part = eat(/ (?:(\d{1,2}) )?(?:in the |at )?(morning|afternoon|evening|night) /);
  if (part) { // "9 in the morning", "friday afternoon"
    if (m[1] && (h !== null || +m[1] < 1 || +m[1] > 12)) return null;
    const base = { morning: 9, afternoon: 15, evening: 19, night: 21 }[m[2]], n = m[1] ? +m[1] : h;
    h = n === null ? base : (n % 12) + (m[2] === 'morning' ? 0 : 12);
  }
  if (eat(/ (?:by )?(?:the )?end of (?:the )?day /)) day ??= today;

  const weekdayOf = (x, next) => {
    let d = today + ((x - wd + 7) % 7);
    if (next) d = today + ((8 - wd) % 7 || 7) + ((x + 6) % 7); // the one in next week (weeks start Monday)
    else if (at(d, h ?? hour, min) <= now) d += 7;
    return d;
  };
  if (day !== null) { // "friday 12/26": the date wins, the weekday just goes along with it
    if (eat(new RegExp(` (?:next |this |coming |upcoming )?(${DAY_NAMES.join('|')}) `)) && DAY_NAMES.indexOf(m[1]) !== new Date(day * DAY).getUTCDay()) return null;
  } else if (eat(/ (?:in )?(\d{1,3}) (days?|weeks?|months?)(?: from (?:now|today))? /) || eat(/ (\d{1,3}) (days?|weeks?|months?) later /)) {
    day = m[2][0] === 'm' ? ymd(p.y, p.m + +m[1], p.d) : today + m[1] * (m[2][0] === 'w' ? 7 : 1);
  } else if (eat(/ (today|tonight) /)) { day = today; if (m[1] === 'tonight' && h === null) h = hour; }
  else if (eat(/ tomorrow /)) day = today + 1;
  else if (eat(/ (next |this |coming )?weekend /)) day = weekdayOf(0, m[1] === 'next ');
  else if (eat(/ (?:by )?(?:the )?end of (?:the )?(this |next )?week /)) day = weekdayOf(5, m[1] === 'next ');
  else if (eat(/ (?:by )?(?:the )?end of (?:the )?(this |next )?month /)) day = ymd(p.y, p.m + (m[1] === 'next ' ? 1 : 0), 31);
  else if (eat(/ next week /)) day = weekdayOf(5, true);
  else if (eat(/ next month /)) day = ymd(p.y, p.m + 1, p.d);
  else if (eat(new RegExp(` (next |this |coming |upcoming )?(${DAY_NAMES.join('|')}) `))) day = weekdayOf(DAY_NAMES.indexOf(m[2]), m[1] === 'next ');
  else if (h !== null) day = at(today, h, min) > now ? today : today + 1;

  if (day === null || !done()) return null;
  const t = at(day, h ?? hour, min);
  return t > now ? t : null;
}

function date(mo, d, yy, now) {
  const y = yy ? (String(yy).length === 4 ? +yy : 2000 + +yy) : local(now).y;
  const make = (year) => {
    const x = new Date(Date.UTC(year, mo - 1, d));
    return x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x.getTime() / DAY : null;
  };
  const day = make(y);
  if (day === null) return undefined; // 2/30 is a mistake, not a reason to guess
  // In December "1/5" means next year, but "12/5" on 12/7 is a mistake, not next year
  return !yy && dayNum(now) - day > 60 ? make(y + 1) : day;
}

// The next 25 days, for a dropdown when typing a date didn't work (Discord has no date picker)
export const dayChoices = (now, hour = 21) => Array.from({ length: 25 }, (_, k) => at(dayNum(now) + k, hour)).filter((t) => t > now)
  .slice(0, 25).map((t) => ({ label: say(t).replace(/, \d+ [AP]M$/, ''), value: String(t), description: dayNum(t) === dayNum(now) ? 'today' : dayNum(t) === dayNum(now) + 1 ? 'tomorrow' : undefined }));

// Everyone on a task, and everyone who still has something to do
export const crew = (t) => JSON.parse(t.people);
export const ids = (t) => crew(t).map((p) => p.id);
export const pending = (t) => (t.solo ? crew(t).filter((p) => !p.done) : crew(t)).map((p) => p.id);
const label = (t) => { const [a, b, ...more] = crew(t).map((p) => p.name); return more.length ? `${a} + ${more.length + 1}` : b ? `${a} + ${b}` : a; };

// When a repeating task comes around again, at the same clock time
export function nextDue(due, every, dom) {
  const p = local(due), d = dayNum(due);
  if (every !== 'monthly') return at(d + (every === 'weekly' ? 7 : 14), p.h, p.min);
  const last = new Date(Date.UTC(p.y, p.m + 1, 0)).getUTCDate(); // the 31st becomes the 30th in short months
  return at(Date.UTC(p.y, p.m, Math.min(dom, last)) / DAY, p.h, p.min);
}
// How many days ahead the next post shows up. Weekly is 4, so last week's late reminders finish first.
export const AHEAD = { weekly: 4, 'every 2 weeks': 7, monthly: 7 };

// "Dec 9 - Andrew - Send results", the title format from the Discord guide
export function titleOf(t) {
  const p = local(t.due), mo = MONTHS[p.m - 1];
  const time = p.h === 21 && !p.min ? '' : ` (${say(t.due).split(', ').pop()})`;
  return `${mo[0].toUpperCase()}${mo.slice(1)} ${p.d}${time} - ${label(t)} - ${t.title}`.slice(0, 100);
}
export function readTitle(name, now) {
  const m = name.match(/^(.+?)\s+[-–—]\s+(.+?)\s+[-–—]\s+(.+)$/);
  if (!m) return null;
  // "Andrew - Dec 9 - ..." is an easy mix-up, so take the date from whichever side has it
  const read = (x) => parseWhen(x.replace(/[()]/g, ' '), now), swap = !read(m[1]) && read(m[2]);
  const [when, owner] = swap ? [m[2], m[1]] : [m[1], m[2]];
  return { due: read(when), timed: /[ap]m|noon/i.test(when), owner, title: m[3] };
}

// Reminders before the due date: 1 a week out (fixed dates only), 2 three days out, 3 the day it's due
export function dueStage(t, now) {
  const left = dayNum(t.due) - dayNum(now);
  if (left < 0) return 0;
  if (left === 0) return 3;
  if (left <= 3) return 2;
  return t.fixed && left <= 7 ? 1 : 0;
}
// While someone's checking it, the owner has finished, so it isn't late
export const isLate = (t, now) => t.status !== 'check' && dayNum(t.due) < dayNum(now);

// Days without a word. Writing in the post buys a day.
export const quiet = (t, now) => dayNum(now) - dayNum(Math.max(t.clock, t.heard ? t.heard + DAY : 0));

// Who should hear about this task today, and why. Each person gets one line per task.
// gone: left the server. out: away right now.
export function plan(t, now, { lead, gone, out }) {
  if (t.snooze && t.snooze > now) return [];
  const today = dayNum(now), team = pending(t), holders = t.waiting_on ? [t.waiting_on] : team;
  const q = quiet(t, now), early = t.status === 'todo' && !isLate(t, now), list = new Map();
  const add = (to, kind, set) => { const x = list.get(to); if (x) Object.assign(x.set, set); else list.set(to, { to, kind, set: { ...set } }); };

  // If they stay quiet it goes to their lead. Whoever made the task only hears about it when there's no lead
  // to ask and it matters: nobody has picked it up, or the date can't move.
  const ok = (id) => id && !gone(id) && !holders.includes(id) && !ids(t).includes(id);
  const boss = ok(lead) && !out(lead) ? lead : (early || t.fixed || ok(lead)) && ok(t.creator) ? t.creator : null;
  const here = holders.filter((id) => !gone(id));
  if (!here.length) {
    if (t.nag < 2 && boss) add(boss, 'gone', { nag: 2, nag_day: today });
  } else if (q >= 1 && t.nag === 0) for (const id of here) add(id, 'nag', { nag: 1, nag_day: today });
  else if (q >= 2 && t.nag === 1 && t.nag_day < today && boss) add(boss, 'boss', { nag: 2, nag_day: today });

  const stage = dueStage(t, now), mine = team.filter((id) => !gone(id));
  if (t.status !== 'check') {
    if (stage > t.stage) for (const id of mine) add(id, 'due', { stage });
    else if (t.daily && mine.length) add(mine[0], 'daily', {});
  }
  return [...list.values()];
}
