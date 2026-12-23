// Runs every 5 minutes: fixes anything out of date, picks up handmade posts, and sends the day's reminders
import { button, discord, msg, row } from './discord.js';
import { AHEAD, DAY, dayNum, dueStage, ids, isLate, local, nextDue, pending, plan, quiet, readTitle, say } from './logic.js';
import { OPEN, STATUS, all, buttons, card, change, clockNow, insert, isOpen, makePost, mention, run, set, setMember, settings, sync, tagsFor, teamsIn, testing, waitFor, withPeople, working } from './store.js';
import { commands } from './commands.js';

const SENT_AT = (id) => Number((BigInt(id) >> 22n) + 1420070400000n); // Discord ids contain their time

// Who still owes an answer, minus anyone on an each-task who just replied
const silent = (t) => pending(t).filter((id) => !t.talked?.has(id));

const LINE = {
  nag: (t, now) => t.status === 'waiting' && t.waiting_on ? `<@${t.owner}> is waiting on you for **${t.title}**: ${t.note}`
    : t.status === 'waiting' ? `**${t.title}** is waiting on “${t.note}”. Heard back yet?`
    : t.status === 'check' ? `**${t.title}** is ready for you to check.`
    : t.status === 'todo' && !isLate(t, now) ? `**${t.title}** is yours, due ${say(t.due)}. Can you do it?`
    : `**${t.title}** was due ${say(t.due)}. Where’s it at?${t.fixed ? '' : ' If you need more time, just pick a new date.'}`,
  boss: (t, now) => t.status === 'waiting' && t.waiting_on ? `<@${t.waiting_on}> hasn’t answered <@${t.owner}> about **${t.title}**. Can you help?`
    : t.status === 'todo' && !isLate(t, now) ? `${mention(silent(t))} hasn’t picked up **${t.title}** yet. You could message them, or tap **More** to hand it to someone else.`
    : t.status === 'check' ? `**${t.title}** is still waiting for <@${t.checker}> to check it.`
    : `No word from ${mention(silent(t))} about **${t.title}**, which was due ${say(t.due)}. Can you check in with them?`,
  gone: (t) => `${mention(t.waiting_on ? [t.waiting_on] : pending(t))} has left the server, so **${t.title}** needs someone new.`,
  due: (t, now) => `**${t.title}** is due ${dayNum(t.due) === dayNum(now) ? 'today, ' : ''}${say(t.due)}.${
    t.status === 'waiting' ? ' It’s still waiting on someone.' : ''}${
    dayNum(t.due) === dayNum(now) ? '' : t.fixed ? ' That date can’t move, so ask for help now if you need it.' : ' If that won’t work, move it now.'}`,
  daily: (t) => `**${t.title}** is still open, due ${say(t.due)}.`,
};
const ORDER = ['nag', 'due', 'daily', 'gone', 'boss'];

export async function register(env, s) {
  const wanted = JSON.stringify(commands(testing(env), teamsIn(s)));
  if (s.commands === wanted) return;
  await discord(env, 'PUT', `/applications/${env.APP_ID}/guilds/${env.GUILD_ID}/commands`, JSON.parse(wanted));
  await set(env, 'commands', wanted);
}

export async function tick(env) {
  const s = await settings(env), now = clockNow(env, s), today = dayNum(now);
  let left = 45; // the free plan allows 50 requests per run. Whatever doesn't fit goes 5 minutes later.
  const call = (...a) => { left--; return discord(...a); };
  const tryIt = async (what, fn) => { try { return await fn(); } catch (e) { console.error(what, e.message); } };
  await tryIt('commands', () => register(env, s));
  if (!s.forum) return;

  const active = await tryIt('active posts', () => call(env, 'GET', `/guilds/${env.GUILD_ID}/threads/active`));
  if (!active) return;
  const threads = new Map(active.threads.filter((t) => t.parent_id === s.forum).map((t) => [t.id, t]));
  const tasks = await all(env, `SELECT * FROM posts WHERE ${OPEN} OR dirty = 1 ORDER BY due`);
  const tags = JSON.parse(s.tags ?? '{}');

  for (const t of tasks) {
    const th = threads.get(t.thread);
    if (th && !t.dirty) await tryIt(t.id, () => byHand(env, t, th, tags, s, now, call));
    if (t.dirty && left > 12) { await tryIt(t.id, () => sync(env, t, s, call)); t.nudge = null; }
  }
  await adopt(env, s, threads, now, call, () => left);
  // A message in a closed post reopens it in Discord. Close it again after a quiet hour, unless someone changed its tags.
  for (const t of await all(env, `SELECT * FROM posts WHERE NOT (${OPEN}) AND dirty = 0 AND thread IN (SELECT value FROM json_each(?))`, JSON.stringify([...threads.keys()]))) {
    const th = threads.get(t.thread), last = Math.max(t.closed ?? 0, SENT_AT(th.last_message_id ?? th.id), Date.parse(th.thread_metadata?.archive_timestamp ?? 0) || 0);
    if (now - last < 36e5 || left <= 12 || !tagsFor(t, s).every((x) => (th.applied_tags ?? []).includes(x))) continue;
    await tryIt(t.id, () => call(env, 'PATCH', `/channels/${t.thread}`, { archived: true }));
  }

  for (const t of tasks) {
    if (!isOpen(t)) continue;
    // Nobody ever picked it up and now it's late, so the late steps start
    if (t.status === 'todo' && isLate(t, now) && t.clock < t.due) await change(env, t, { clock: t.due, nag: 0 });
    // Reminders people asked for go out when they asked, whatever the time
    if (t.snooze && t.snooze <= now && left > 7) {
      await tryIt(t.id, async () => {
        const m = await call(env, 'POST', `/channels/${t.thread}/messages`,
          msg(`<@${t.owner}> here’s the reminder you asked for: **${t.title}**, due ${say(t.due)}.`, { ping: [t.owner], rows: buttons(t) }));
        if (t.nudge) await tryIt('old reminder', () => call(env, 'DELETE', `/channels/${t.thread}/messages/${t.nudge}`));
        await change(env, t, { snooze: null, nudge: m.id, stage: Math.max(t.stage, dueStage(t, now)) });
      });
    }
  }

  const hour = local(now).h;
  if (hour < 9 || hour >= 21 || (s.paused && +s.paused > now)) return;
  await tryIt('repeats', () => repeats(env, s, now, call, () => left));
  if ((today + 4) % 7 === 0 && +s.summary !== today && s.exec) await tryIt('summary', () => summary(env, s, now, call));

  const people = Object.fromEntries((await all(env, 'SELECT * FROM members')).map((p) => [p.id, p]));
  const leads = Object.fromEntries((await all(env, 'SELECT * FROM leads')).map((l) => [l.team, l.lead]));
  const free = (id) => people[id]?.last_ping !== today && !(people[id]?.away > now);
  const check = new Map(); // task id -> whether it still needs a reminder, after looking at the post itself
  const inbox = new Map(), fresh = new Set(); // fresh: reminders sent just now, which mustn't be cleaned up yet
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    for (const x of plan(t, now, { lead: leads[t.team], gone: (id) => !!people[id]?.gone, out: (id) => people[id]?.away > now })) {
      if (!free(x.to)) continue;
      if (!inbox.has(x.to)) inbox.set(x.to, []);
      inbox.get(x.to).push({ ...x, t });
    }
  }

  for (const [to, list] of inbox) {
    list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.t.due - b.t.due);
    const send = [];
    for (const x of list.slice(0, 5)) {
      if (left < 7) return;
      const key = `${x.t.id}:${x.kind}`;
      if (!check.has(key)) check.set(key, await tryIt(x.t.id, () => stillNeeded(env, x, threads, tags, s, now, call)));
      if (check.get(key) && !(x.kind === 'nag' && x.t.talked?.has(to))) send.push(x);
    }
    if (!send.length) continue;
    const [first, ...rest] = send, { t } = first, to_ = [to];
    // Others on this task with nothing else today share this message instead of getting their own
    for (const [id, l] of inbox) {
      if (id !== to && l.length === 1 && l[0].t.id === t.id && l[0].kind === first.kind && !rest.length && !(first.kind === 'nag' && t.talked?.has(id))) { to_.push(id); inbox.delete(id); }
    }
    const text = [`${to_.map((id) => `<@${id}>`).join(' ')} ${LINE[first.kind](t, now)}`, ...(rest.length ? ['', 'Also:'] : []),
      ...rest.map((x) => `• ${LINE[x.kind](x.t, now)} <#${x.t.thread}>`)].join('\n');
    await tryIt(to, async () => {
      const m = await call(env, 'POST', `/channels/${t.thread}/messages`, msg(text, { ping: to_, rows: buttons(t) }));
      await env.DB.batch([
        ...to_.map((id) => env.DB.prepare('INSERT INTO members (id, last_ping) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET last_ping = excluded.last_ping').bind(id, today)),
        env.DB.prepare('UPDATE posts SET nudge = ? WHERE id = ?').bind(m.id, t.id),
        ...send.filter((x) => Object.keys(x.set).length).map((x) => env.DB.prepare(
          `UPDATE posts SET ${Object.keys(x.set).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(x.set), x.t.id)),
      ]);
      if (t.nudge && !fresh.has(t.nudge)) await tryIt('old reminder', () => call(env, 'DELETE', `/channels/${t.thread}/messages/${t.nudge}`));
      fresh.add(t.nudge = m.id);
    });
  }
}

// Someone changed the tag or title themselves, the way the guide taught them. Go with it.
async function byHand(env, t, th, tags, s, now, call) {
  const has = (k) => tags[STATUS[k]] && (th.applied_tags ?? []).includes(tags[STATUS[k]]);
  if (has('done')) return change(env, t, { status: 'done', closed: now, dirty: 1 });
  if (has('doing') && ['todo', 'waiting'].includes(t.status)) await change(env, t, working(t, now));
  if (has('waiting') && ['todo', 'doing'].includes(t.status)) await change(env, t, waitFor(null, 'not said', now));
  if (th.name !== t.name) {
    const r = readTitle(th.name, now);
    const moved = r?.due && (dayNum(r.due) !== dayNum(t.due) || (r.timed && r.due !== t.due));
    await change(env, t, {
      name: th.name, ...(r && { title: r.title }),
      ...(moved && { due: r.due, moves: t.moves + 1, clock: t.status === 'todo' ? now : r.due, nag: 0, stage: dueStage({ ...t, due: r.due }, now), dirty: 1 }),
    });
    const lead = moved && (await all(env, 'SELECT lead FROM leads WHERE team = ?', t.team ?? ''))[0]?.lead;
    if (lead && !ids(t).includes(lead)) {
      await call(env, 'POST', `/channels/${t.thread}/messages`, msg(`<@${lead}> this was moved to **${say(r.due)}** by editing the title.`, { ping: [lead] }));
    }
  }
}

// Posts people made without the bot
async function adopt(env, s, threads, now, call, left) {
  const known = new Set((await all(env, 'SELECT thread FROM posts UNION SELECT thread FROM seen')).map((r) => r.thread));
  const tags = JSON.parse(s.tags ?? '{}');
  for (const th of threads.values()) {
    // Posts from before the bot was set up are left alone. /task inside one picks it up.
    if (SENT_AT(th.id) < +(s.since ?? Infinity)) continue;
    if (known.has(th.id) || (th.flags & 2) || (th.applied_tags ?? []).includes(tags.Done) || left() < 20) continue;
    // Give the person a minute to finish, and don't race a post the bot is making right now
    if (Date.now() - SENT_AT(th.id) < 6e4) continue;
    try {
      const r = readTitle(th.name, now);
      const start = await call(env, 'GET', `/channels/${th.id}/messages/${th.id}`);
      // Match the names in the title to the people tagged in the post, since others may be tagged too
      const tagged = (start.mentions ?? []).filter((u) => !u.bot), full = (u) => u.member?.nick ?? u.global_name ?? u.username;
      const named = (r?.owner ?? '').split(/\s*(?:\+|&|,|\band\b)\s*/i).map((n) => tagged.find((u) => n && full(u).toLowerCase().includes(n.toLowerCase().split(' ')[0]))).filter(Boolean);
      const on = [...new Set(named.length ? named : tagged.slice(0, 1))].map((u) => ({ id: u.id, name: full(u) }));
      if (!r?.due || !on.length) {
        await call(env, 'POST', `/channels/${th.id}/messages`, msg(`<@${th.owner_id}> I can’t tell ${!r?.due ? 'when this is due' : 'who’s doing this'}, so I won’t remind anyone about it.`,
          { ping: [th.owner_id], rows: [row(button('Add the details', `adopt:${th.id}`, 1))] }));
        await run(env, 'INSERT OR IGNORE INTO seen VALUES (?)', th.id);
        continue;
      }
      const team = teamsIn(s).find((n) => (th.applied_tags ?? []).includes(tags[n])) ?? null;
      const t = {
        id: crypto.randomUUID().slice(0, 8), thread: th.id, title: r.title, name: th.name, ...withPeople(on), creator: th.owner_id,
        team, due: r.due, status: on.some((p) => p.id === th.owner_id) || (th.applied_tags ?? []).includes(tags.Doing) ? 'doing' : 'todo', created: now, details: '', fixed: 0,
      };
      t.clock = t.status === 'todo' ? now : t.due;
      if ((th.applied_tags ?? []).includes(tags.Waiting)) Object.assign(t, { status: 'waiting', note: 'not said', clock: now + 2 * DAY });
      t.card = (await call(env, 'POST', `/channels/${th.id}/messages`, msg(card(t), { rows: buttons(t) }))).id;
      await insert(env, t, now);
    } catch (e) { console.error('adopt', th.id, e.message); }
  }
}

// Repeating tasks: put up the next post, and close the last one if it never got done
async function repeats(env, s, now, call, left) {
  for (const r of await all(env, 'SELECT * FROM repeats')) {
    const d = JSON.parse(r.data);
    let due = r.next;
    while (due <= now) due = nextDue(due, r.every, d.dom); // skips anything that fell in a break
    if (dayNum(due) - AHEAD[r.every] > dayNum(now) || left() < 14) continue;
    const gone = new Set((await all(env, 'SELECT id FROM members WHERE gone = 1')).map((p) => p.id));
    const people = d.people.filter((p) => !gone.has(p.id));
    if (!people.length) {
      await run(env, 'DELETE FROM repeats WHERE id = ?', r.id);
      await call(env, 'POST', `/channels/${s.exec}/messages`, msg(`**${d.title}** stopped repeating, because nobody on it is in the server anymore.`));
      continue;
    }
    // Move the date on first. If that came second and failed, the same post would go up every 5 minutes.
    await run(env, 'UPDATE repeats SET next = ? WHERE id = ?', nextDue(due, r.every, d.dom), r.id);
    try { await makePost(env, { ...d, people, due, repeat: r.id, again: true }, s, now, call); } catch (e) {
      await run(env, 'UPDATE repeats SET next = ? WHERE id = ?', due, r.id);
      throw e;
    }
    for (const old of await all(env, `SELECT * FROM posts WHERE repeat = ? AND ${OPEN} AND due < ?`, r.id, now)) {
      await change(env, old, { status: 'missed', closed: now, waiting_on: null, dirty: 1 });
      await sync(env, old, s, call);
    }
  }
}

// Before bothering anyone, look at the post. It may be closed, or they may have already answered in it.
async function stillNeeded(env, { t, kind }, threads, tags, s, now, call) {
  if (!threads.has(t.thread)) { // Discord hides quiet posts after a while. That doesn't mean it's done.
    try {
      const th = await call(env, 'GET', `/channels/${t.thread}`);
      if ((th.applied_tags ?? []).includes(tags.Done)) { await change(env, t, { status: 'done', closed: now }); return false; }
    } catch (e) {
      if (e.status !== 404) throw e;
      await change(env, t, { status: 'cancelled', closed: now, dirty: 0 });
      return false;
    }
  }
  if (kind !== 'nag' && kind !== 'boss') return true;
  const holders = t.waiting_on ? [t.waiting_on] : pending(t), [holder] = holders;
  if (holders.length === 1) try { await call(env, 'GET', `/guilds/${env.GUILD_ID}/members/${holder}`); } catch (e) {
    if (e.status !== 404) throw e;
    await setMember(env, holder, 'gone', 1);
    return false;
  }
  const msgs = await call(env, 'GET', `/channels/${t.thread}/messages?limit=50`), skips = testing(env) ? JSON.parse(s.skips ?? '[]') : [];
  // In test mode, a message belongs to whatever day /skip had made it when it was written
  const when = (m) => SENT_AT(m.id) + (skips.findLast(([w]) => w <= SENT_AT(m.id))?.[1] ?? 0);
  if (t.solo && !t.waiting_on) { // everyone does their own, so a reply only counts for whoever wrote it
    const need = kind === 'boss' ? 2 : 1, said = new Map();
    for (const id of holders) { const m = msgs.find((x) => x.author.id === id); if (m && dayNum(now) - dayNum(Math.max(t.clock, when(m) + DAY)) < need) said.set(id, when(m)); }
    t.talked = new Set(said.keys());
    if (said.size < holders.length) return true;
    await change(env, t, { heard: Math.min(...said.values()) }); // everyone left has said something, so wait like any other reply
    return false;
  }
  const last = msgs.find((m) => holders.includes(m.author.id));
  if (!last) return true;
  const heard = when(last);
  if (heard <= (t.heard ?? 0)) return true;
  if (t.status === 'todo' && heard > t.created) {
    await change(env, t, { ...working(t, now), heard });
    return false;
  }
  await change(env, t, { heard });
  return quiet(t, now) >= (kind === 'boss' ? 2 : 1);
}

async function summary(env, s, now, call) {
  const tasks = await all(env, `SELECT * FROM posts WHERE ${OPEN} ORDER BY due`);
  const done = (await all(env, `SELECT id FROM posts WHERE status = 'done' AND closed > ?`, now - 7 * DAY)).length;
  const line = (t) => `• <#${t.thread}> ${mention(pending(t))}${t.waiting_on ? `, waiting on <@${t.waiting_on}>` : ''}`;
  const late = tasks.filter((t) => isLate(t, now)), rest = tasks.filter((t) => !isLate(t, now));
  const missed = await all(env, `SELECT * FROM posts WHERE status = 'missed' AND closed > ?`, now - 7 * DAY);
  const parts = [
    ['Late', late], ['Missed this week', missed], ['Waiting on someone', rest.filter((t) => ['waiting', 'check'].includes(t.status))],
    ['Nobody’s picked up', rest.filter((t) => t.status === 'todo' && now - t.created > 2 * DAY)],
    ['Due this week', rest.filter((t) => t.status === 'doing' && t.due < now + 7 * DAY)],
  ].filter(([, l]) => l.length).map(([name, l]) => `**${name}**\n${l.slice(0, 7).map(line).join('\n')}${l.length > 7 ? `\nand ${l.length - 7} more` : ''}`);
  if (parts.length || done) {
    await call(env, 'POST', `/channels/${s.exec}/messages`, msg([`**This week’s tasks** (${done} finished this week)`, ...parts].join('\n\n')));
  }
  await set(env, 'summary', dayNum(now));
}
