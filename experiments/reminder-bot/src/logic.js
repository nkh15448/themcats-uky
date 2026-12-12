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

// "friday 9pm", "tomorrow", "12/11 at noon", "dec 11", "in 3 days". null if unsure or in the past.
export function parseWhen(text, now, hour = 21) {
  let s = ` ${text.toLowerCase().replace(/[,.]/g, ' ')} `, h = null, min = 0, day = null, m;
  const today = dayNum(now);
  const eat = (re) => { m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };

  if (eat(/ in (\d{1,3}) ?(minutes?|mins?|hours?|hrs?) /)) {
    return s.trim() ? null : now + m[1] * (m[2][0] === 'm' ? 6e4 : 36e5);
  }
  if (eat(/ (?:at )?(\d{1,2})(?::(\d{2}))? ?([ap])m /)) {
    if (+m[1] < 1 || +m[1] > 12 || +(m[2] ?? 0) > 59) return null;
    h = (m[1] % 12) + (m[3] === 'p' ? 12 : 0);
    min = +(m[2] ?? 0);
  } else if (eat(/ (?:at )?noon /)) h = 12;
  else if (eat(/ (?:at )?midnight /)) { h = 23; min = 59; }

  if (eat(/ in (\d{1,3}) (days?|weeks?) /)) day = today + m[1] * (m[2][0] === 'w' ? 7 : 1);
  else if (eat(/ (today|tonight) /)) day = today;
  else if (eat(/ (tomorrow|tmrw|tmr) /)) day = today + 1;
  else if (eat(/ (sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|r|rs|rsday|nesday|urday)? /)) {
    day = today + ((DAYS.indexOf(m[1]) - new Date(today * DAY).getUTCDay() + 7) % 7);
    if (at(day, h ?? hour, min) <= now) day += 7;
  } else if (eat(/ (\d{1,2})\/(\d{1,2})(?:\/(?:20)?(\d{2}))? /)) day = date(+m[1], +m[2], m[3], now);
  else if (eat(/ (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)? /)) {
    day = date(MONTHS.indexOf(m[1]) + 1, +m[2], null, now);
  } else if (h !== null) day = at(today, h, min) > now ? today : today + 1;

  if (day === null || s.replace(/ (on|by|at)(?= )/g, ' ').trim()) return null;
  const t = at(day, h ?? hour, min);
  return t > now ? t : null;
}

function date(mo, d, yy, now) {
  const y = yy ? 2000 + +yy : local(now).y;
  const make = (year) => {
    const x = new Date(Date.UTC(year, mo - 1, d));
    return x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x.getTime() / DAY : null;
  };
  const day = make(y);
  // In December "1/5" means next year, but "12/5" on 12/7 is a mistake, not next year
  return !yy && day !== null && dayNum(now) - day > 60 ? make(y + 1) : day;
}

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
export const isLate = (t, now) => dayNum(t.due) < dayNum(now);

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
