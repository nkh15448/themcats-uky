// The database, and keeping each Discord post matched to it
import { discord, msg, row, button } from './discord.js';
import { DAY, crew, dueStage, ids, pending, say, titleOf } from './logic.js';

export const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
export const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
export const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
export const settings = async (env) => Object.fromEntries((await all(env, 'SELECT * FROM settings')).map((r) => [r.key, r.value]));
export const set = (env, k, v) => run(env, 'INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(v));
export const setMember = (env, id, k, v) => run(env, `INSERT INTO members (id, ${k}) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET ${k} = excluded.${k}`, id, v);
export const testing = (env) => env.TEST_MODE === '1';
export const clockNow = (env, s) => Date.now() + (testing(env) ? +(s.skip ?? 0) : 0);

export const STATUS = { todo: 'To do', doing: 'Doing', waiting: 'Waiting', check: 'Waiting', done: 'Done' };
export const OPEN = `status IN ('todo', 'doing', 'waiting', 'check')`;
export const isOpen = (t) => !['done', 'cancelled', 'missed'].includes(t.status);
// shortcut: tags that aren't teams are listed by hand; add any new one here
const NOT_TEAMS = ['Guide', 'Checking'];
export const teamsIn = (s) => Object.keys(JSON.parse(s.tags ?? '{}')).filter((n) => !Object.values(STATUS).includes(n) && !NOT_TEAMS.includes(n));

export async function change(env, t, fields) {
  const k = Object.keys(fields);
  await run(env, `UPDATE posts SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, ...Object.values(fields), t.id);
  return Object.assign(t, fields);
}
export const withPeople = (list) => ({ people: JSON.stringify(list), owner: list[0].id, owner_name: list[0].name });
export const mention = (list) => list.map((id) => `<@${id}>`).join(list.length === 2 ? ' and ' : ', ');

// The owner has the ball again. Late steps count from the due date, or from tomorrow if that's passed.
export const working = (t, now) => ({
  status: 'doing', waiting_on: null, note: null, heard: null, nag: 0, snooze: null, dirty: 1, clock: Math.max(t.due, now),
});
export const newDue = (t, due, now) => ({
  due, clock: t.status === 'todo' ? now : due, nag: 0, heard: null, snooze: null, dirty: 1, stage: dueStage({ ...t, due }, now),
});
export const waitFor = (who, note, now) => ({
  status: 'waiting', waiting_on: who, note, heard: null, nag: 0, snooze: null, dirty: 1,
  clock: who ? now : now + 2 * DAY, // people outside the server get longer before we ask about them
});

export function buttons(t) {
  const b = (l, a, s) => button(l, `${a}:${t.id}`, s);
  const time = t.fixed ? [] : [b('Need more time', 'more')], again = t.repeat ? [b('Stop repeating', 'stop')] : [];
  if (t.solo && isOpen(t)) return [row(b('I’m done', 'done', 3), b('More', 'menu'))];
  return [row(...({
    todo: [b('Got it', 'got', 1), ...time, b('I can’t do this', 'cant')],
    doing: [b('Done', 'done', 3), ...time, b('I’m stuck', 'stuck')],
    waiting: [b('Got what I need', 'unstuck', 1), b('Done', 'done', 3), ...time],
    check: [b('Looks good', 'good', 3), b('Needs changes', 'fix', 2)],
  }[t.status] ?? [b('Reopen', 'reopen'), ...again]), ...(isOpen(t) ? [b('More', 'menu')] : []))];
}

export function card(t) {
  const lines = [`${mention(ids(t))}, due **${say(t.due)}**${t.fixed ? ' (this date can’t move)' : ''}`];
  if (t.details) lines.push(`Done means: ${t.details}`);
  if (t.solo) {
    const done = crew(t).filter((p) => p.done).length, left = pending(t);
    lines.push(`Everyone does their own. ${done} of ${crew(t).length} done${done && left.length ? `, still need ${mention(left)}` : ''}`);
  }
  if (t.repeat) lines.push('Repeats, and the next one shows up on its own');
  if (!ids(t).includes(t.creator)) lines.push(`Asked by <@${t.creator}>`);
  if (t.checker) lines.push(`<@${t.checker}> checks it before it closes`);
  if (t.status === 'waiting') lines.push(`Waiting on ${t.waiting_on ? `<@${t.waiting_on}>` : 'someone outside Discord'}: ${t.note}`);
  if (t.status === 'done') lines.push('**Done**');
  if (t.status === 'cancelled') lines.push('**Cancelled**');
  if (t.status === 'missed') lines.push('**Missed**, the next one is up');
  return lines.join('\n');
}
export const tagsFor = (t, s) => {
  const tags = JSON.parse(s.tags ?? '{}');
  // Being checked gets its own tag if the forum has one, else it shares Waiting
  return [tags[t.team], tags[t.status === 'check' && tags.Checking ? 'Checking' : STATUS[t.status]]].filter(Boolean);
};

const COLS = ['id', 'thread', 'card', 'title', 'details', 'name', 'owner', 'owner_name', 'people', 'solo', 'repeat', 'creator', 'checker', 'team',
  'due', 'fixed', 'status', 'note', 'clock', 'stage', 'dirty', 'created'];
export const insert = (env, t, now) => {
  const row = { solo: 0, fixed: 0, details: '', dirty: 1, stage: dueStage(t, now), created: now, ...t };
  return run(env, `INSERT INTO posts (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`, ...COLS.map((c) => row[c] ?? null));
};

// Put a new task in Discord and start keeping track of it. d.people is [{id, name}].
export async function makePost(env, d, s, now, call = discord) {
  const all = d.people.map((p) => p.id), mine = all.length === 1 && all[0] === d.creator;
  // Nobody has to accept a task they gave themselves, or one where everyone does their own
  const status = mine || d.solo ? 'doing' : 'todo';
  const t = {
    ...withPeople(d.people), id: crypto.randomUUID().slice(0, 8), title: d.title, details: d.details ?? '', solo: d.solo ? 1 : 0, repeat: d.repeat ?? null, creator: d.creator,
    checker: d.solo || all.includes(d.checker) ? null : d.checker ?? null, team: d.team, due: d.due, fixed: d.fixed ? 1 : 0, status, clock: status === 'doing' ? d.due : now, dirty: d.thread ? 1 : 0,
  };
  const first = msg(card(t), { ping: all.filter((x) => x !== d.creator), rows: buttons(t) });
  if (d.thread) {
    t.thread = d.thread;
    t.card = (await call(env, 'POST', `/channels/${t.thread}/messages`, first)).id;
  } else {
    t.name = titleOf(t);
    t.thread = t.card = (await call(env, 'POST', `/channels/${s.forum}/threads`,
      { name: t.name, message: first, applied_tags: tagsFor(t, s), auto_archive_duration: 10080 })).id;
  }
  // A repeating post shows up 4 days ahead, so a "3 days left" reminder right after it would be noise
  await insert(env, { ...t, ...(d.again && { stage: Math.max(2, dueStage(t, now)) }) }, now);
  return t;
}

// Make the title, tags, card and open/closed state in Discord match the database.
// Anything that fails stays marked dirty, and the 5-minute run tries again.
export async function sync(env, t, s, call = discord) {
  let ok = true, deleted = false;
  const go = async (...a) => {
    try { return await call(env, ...a); } catch (e) {
      console.error(e.message);
      if (e.status === 404 && a[0] === 'DELETE') return;
      if (e.status === 404 && a[1] === `/channels/${t.thread}`) deleted = true;
      ok = false;
    }
  };
  await go('PATCH', `/channels/${t.thread}`, { archived: false, applied_tags: tagsFor(t, s) });
  if (deleted) return run(env, `UPDATE posts SET status = 'cancelled', dirty = 0 WHERE id = ?`, t.id);
  if (t.card) await go('PATCH', `/channels/${t.thread}/messages/${t.card}`, msg(card(t), { rows: buttons(t) }));
  if (t.nudge) await go('DELETE', `/channels/${t.thread}/messages/${t.nudge}`);
  let { name } = t;
  // Discord only allows a couple of renames every 10 minutes, so this is its own request
  if (name !== titleOf(t) && await go('PATCH', `/channels/${t.thread}`, { name: titleOf(t) })) name = titleOf(t);
  if (!isOpen(t) && ok) {
    await new Promise((r) => setTimeout(r, env.PAUSE ?? 1500)); // a message arriving after this would reopen the post
    await go('PATCH', `/channels/${t.thread}`, { archived: true });
  }
  await run(env, 'UPDATE posts SET dirty = ?, nudge = NULL, name = ? WHERE id = ? AND status = ? AND due = ?',
    ok ? 0 : 1, name, t.id, t.status, t.due);
}
