import { button, choice, discord, field, form, hidden, label, msg, nameOf, person, picked, reply, row, text } from './discord.js';
import { at, crew, dayChoices, dayNum, ids, isLate, local, nextDue, parseWhen, pending, readTitle, say } from './logic.js';
import { OPEN, STATUS, all, buttons, change, clockNow, isOpen, makePost, mention, newDue, one, run, set, setMember, settings, sync, teamsIn, testing, waitFor, withPeople, working } from './store.js';
import { register, tick } from './tick.js';
import { mapLink, mapPage } from './map.js';

const WHEN_HELP = 'I couldn’t read that date. Try “friday 9pm”, “12/11”, “next tues at 5” or “in 3 days”. It has to be in the future, and a weekday and a date have to match.';
// Discord forms have no calendar, so a dropdown of the next 25 days is the backup
const dayMenu = (id, now) => ({ type: 3, custom_id: id, placeholder: 'Or pick a day (due 9 PM)', options: dayChoices(now) });
const badDate = (pickId, now, again) => hidden(`${WHEN_HELP} Or pick a day:`, [row(dayMenu(pickId, now)), row(again)]);
const TEAMS = ['Seminars', 'Operations', 'Funds', 'Media', 'Tutoring', 'Outreach', 'MCatalyst'];
const isAdmin = (i) => (BigInt(i.member.permissions ?? 0) & 0x28n) !== 0n; // Administrator or Manage Server

const taskForm = (id, s, d = {}) => form(id, d.heading ?? 'Add a task',
  text('what', 'What needs to get done?', { value: d.what, max: 70 }),
  person('who', 'Who’s doing it?', { value: d.who, many: true, description: 'Pick more than one if they’re working on it together' }),
  text('due', 'When is it due?', { value: d.due, hint: 'fri 5pm, 12/26, next tues, end of week, in 3 days', max: 60 }),
  choice('team', 'Which team?', teamsIn(s), d.team),
  text('details', 'What does done look like? (optional)', { value: d.details, long: true, optional: true, hint: 'One sentence, plus any links', max: 800 }));

// ---------- slash commands ----------
async function command(env, i, ctx) {
  const o = Object.fromEntries((i.data.options ?? []).map((x) => [x.name, x.value]));
  const s = await settings(env), now = clockNow(env, s), me = i.member.user.id;

  switch (i.data.name) {
    case 'task': {
      if (!s.forum) return hidden('An admin needs to run `/setup` first.');
      const team = (await one(env, 'SELECT team FROM members WHERE id = ?', me))?.team;
      // Run inside an existing post, it fills in that post instead of making a new one
      const here = i.channel?.parent_id === s.forum ? i.channel_id : '';
      if (here && await one(env, 'SELECT id FROM posts WHERE thread = ?', here)) return hidden('I’m already keeping track of this one.');
      // In an old post, start from its title. Old titles come in too many shapes to trust a date from them.
      const what = here && (readTitle(i.channel.name ?? '', now)?.title ?? i.channel.name ?? '').slice(0, 70);
      return taskForm(`new:${o.fixed ? 1 : 0}:${o.check ?? ''}:${here}:${here ? '' : o.repeat ?? ''}:${o.each ? 1 : ''}`, s, { team, ...(here && { what, heading: 'Track this post' }) });
    }
    case 'tasks': return hidden(await listTasks(env, o, me, now));
    case 'map': return hidden(`The club map shows what every team is working on: ${await mapLink(env, i.origin)}\nAnyone with this link can read it, so keep it inside M-CATS.`);
    case 'away': {
      if (o.everyone && !isAdmin(i)) return hidden('Only admins can pause the whole club.');
      const back = /^back$/i.test(o.until.trim()), until = back ? 0 : parseWhen(o.until, now, 23);
      if (until === null) return hidden(WHEN_HELP);
      if (o.everyone) {
        await set(env, 'paused', until);
        return hidden(back ? 'Reminders are back on for everyone.' : `No reminders for anyone until ${say(until)}. Due dates haven’t moved.`);
      }
      const before = await one(env, 'SELECT away, team FROM members WHERE id = ?', me);
      await setMember(env, me, 'away', until);
      if (back) {
        if (before?.away > now) await tellExec(env, s, `<@${me}> is back.`);
        return hidden('Welcome back. Your reminders are on again.');
      }
      const open = (await all(env, `SELECT * FROM posts WHERE ${OPEN} ORDER BY due`)).filter((t) => pending(t).includes(me));
      const mine = open.filter((t) => t.due <= until).slice(0, 15);
      // Their lead is whoever leads the teams their open tasks are in, or the last team they added a task for
      const teams = open.length ? open.map((t) => t.team) : [before?.team];
      const leads = (await all(env, 'SELECT * FROM leads')).filter((l) => teams.includes(l.team) && l.lead !== me).map((l) => l.lead);
      const told = await tellExec(env, s, `${leads.length ? `${[...new Set(leads)].map((l) => `<@${l}>`).join(' ')} ` : ''}<@${me}> is away until ${say(until)}.${
        mine.length ? ` Due before then:\n${mine.map((t) => `• <#${t.thread}>`).join('\n')}` : ' Nothing of theirs is due before then.'}`, leads);
      return hidden(`I won’t ping you until ${say(until)}. ${told ? `I let ${leads.length ? 'your lead' : 'exec'} know.` : 'I couldn’t let your lead know, so please message them.'}${mine.length
        ? ` These are due before then, so move them or hand them off if you need to:\n${mine.map((t) => `• <#${t.thread}>`).join('\n')}` : ' Nothing of yours is due before then.'}`);
    }
    case 'lead':
      await run(env, 'INSERT INTO leads VALUES (?, ?) ON CONFLICT(team) DO UPDATE SET lead = excluded.lead', o.team, o.who);
      return hidden(`<@${o.who}> leads ${o.team}.`);
    case 'setup':
      ctx.waitUntil(setup(env, i, o));
      return { type: 5, data: { flags: 64 } };
    case 'skip': {
      if (!testing(env)) return hidden('This only works in test mode.');
      const then = o.days ? at(dayNum(now) + o.days, 9) : Date.now();
      const skip = then - Date.now();
      await set(env, 'skips', JSON.stringify([...JSON.parse(s.skips ?? '[]').slice(-60), [Date.now(), skip]]));
      await set(env, 'skip', skip);
      ctx.waitUntil(tick(env));
      return hidden(`The bot now thinks it’s ${say(then)}.`);
    }
  }
  return hidden('I don’t know that command. Try again in a few minutes.');
}

async function tellExec(env, s, content, ping = []) {
  if (!s.exec) return false;
  try { await discord(env, 'POST', `/channels/${s.exec}/messages`, msg(content, { ping })); return true; } catch (e) { console.error(e.message); return false; }
}

async function listTasks(env, o, me, now) {
  const who = o.who ?? me;
  const list = await all(env, `SELECT * FROM posts WHERE ${OPEN} ORDER BY due LIMIT 150`);
  const leads = (await all(env, 'SELECT * FROM leads')).filter((l) => l.lead === who).map((l) => l.team);
  const line = (t) => `• <#${t.thread}>${isLate(t, now) ? ' **late**' : ''}${t.status === 'waiting' ? ', waiting' : t.status === 'todo' ? ', not picked up' : ''}`;
  const parts = o.everyone ? [['All open tasks', list]] : [
    [who === me ? 'Your tasks' : `<@${who}>’s tasks`, list.filter((t) => pending(t).includes(who))],
    [who === me ? 'Waiting on you' : 'Waiting on them', list.filter((t) => t.waiting_on === who)],
    ...leads.map((n) => [`Rest of ${n}`, list.filter((t) => t.team === n && !pending(t).includes(who) && t.waiting_on !== who)])];
  const shown = parts.filter(([, l]) => l.length);
  if (!shown.length) return 'Nothing open.';
  return shown.map(([name, l]) => `**${name}**\n${l.slice(0, 25).map(line).join('\n')}${l.length > 25 ? `\nand ${l.length - 25} more` : ''}`).join('\n\n');
}

const answer = (env, i, content, rows) => discord(env, 'PATCH', `/webhooks/${env.APP_ID}/${i.token}/messages/@original`, msg(content, { rows }));

async function setup(env, i, o) {
  try {
    let forum;
    if (o.tasks) forum = await discord(env, 'GET', `/channels/${o.tasks}`);
    else {
      forum = await discord(env, 'POST', `/guilds/${env.GUILD_ID}/channels`, {
        name: 'task-posts', type: 15, default_auto_archive_duration: 10080,
        available_tags: [...new Set(Object.values(STATUS)), 'Checking', ...TEAMS].map((name) => ({ name })),
      });
    }
    const tags = Object.fromEntries(forum.available_tags.map((t) => [t.name, t.id]));
    const missing = [...new Set(Object.values(STATUS))].filter((n) => !tags[n]);
    if (missing.length) return await answer(env, i, `<#${forum.id}> needs these tags first: ${missing.join(', ')}. Add them, then run this again.`);
    if (!teamsIn({ tags: JSON.stringify(tags) }).length) return await answer(env, i, `<#${forum.id}> needs a tag for each team. Add them, then run this again.`);
    await set(env, 'tags', JSON.stringify(tags));
    await set(env, 'forum', forum.id);
    if (!(await settings(env)).since) await set(env, 'since', Date.now());
    await set(env, 'exec', o.exec);
    await answer(env, i, `Tasks go in <#${forum.id}> and the Sunday list goes in <#${o.exec}>. Next, set each team’s lead with \`/lead\`.`);
    await register(env, await settings(env));
  } catch (e) {
    console.error(e);
    await answer(env, i, `That didn’t work. ${e.message}`);
  }
}

// ---------- adding a task ----------
async function submitTask(env, i, ctx) {
  const s = await settings(env), now = clockNow(env, s), me = i.member.user.id;
  const d = Object.fromEntries(['what', 'due', 'team', 'details'].map((k) => [k, field(i, k)]));
  d.who = picked(i, 'who');
  if (!testing(env) && d.who.some((id) => i.data.resolved?.users?.[id]?.bot)) return hidden('One of those is a bot. Run `/task` again and pick people.');
  d.people = d.who.map((id) => ({ id, name: nameOf(i, id) }));
  return finishTask(env, i, ctx, { ...d, id: i.data.custom_id }, parseWhen(d.due, now), s, now, me);
}

async function finishTask(env, i, ctx, d, due, s, now, me) {
  const [, fixed, checker, thread, repeat, solo] = d.id.split(':');
  if (!due) { // keep what they typed, so a bad date doesn't cost them the whole form
    await set(env, `draft:${me}`, JSON.stringify(d));
    return badDate('draftday:', now, button('Fix the date', 'draft:', 1));
  }
  if (thread && await one(env, 'SELECT id FROM posts WHERE thread = ?', thread)) return hidden('I’m already keeping track of this one.');
  ctx.waitUntil(createTask(env, i, {
    title: d.what, details: d.details, team: d.team, people: d.people, creator: me,
    fixed: +fixed, checker: checker || null, solo: solo && d.people.length > 1 ? 1 : 0, due, thread, every: repeat,
  }, s, now, me));
  return { type: 5, data: { flags: 64 } };
}

async function createTask(env, i, d, s, now, me) {
  let said;
  try {
    if (d.every) {
      d.repeat = crypto.randomUUID().slice(0, 8);
      const { title, details, team, people, creator, fixed, checker, solo } = d, dom = local(d.due).d;
      await run(env, 'INSERT INTO repeats VALUES (?, ?, ?, ?)', d.repeat, d.every, nextDue(d.due, d.every, dom),
        JSON.stringify({ title, details, team, people, creator, fixed, checker, solo, dom }));
    }
    let t;
    try { t = await makePost(env, d, s, now); } catch (e) {
      if (d.repeat) await run(env, 'DELETE FROM repeats WHERE id = ?', d.repeat);
      throw e;
    }
    for (const id of ids(t)) await setMember(env, id, 'gone', 0);
    if (d.thread) await sync(env, t, s);
    await setMember(env, me, 'team', t.team);
    await run(env, 'DELETE FROM settings WHERE key = ?', `draft:${me}`);
    // So they hear about replies
    await discord(env, 'PUT', `/channels/${t.thread}/thread-members/${me}`).catch((e) => console.error(e.message));
    const away = (await all(env, 'SELECT id, away FROM members WHERE away > ?', now)).filter((p) => p.id !== me && ids(t).includes(p.id));
    said = `Added <#${t.thread}>, due ${say(t.due)}${d.every ? `, then ${d.every}` : ''}.${away.map((p) => ` <@${p.id}> is away until ${say(p.away)}.`).join('')}`;
  } catch (e) {
    console.error(e);
    said = `That didn’t work, so nothing is being tracked. ${e.message}`;
  }
  await answer(env, i, said);
}

// ---------- buttons ----------
async function press(env, i, ctx) {
  const [action, id, extra] = i.data.custom_id.split(':'), me = i.member.user.id;
  const s = await settings(env), now = clockNow(env, s);
  if (action === 'draft') {
    const d = s[`draft:${me}`];
    return d ? taskForm(JSON.parse(d).id, s, JSON.parse(d)) : hidden('I don’t have that one anymore. Use `/task` to start over.');
  }
  if (action === 'draftday') {
    const d = s[`draft:${me}`], pick = +i.data.values[0];
    return d ? finishTask(env, i, ctx, JSON.parse(d), pick > now ? pick : null, s, now, me) : hidden('I don’t have that one anymore. Use `/task` to start over.');
  }
  if (action === 'adopt') return taskForm(`new:0::${id}::`, s);

  const t = await one(env, 'SELECT * FROM posts WHERE id = ?', id);
  if (!t) return hidden('I can’t find that task.');
  const lead = (await one(env, 'SELECT lead FROM leads WHERE team = ?', t.team ?? ''))?.lead;
  const on = ids(t), owner = on.includes(me), boss = isAdmin(i) || me === lead || (me === t.creator && !owner);
  // Who else to bring in: the team lead, or whoever asked for it. Someone who's away only if there's nobody else.
  const others = [lead, t.creator].filter((x) => x && !on.includes(x));
  const away = new Set((await all(env, 'SELECT id FROM members WHERE away > ?', now)).map((p) => p.id));
  const other = others.find((x) => !away.has(x)) ?? others[0] ?? null;
  const tell = owner ? [t.creator] : on; // whoever wasn't the one tapping
  const save = async (fields) => { await change(env, t, { dirty: 1, ...fields }); ctx.waitUntil(sync(env, t, s)); };
  const quietly = { type: 6 }; // the card and tag change, and nothing new is posted

  if (action === 'stop') {
    if (!boss && me !== t.creator) return hidden('Only the lead or whoever set this up can stop it repeating.');
    await run(env, 'DELETE FROM repeats WHERE id = ?', t.repeat ?? '');
    await run(env, 'UPDATE posts SET repeat = NULL WHERE repeat = ?', t.repeat ?? '');
    await save({ repeat: null });
    return reply(`<@${me}> stopped this from repeating.`);
  }
  if (!isOpen(t)) {
    if (action !== 'reopen') return hidden('This one’s already closed.');
    if (!owner && !boss) return hidden(`Ask ${mention(on)} to reopen it.`);
    await save({ ...working(t, now), closed: null, people: JSON.stringify(crew(t).map(({ id, name }) => ({ id, name }))) });
    return reply(`<@${me}> reopened this.${isLate(t, now) ? ' It’s past the due date, so pick a new one.' : ''}`, { ping: owner ? [] : on });
  }
  const helper = me === t.waiting_on;
  const allowed = owner || (action === 'take' ? me === extra
    : ['unstuck', 'good', 'fix', 'fixed'].includes(action) ? helper || boss
    : ['done', 'more', 'moved', 'unstuck', 'menu', 'handoff', 'handed', 'cancel', 'edit', 'edited'].includes(action) && boss);
  if (!allowed) return hidden(`This is ${mention(on)}’s task. If you have something for them, reply here.`);

  switch (action) {
    case 'got':
      if (t.status === 'todo') await save(working(t, now));
      return quietly;

    case 'done':
      if (t.solo && owner) {
        // One database step, so two people tapping at once both count
        await run(env, `UPDATE posts SET people = json_set(people, '$[${on.indexOf(me)}].done', 1) WHERE id = ?`, id);
        Object.assign(t, await one(env, 'SELECT * FROM posts WHERE id = ?', id));
        if (pending(t).length) { await save({}); return hidden(`Got it, you’re done. ${pending(t).length} to go.`); }
        await save({ status: 'done', closed: now });
        return reply('Everyone’s done. Nice work.');
      }
      if (t.checker && me !== t.checker && t.status !== 'check') {
        await save({ ...working(t, now), status: 'check', waiting_on: t.checker, clock: now });
        return reply(`<@${t.checker}>, this is ready for you to check.`, { ping: [t.checker], rows: buttons(t) });
      }
      if (t.status === 'check' && me !== t.checker && !boss) return hidden(`<@${t.checker}> still needs to check this.`);
      // falls through
    case 'good':
      if (action === 'good' && me !== t.checker && !boss) return hidden(`<@${t.checker}> needs to be the one to check it.`);
      await save({ status: 'done', closed: now, waiting_on: null });
      return reply(`Done. Nice work${owner ? '' : `, ${mention(on)}`}.`); // they all follow the post, so no ping
    case 'fix': return form(`fixed:${id}`, 'Needs changes', text('what', 'What needs to change?', { long: true, max: 800 }));
    case 'fixed':
      await save(working(t, now));
      return reply(`${mention(on)}, this needs a few changes: ${field(i, 'what')}`, { ping: on });

    case 'more':
      if (t.solo && !boss) return hidden('Everyone has the same date on this one. If you need longer, say so here.');
      if (t.fixed) return hidden('This date can’t move. Ask for help instead.');
      // One move is free. After that they talk to someone, unless there's nobody to talk to.
      if (t.moves && !boss && other) {
        return hidden('You’ve already moved this once. What would help most?', [row(
          button('Someone to help', `stuck:${id}`), button('Make it smaller', `smaller:${id}`), button('Hand it off', `handoff:${id}`))]);
      }
      return form(`moved:${id}`, 'Need more time', text('due', 'New date', { hint: 'fri 5pm, 12/26, next tues, in 3 days', max: 60, optional: true }),
        label('Or pick a day', { ...dayMenu('day', now), placeholder: 'Pick a day', required: false, min_values: 0 }, 'If you type a time above too, I’ll use it'),
        text('why', 'What came up? (optional)', { optional: true }));
    case 'moved': {
      // A typed date, a picked day, or a picked day plus a typed time. The dropdown on the "couldn't read that" reply comes here too.
      const typed = field(i, 'due'), pick = +(field(i, 'day') || i.data.values?.[0] || 0), why = field(i, 'why');
      const p = pick && local(pick);
      const due = pick && typed ? parseWhen(`${p.m}/${p.d} ${typed}`, now) : pick ? (pick > now ? pick : null) : parseWhen(typed, now);
      if (!due) return badDate(`moved:${id}`, now, button('Try again', `more:${id}`, 1));
      if (t.fixed || (t.moves && !boss && other)) return hidden('This one can’t be moved again without talking to someone.');
      const early = due < t.due;
      // Picking a date means they've seen it. Someone else who still owes an answer keeps owing it.
      const took = helper || (owner && t.status === 'todo');
      const next = { ...t, ...(took ? working(t, now) : {}) }, dates = newDue(next, due, now);
      if (['waiting', 'check'].includes(next.status)) for (const k of ['clock', 'nag', 'heard']) delete dates[k];
      await save({ ...(took ? working(t, now) : {}), ...dates, moves: t.moves + (owner && !early ? 1 : 0) });
      // The team lead hears about every move, even the free one
      const heads = lead && lead !== me && !on.includes(lead) ? lead : null;
      return reply(`${heads ? `<@${heads}> ` : ''}<@${me}> moved this to **${say(due)}**.${why ? ` ${why}` : ''}`, { ping: [...tell, heads].filter((x) => x && x !== me) });
    }
    case 'smaller': return form(`shrink:${id}`, 'Make it smaller', text('what', 'What part can you get done?', { long: true }));
    case 'shrink':
      await save(waitFor(other, `OK to make this smaller? ${field(i, 'what')}`, now));
      return reply(`<@${other}>, <@${me}> can get part of this done: ${field(i, 'what')}\nIf that works, tap **Need more time** to set the new date.`, { ping: [other], rows: buttons(t) });

    case 'stuck': return form(`help:${id}`, 'I’m stuck', text('what', 'What do you need?', { long: true }),
      person('who', 'Who from?', { optional: true, description: 'Leave empty if they’re not on this server, like a professor' }));
    case 'help': {
      const who = field(i, 'who') || null, what = field(i, 'what');
      if (on.includes(who)) return hidden(who === me ? 'Pick the person you need something from, or leave it empty.' : 'They’re already on this task, so just ask them here.');
      await save(waitFor(who, what, now));
      if (!who) return reply(`Waiting on: ${what}`);
      return reply(`<@${who}>, <@${me}> needs this from you: ${what}${away.has(who) ? '\nThey’re away right now, so you may want to ask someone else.' : ''}`, { ping: [who], rows: buttons(t) });
    }
    case 'unstuck': {
      if (!['waiting', 'check'].includes(t.status)) return quietly;
      await save(working(t, now));
      return owner ? quietly : reply(`${mention(on)}, you’re good to go. <@${me}> says that’s sorted.`, { ping: on });
    }

    case 'menu':
      return hidden('What do you want to do?', [row(
        ...(!t.solo && owner && t.status !== 'check' ? [button('Ask someone to check', `check:${id}`)] : []),
        ...(owner && on.length === 1 && !isLate(t, now) ? [button('Remind me later', `later:${id}`)] : []),
        ...(t.solo && boss && !t.fixed ? [button('Change the date', `more:${id}`)] : []),
        ...(!t.solo && (owner || on.length === 1) ? [button('Hand it off', `handoff:${id}`)] : []),
        button('Edit', `edit:${id}`)), row(...(t.repeat && (boss || me === t.creator) ? [button('Stop repeating', `stop:${id}`)] : []),
        button('Cancel task', `cancel:${id}`, 4))]);
    case 'check': return form(`checking:${id}`, 'Ask someone to check', person('who', 'Who should check it?'));
    case 'checking': {
      const who = field(i, 'who');
      if (on.includes(who)) return hidden('Pick someone who isn’t on this task.');
      await save({ ...working(t, now), checker: who, status: 'check', waiting_on: who, clock: now });
      return reply(`<@${who}>, <@${me}> finished this and wants you to check it. Tap **Looks good** or **Needs changes**.`, { ping: [who], rows: buttons({ ...t, status: 'check' }) });
    }
    case 'cant': return form(`passed:${id}`, 'I can’t do this', text('why', 'What’s getting in the way?', { hint: 'One line is fine' }));
    case 'passed': {
      const why = field(i, 'why');
      if (on.length > 1) { // the others still have it
        await save(withPeople(crew(t).filter((p) => p.id !== me)));
        return reply(`<@${me}> can’t do this one: ${why}`, { ping: tell.filter((x) => x !== me) });
      }
      if (!other) return hidden('There’s nobody above you on this one, so tap **More** to hand it off or cancel it.');
      await save(waitFor(other, `someone else to do it. ${why}`, now));
      return reply(`<@${other}>, <@${me}> can’t do this one: ${why}\nTap **More**, then **Hand it off**, to give it to someone else.`, { ping: [other], rows: buttons(t) });
    }
    case 'later': return hidden('When should I remind you?', [row({ type: 3, custom_id: `snooze:${id}`, options: [
      ['In 3 hours', '3h'], ['Tomorrow morning', '1d'], ['In 2 days', '2d'], ['Every morning until it’s done', 'daily'], ...(t.daily ? [['Stop the daily reminders', 'stop']] : []),
    ].map(([label, value]) => ({ label, value })) })]);
    case 'snooze': {
      const v = i.data.values[0];
      if (v === 'daily' || v === 'stop') {
        await change(env, t, { daily: v === 'daily' ? 1 : 0, snooze: null });
        return hidden(v === 'daily' ? 'I’ll remind you every morning until it’s done.' : 'No more daily reminders.');
      }
      const n = parseInt(v), when = v.endsWith('h') ? now + n * 36e5 : at(dayNum(now) + n, 9);
      if (when >= t.due) return hidden(`That’s after it’s due (${say(t.due)}). Pick something sooner, or tap **Need more time**.`);
      await change(env, t, { snooze: when });
      return hidden(`OK, I’ll remind you ${say(when)}.`);
    }
    case 'handoff': return form(`handed:${id}`, 'Hand it off', person('who', 'Who could take it?'));
    case 'handed': {
      const who = field(i, 'who'), name = nameOf(i, who);
      if (on.includes(who)) return hidden('They’re already on it.');
      await setMember(env, who, 'gone', 0);
      if (boss && !owner) {
        await save({ ...withPeople([{ id: who, name }]), moves: 0, daily: 0, ...working(t, now), status: 'todo', clock: now });
        return reply(`<@${who}>, this is yours now, due **${say(t.due)}**.`, { ping: [who], rows: buttons(t) });
      }
      return reply(`<@${who}>, can you take this from <@${me}>? It’s due **${say(t.due)}**.`, { ping: [who], rows: [row(button('I’ll take it', `take:${id}:${who}:${me}`, 3))] });
    }
    case 'take': {
      if (me !== extra) return hidden(`This is for <@${extra}>.`);
      const was = i.data.custom_id.split(':')[3];
      if (owner || !on.includes(was)) return hidden('This has already been sorted out.');
      const name = i.member.nick ?? i.member.user.global_name ?? i.member.user.username ?? 'Someone';
      await save({ ...withPeople(crew(t).map((p) => (p.id === was ? { id: me, name } : p))), moves: 0, daily: 0, ...working(t, now) });
      return reply(`<@${me}> has this now.${isLate(t, now) ? ' It’s past the due date, so pick a new one.' : ''}`, { ping: [was] });
    }
    case 'edit': return form(`edited:${id}`, 'Edit the task', text('what', 'What needs to get done?', { value: t.title, max: 70 }),
      person('who', 'Who’s doing it?', { value: on, many: true }), choice('team', 'Which team?', teamsIn(s), t.team), text('details', 'What does done look like? (optional)', { value: t.details, long: true, optional: true, max: 800 }));
    case 'edited': {
      const had = new Map(crew(t).map((p) => [p.id, p])), list = picked(i, 'who').map((id) => had.get(id) ?? { id, name: nameOf(i, id) });
      const added = list.map((p) => p.id).filter((x) => !had.has(x)), fresh = added.length === list.length;
      for (const x of added) await setMember(env, x, 'gone', 0);
      const d = { title: field(i, 'what'), team: field(i, 'team'), details: field(i, 'details') };
      // With all new people on it, someone has to pick it up again
      await save({ ...d, ...withPeople(list), ...(list.length < 2 && { solo: 0 }), ...(fresh && !t.solo && { ...working(t, now), status: added.includes(me) ? 'doing' : 'todo', clock: added.includes(me) ? Math.max(t.due, now) : now }) });
      if (t.repeat) {
        const r = await one(env, 'SELECT data FROM repeats WHERE id = ?', t.repeat);
        if (r) await run(env, 'UPDATE repeats SET data = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(r.data), ...d, solo: t.solo, people: list.map(({ id, name }) => ({ id, name })) }), t.repeat);
      }
      const tell = added.filter((x) => x !== me);
      return tell.length ? reply(`${mention(tell)}, you’re on this now. It’s due **${say(t.due)}**.`, { ping: tell }) : hidden(t.repeat ? 'Saved, and the next ones will match.' : 'Saved.');
    }
    case 'cancel':
      await save({ status: 'cancelled', closed: now, waiting_on: null });
      return reply(`<@${me}> cancelled this.${t.repeat ? ' The next one will still show up.' : ''}`, { ping: [...on, t.creator].filter((x) => x !== me) });
  }
  return hidden('I don’t know that button.');
}

// ---------- entry points ----------
const bytes = (hex) => Uint8Array.from((hex ?? '').match(/../g) ?? [], (b) => parseInt(b, 16));
async function fromDiscord(req, env, body) {
  try {
    const key = await crypto.subtle.importKey('raw', bytes(env.PUBLIC_KEY), 'Ed25519', false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, bytes(req.headers.get('x-signature-ed25519')),
      new TextEncoder().encode(req.headers.get('x-signature-timestamp') + body));
  } catch { return false; }
}

export default {
  async fetch(req, env, ctx) {
    if (req.method !== 'POST') {
      const key = new URL(req.url).pathname.match(/^\/map\/(\w+)$/)?.[1];
      const page = key && await mapPage(env, key, clockNow(env, await settings(env)));
      return page ? new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }) : new Response('ok');
    }
    const body = await req.text();
    if (!await fromDiscord(req, env, body)) return new Response('bad signature', { status: 401 });
    const i = { ...JSON.parse(body), origin: new URL(req.url).origin };
    if (i.type === 1) return Response.json({ type: 1 });
    if (i.guild_id !== env.GUILD_ID) return Response.json(hidden('I only work in the M-CATS server.'));
    try {
      const adding = i.type === 5 && i.data.custom_id.startsWith('new:');
      return Response.json(await (i.type === 2 ? command : adding ? submitTask : press)(env, i, ctx));
    } catch (e) {
      console.error(e);
      return Response.json(hidden('Something broke on my end. Try again in a minute.'));
    }
  },
  scheduled: (_event, env) => tick(env),
};
