import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { tick } from '../src/tick.js';
import { at, dayNum, isLate, nextDue, parseWhen, readTitle, say } from '../src/logic.js';
import { tagsFor, teamsIn } from '../src/store.js';

const NOW = Date.parse('2026-12-07T15:00:00-05:00'); // a Monday
const snow = (ms) => String((BigInt(ms) - 1420070400000n) << 22n);

test('dates', () => {
  const ok = { 'friday 9pm': 'Fri, Dec 11, 9 PM', 'Friday': 'Fri, Dec 11, 9 PM', 'by 12/11 at noon': 'Fri, Dec 11, 12 PM', tomorrow: 'Tue, Dec 8, 9 PM',
    'in 3 days': 'Thu, Dec 10, 9 PM', 'dec 20th 5:30pm': 'Sun, Dec 20, 5:30 PM', '1/5': 'Tue, Jan 5, 9 PM', '2pm': 'Tue, Dec 8, 2 PM',
    '6pm': 'Mon, Dec 7, 6 PM', monday: 'Mon, Dec 7, 9 PM', 'monday 1pm': 'Mon, Dec 14, 1 PM', 'in 2 hours': 'Mon, Dec 7, 5 PM',
    wednesday: 'Wed, Dec 9, 9 PM', thurs: 'Thu, Dec 10, 9 PM', saturday: 'Sat, Dec 12, 9 PM', tues: 'Tue, Dec 8, 9 PM' };
  for (const [k, v] of Object.entries(ok)) assert.equal(say(parseWhen(k, NOW)), v, k);
  for (const k of ['12/5', '2/30', 'soon', 'friday 25pm', 'friday maybe', 'today 1pm', '', 'asap', 'fri 12/26', 'friday or saturday', 'Sohan Parsi', 'Marc', 'the 32nd']) assert.equal(parseWhen(k, NOW), null, k);
  // the many ways people write a date (NOW is Mon Dec 7, 3 PM)
  const more = { firday: 'Fri, Dec 11, 9 PM', thrusday: 'Thu, Dec 10, 9 PM', wendsday: 'Wed, Dec 9, 9 PM', 'tmrw at 5': 'Tue, Dec 8, 5 PM',
    'next friday': 'Fri, Dec 18, 9 PM', 'next tues at 5': 'Tue, Dec 15, 5 PM', '12-11': 'Fri, Dec 11, 9 PM', '2026-12-11': 'Fri, Dec 11, 9 PM',
    '11th of december': 'Fri, Dec 11, 9 PM', 'the 3rd': 'Sun, Jan 3, 9 PM', eod: 'Mon, Dec 7, 9 PM', 'a week from now': 'Mon, Dec 14, 9 PM',
    'in a few days': 'Thu, Dec 10, 9 PM', 'end of the month': 'Thu, Dec 31, 9 PM', eow: 'Fri, Dec 11, 9 PM', 'this weekend': 'Sun, Dec 13, 9 PM',
    'next week': 'Fri, Dec 18, 9 PM', 'monday morning': 'Mon, Dec 14, 9 AM', 'fri by 5:30': 'Fri, Dec 11, 5:30 PM', '17:00 friday': 'Fri, Dec 11, 5 PM',
    'Friday, Dec 11 at 5 PM': 'Fri, Dec 11, 5 PM', '5 p.m. friday': 'Fri, Dec 11, 5 PM', dec11: 'Fri, Dec 11, 9 PM', 'sat 12/26': 'Sat, Dec 26, 9 PM',
    '9 in the morning tomorrow': 'Tue, Dec 8, 9 AM', 'day after tomorrow': 'Wed, Dec 9, 9 PM', 'feburary 3': 'Wed, Feb 3, 9 PM', 'in 2 months': 'Sun, Feb 7, 9 PM' };
  for (const [k, v] of Object.entries(more)) assert.equal(say(parseWhen(k, NOW)), v, k);
  // without slashes, and times written every which way
  const loose = { '12 26': 'Sat, Dec 26, 9 PM', '12 26 5pm': 'Sat, Dec 26, 5 PM', '1226': 'Sat, Dec 26, 9 PM', '12262026': 'Sat, Dec 26, 9 PM',
    '12.26': 'Sat, Dec 26, 9 PM', '12_26': 'Sat, Dec 26, 9 PM', 'december 26 2026': 'Sat, Dec 26, 9 PM', '12-26-2026': 'Sat, Dec 26, 9 PM',
    'tuesday 12 22': 'Tue, Dec 22, 9 PM', 'dec twenty sixth': 'Sat, Dec 26, 9 PM', 'the 26': 'Sat, Dec 26, 9 PM', '26': 'Sat, Dec 26, 9 PM',
    '530pm': 'Mon, Dec 7, 5:30 PM', '5 30 pm': 'Mon, Dec 7, 5:30 PM', '5.30': 'Mon, Dec 7, 5:30 PM', '1700': 'Mon, Dec 7, 5 PM',
    '17h': 'Mon, Dec 7, 5 PM', '5ish': 'Mon, Dec 7, 5 PM', "5 o'clock": 'Mon, Dec 7, 5 PM', '9P': 'Mon, Dec 7, 9 PM', '12 noon': 'Tue, Dec 8, 12 PM',
    'friday 5': 'Fri, Dec 11, 5 PM', 'friday 5 30': 'Fri, Dec 11, 5:30 PM', 'tomorrow 10': 'Tue, Dec 8, 10 PM', 'half past 5': 'Mon, Dec 7, 5:30 PM',
    'quarter to 5': 'Mon, Dec 7, 4:45 PM', 'dec 26 5 30': 'Sat, Dec 26, 5:30 PM', '1130am friday': 'Fri, Dec 11, 11:30 AM', 'jan 5, 2027 at 3': 'Tue, Jan 5, 3 PM' };
  for (const [k, v] of Object.entries(loose)) assert.equal(say(parseWhen(k, NOW)), v, k);
  assert.equal(new Date(at(dayNum(Date.parse('2027-03-14T12:00:00Z')), 9)).toISOString(), '2027-03-14T13:00:00.000Z');
  const r = readTitle('Dec 9 (5 PM) - Jordan Lee - Send my info - again', NOW);
  assert.deepEqual([say(r.due), r.owner, r.title], ['Wed, Dec 9, 5 PM', 'Jordan Lee', 'Send my info - again']);
});

const TAGS = { 'To do': '1', Doing: '2', Waiting: '3', Done: '4', Funds: '5', Seminars: '6' };
async function setup(t) {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a), first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => { db.prepare(sql).run(...args); },
  });
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const hex = (b) => Buffer.from(b).toString('hex');
  const env = { DB: { prepare, batch: async (l) => { for (const x of l) await x.run(); } }, APP_ID: 'app', GUILD_ID: 'g', TEST_MODE: '1', DISCORD_TOKEN: 'x', PAUSE: 0,
    PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', keys.publicKey)) };

  // A tiny pretend Discord
  const threads = new Map(), gone = new Set(), st = { sent: [], fail: null, requests: 0, answer: null };
  let n = 0;
  const newId = () => snow(Date.now() + n++);
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    st.requests++;
    const path = url.split('/v10')[1], body = o.body && JSON.parse(o.body), p = path.split(/[/?]/).slice(1), m = o.method;
    if (st.fail?.(m, path, body)) return new Response('no', { status: 429 });
    const th = threads.get(p[1]);
    if (p[0] === 'webhooks') { st.answer = body; return Response.json({}); }
    if (p[0] === 'guilds' && p[2] === 'threads') return Response.json({ threads: [...threads.values()].filter((x) => !x.archived).map((x) => ({ ...x, last_message_id: x.messages.at(-1)?.id })) });
    if (p[0] === 'guilds' && p[2] === 'members') return gone.has(p[3]) ? new Response('', { status: 404 }) : Response.json({});
    if (p[0] === 'guilds' && p[2] === 'channels') return Response.json({ id: 'F', available_tags: body.available_tags.map((x, k) => ({ ...x, id: String(k + 1) })) });
    if (path === '/channels/F') return Response.json({ id: 'F', available_tags: Object.entries(TAGS).map(([name, id]) => ({ name, id })) });
    if (path === '/channels/F/threads') {
      const id = newId();
      threads.set(id, { id, parent_id: 'F', name: body.name, applied_tags: body.applied_tags, owner_id: 'bot', messages: [{ id, author: { id: 'bot' }, ...body.message }] });
      return Response.json({ id });
    }
    if (p[0] === 'applications' || p[2] === 'thread-members') return Response.json({});
    if (p[0] === 'channels' && p[1] === 'E') { st.sent.push(body); return Response.json({ id: newId() }); }
    if (!th) return new Response('gone', { status: 404 });
    if (p[2] === 'messages') {
      if (m === 'GET') return Response.json(p[3] && !p[3].startsWith('limit') ? th.messages.find((x) => x.id === p[3]) : [...th.messages].reverse());
      if (m === 'POST') { const x = { id: newId(), author: { id: 'bot' }, ...body, thread: th.id }; th.messages.push(x); th.archived = false; st.sent.push(x); return Response.json(x); }
      const k = th.messages.findIndex((x) => x.id === p[3]);
      if (k < 0) return new Response('', { status: 404 });
      if (m === 'DELETE') th.messages.splice(k, 1); else Object.assign(th.messages[k], body);
      return Response.json({});
    }
    if (m === 'PATCH') Object.assign(th, body);
    return Response.json(th);
  });

  const call = async (i, { signed = true } = {}) => {
    t.mock.timers.tick(1000);
    const body = JSON.stringify({ guild_id: 'g', token: 'tok', ...i }), wait = [];
    const sig = await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode('1' + (signed ? body : 'no')));
    const r = await worker.fetch(new Request('https://x', { method: 'POST', body, headers: { 'x-signature-ed25519': hex(sig), 'x-signature-timestamp': '1' } }), env, { waitUntil: (p) => wait.push(p) });
    await Promise.all(wait);
    return r.status === 200 ? r.json() : r.status;
  };
  const member = (id) => ({ user: { id, username: id }, permissions: id === 'boss' ? '32' : '0' });
  const slash = (who, name, o = {}) => call({ type: 2, member: member(who), data: { name, options: Object.entries(o).map(([name, value]) => ({ name, value })) } });
  const press = (who, custom_id, values) => call({ type: 3, member: member(who), data: { custom_id, values } });
  const fill = (who, custom_id, f) => call({ type: 5, member: member(who), data: { custom_id, resolved: { users: Object.fromEntries(['lara', 'lee', 'nihal', 'boss'].map((u) => [u, { username: u }])) },
    components: Object.entries(f).map(([custom_id, v]) => ({ type: 18, component: Array.isArray(v) ? { custom_id, values: v } : { custom_id, value: v } })) } });
  const last = () => db.prepare('SELECT * FROM posts ORDER BY rowid DESC').get();
  const b = { env, st, threads, gone, call, slash, press, fill, last, newId, db,
    post: () => threads.get(last().thread), tags: () => threads.get(last().thread).applied_tags.join(),
    write: (who, text = 'hi') => t.mock.timers.tick(1000) ?? threads.get(last().thread).messages.push({ id: newId(), author: { id: who }, content: text }),
    add: async (o = {}, by = 'boss', opts = '0:') => {
      const { who = 'lara', what = 'Receipts', due = 'friday', details = '' } = o;
      const r = await fill(by, `new:${opts}:`, { what, who: [who].flat(), due, team: ['Funds'], details });
      st.sent = [];
      return r.data?.content ? r : last();
    },
    skip: async (days = 1) => { st.sent = []; st.requests = 0; await slash('boss', 'skip', { days }); assert.ok(st.requests <= 50, `${st.requests} requests`); return pings(); } };
  const pings = () => st.sent.map((m) => m.allowed_mentions.users.join() || 'list');
  await slash('boss', 'setup', { tasks: 'F', exec: 'E' });
  await slash('boss', 'lead', { team: 'Funds', who: 'lee' });
  return b;
}
const says = (r, re) => assert.match(r.data.content, re);

test('rejects anything not signed by Discord', async (t) => {
  const b = await setup(t);
  assert.equal(await b.call({ type: 1 }, { signed: false }), 401);
  assert.deepEqual(await b.call({ type: 1 }), { type: 1 });
});

test('setup can make the forum, with every tag', async (t) => {
  const b = await setup(t);
  await b.slash('boss', 'setup', { exec: 'E' });
  assert.equal(Object.keys(JSON.parse(b.db.prepare(`SELECT value FROM settings WHERE key = 'tags'`).get().value)).length, 12);
});

test('a task becomes a tagged post, and buttons keep it organized', async (t) => {
  const b = await setup(t);
  assert.equal((await b.slash('boss', 'task')).type, 9);
  const { id } = await b.add();
  assert.equal(b.post().name, 'Dec 11 - lara - Receipts');
  assert.equal(b.tags(), '5,1');
  await b.press('lara', `got:${id}`);
  assert.equal(b.tags(), '5,2');
  await b.fill('lara', `moved:${id}`, { due: '12/15 5pm', why: 'finals' });
  assert.equal(b.post().name, 'Dec 15 (5 PM) - lara - Receipts');
  await b.press('lara', `done:${id}`);
  assert.deepEqual([b.tags(), b.post().archived], ['5,4', true]);
  says(await b.press('lara', `done:${id}`), /already closed/);
  await b.press('lara', `reopen:${id}`);
  assert.deepEqual([b.tags(), b.post().archived], ['5,2', false]);
});

test('a bad date keeps the rest of the form', async (t) => {
  const b = await setup(t), r = await b.add({ due: 'soonish', what: 'Budget' });
  says(r, /couldn’t read/);
  const again = await b.press('boss', 'draft:');
  assert.equal(again.data.components[0].component.value, 'Budget');
  assert.equal(again.data.components[1].component.default_values[0].id, 'lara');
  // or skip retyping and pick a day from the dropdown
  const day = r.data.components[0].components[0].options[3];
  await b.press('boss', 'draftday:', [day.value]);
  assert.deepEqual([b.last().title, say(b.last().due)], ['Budget', 'Thu, Dec 10, 9 PM']);
});

test('need more time: a picked day, with or without a typed time', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: 'friday' });
  const f = await b.press('lara', `more:${id}`), menu = f.data.components[1].component;
  await b.fill('lara', `moved:${id}`, { due: '5pm', day: [menu.options[9].value], why: '' });
  assert.equal(say(b.last().due), 'Wed, Dec 16, 5 PM');
  const bad = await b.fill('lee', `moved:${id}`, { due: 'whenever', why: '' });
  await b.press('lee', `moved:${id}`, [bad.data.components[0].components[0].options[12].value]);
  assert.equal(say(b.last().due), 'Sat, Dec 19, 9 PM');
});

test('never picked up: ask them, then their lead, not the president', async (t) => {
  const b = await setup(t);
  await b.add({ due: '12/20' });
  assert.deepEqual([await b.skip(), await b.skip(), await b.skip()], [['lara'], ['lee'], []]);
});

test('never picked up and now late: start over with them, then the lead', async (t) => {
  const b = await setup(t);
  await b.add({ due: 'wednesday' });
  const log = [];
  for (let d = 0; d < 6; d++) log.push((await b.skip()).sort());
  assert.deepEqual(log, [['lara'], ['lara', 'lee'], ['lara'], ['lee'], [], ['list']]);
});

test('picked up then silent: 3 days out, day of, late, lead, then only the Sunday list', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/15' });
  await b.press('lara', `got:${id}`);
  const log = [];
  for (let d = 8; d <= 20; d++) { const p = await b.skip(); if (p.length) log.push([d, ...p]); }
  assert.deepEqual(log, [[12, 'lara'], [13, 'list'], [15, 'lara'], [16, 'lara'], [17, 'lee'], [20, 'list']]);
  assert.equal(b.post().messages.length, 2, 'old reminders are cleaned up');
});

test('writing in the post counts as speaking up', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: 'tomorrow' });
  await b.press('lara', `got:${id}`);
  await b.skip(1);
  b.write('lara', 'running late, will finish thursday');
  assert.deepEqual([await b.skip(), await b.skip(), await b.skip()], [[], ['lara'], ['lee']]);
});

test('writing in a new post counts as picking it up', async (t) => {
  const c = await setup(t);
  await c.add({ due: '12/20' });
  c.write('lara', 'on it');
  assert.deepEqual(await c.skip(), []);
  assert.equal(c.last().status, 'doing');
});

test('waiting on someone: they get asked, then the lead, not the owner', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/20' });
  await b.press('lara', `got:${id}`);
  says(await b.fill('lara', `help:${id}`, { what: 'the pizza receipt', who: ['lara'] }), /leave it empty/);
  const r = await b.fill('lara', `help:${id}`, { what: 'the pizza receipt', who: ['nihal'] });
  assert.deepEqual(r.data.allowed_mentions.users, ['nihal']);
  assert.equal(b.tags(), '5,3');
  assert.deepEqual([await b.skip(), await b.skip()], [['nihal'], ['lee']]);
  says(await b.press('nihal', `done:${id}`), /lara/);
  assert.deepEqual((await b.press('nihal', `unstuck:${id}`)).data.allowed_mentions.users, ['lara']);
  assert.equal(b.tags(), '5,2');
});

test('waiting on someone outside Discord asks the owner later', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/20' });
  await b.fill('lara', `help:${id}`, { what: 'SGA to approve it' });
  assert.deepEqual([await b.skip(), await b.skip(), await b.skip()], [[], [], ['lara']]);
  assert.match(b.st.sent[0].content, /Heard back/);
});

test('one free move, then the lead is brought in and can set the date', async (t) => {
  const b = await setup(t), { id } = await b.add();
  await b.skip(5);
  says(await b.fill('lara', `moved:${id}`, { due: 'whenever', why: '' }), /couldn’t read/);
  assert.equal(b.last().moves, 0);
  const ok = await b.fill('lara', `moved:${id}`, { due: 'in 5 days', why: 'finals @everyone' });
  assert.deepEqual(ok.data.allowed_mentions, { parse: [], users: ['boss', 'lee'] });
  says(await b.press('lara', `more:${id}`), /already moved/);
  says(await b.fill('lara', `moved:${id}`, { due: 'in 9 days', why: '' }), /without talking/);
  assert.deepEqual((await b.fill('lara', `shrink:${id}`, { what: 'just the pizza ones' })).data.allowed_mentions.users, ['lee']);
  assert.equal((await b.press('lee', `more:${id}`)).type, 9);
  assert.deepEqual((await b.fill('lee', `moved:${id}`, { due: 'in 9 days', why: '' })).data.allowed_mentions.users, ['lara'], 'a lead moving it is not told about it');
  assert.deepEqual([b.last().status, b.last().moves], ['doing', 1]);
});

test('someone with nobody above them can still move their own date', async (t) => {
  const b = await setup(t), { id } = await b.add({ who: 'lee' }, 'lee');
  await b.fill('lee', `moved:${id}`, { due: '12/15', why: '' });
  assert.equal((await b.press('lee', `more:${id}`)).type, 9);
});

test('moving the date does not let a helper off the hook', async (t) => {
  const b = await setup(t), { id } = await b.add();
  await b.fill('lara', `help:${id}`, { what: 'x', who: ['nihal'] });
  await b.fill('lara', `moved:${id}`, { due: '12/20', why: '' });
  assert.equal(b.last().waiting_on, 'nihal');
  assert.deepEqual(await b.skip(), ['nihal']);
});

test('fixed dates get a week’s notice and cannot move', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/17' }, 'boss', '1:');
  await b.press('lara', `got:${id}`);
  says(await b.press('lara', `more:${id}`), /can’t move/);
  says(await b.fill('lara', `moved:${id}`, { due: '12/20', why: '' }), /can’t be moved/);
  assert.deepEqual(await b.skip(3), ['lara']);
});

test('a checker confirms before it closes', async (t) => {
  const b = await setup(t), { id } = await b.add({}, 'boss', '0:nihal');
  assert.deepEqual(tagsFor({ team: 'Funds', status: 'check' }, { tags: JSON.stringify({ ...TAGS, Checking: '9' }) }), ['5', '9']);
  assert.ok(!teamsIn({ tags: JSON.stringify({ ...TAGS, Checking: '9' }) }).includes('Checking'));
  assert.deepEqual((await b.press('lara', `done:${id}`)).data.allowed_mentions.users, ['nihal']);
  assert.equal(b.tags(), '5,3');
  says(await b.press('lara', `good:${id}`), /nihal/);
  says(await b.press('lara', `done:${id}`), /nihal/);
  await b.fill('nihal', `fixed:${id}`, { what: 'add the total' });
  assert.equal(b.last().status, 'doing');
  await b.press('lara', `done:${id}`);
  await b.press('nihal', `good:${id}`);
  assert.equal(b.last().status, 'done');
});

test('the owner can ask someone to check after the task exists', async (t) => {
  const b = await setup(t), { id } = await b.add({});
  await b.press('lara', `got:${id}`);
  const menu = (await b.press('lara', `menu:${id}`)).data.components.flatMap((r) => r.components).map((c) => c.custom_id);
  assert.ok(menu.includes(`check:${id}`));
  says(await b.fill('lara', `checking:${id}`, { who: ['lara'] }), /isn’t on this task/);
  assert.deepEqual((await b.fill('lara', `checking:${id}`, { who: ['nihal'] })).data.allowed_mentions.users, ['nihal']);
  assert.equal(b.last().waiting_on, 'nihal');
  assert.equal(b.tags(), '5,3'); // no Checking tag in this forum, so Waiting
  assert.equal(isLate({ ...b.last(), due: 0 }, Date.now()), false); // finished, so not late while it's checked
  says(await b.press('lara', `good:${id}`), /nihal/);
  await b.press('nihal', `good:${id}`);
  assert.equal(b.last().status, 'done');
});

test('a closed post that a message reopened closes again once it’s quiet', async (t) => {
  const b = await setup(t), { id } = await b.add({});
  await b.press('lara', `done:${id}`);
  t.mock.timers.tick(2 * 36e5);
  b.write('lara', 'sent!');
  b.post().archived = false; // what Discord does when someone writes in a closed post
  await tick(b.env);
  assert.equal(b.post().archived, false); // still talking
  t.mock.timers.tick(61 * 6e4);
  b.post().applied_tags = ['5', '2'];
  await tick(b.env);
  assert.equal(b.post().archived, false); // someone put it back to Doing
  b.post().applied_tags = ['5', '4'];
  await tick(b.env);
  assert.deepEqual([b.last().status, b.post().archived], ['done', true]);
});

test('away people are left alone, and so is everyone during a break', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: 'wednesday' });
  await b.press('lara', `got:${id}`);
  assert.match((await b.slash('lara', 'away', { until: 'friday' })).data.content, /due before then[\s\S]*<#/);
  assert.deepEqual([await b.skip(2), await b.skip(1), await b.skip(2)], [[], [], ['lara']]);
  says(await b.slash('lara', 'away', { until: '1/5', everyone: true }), /Only admins/);
  await b.slash('boss', 'away', { until: '1/5', everyone: true });
  assert.deepEqual(await b.skip(10), []);
  await b.slash('boss', 'away', { until: 'back', everyone: true });
  assert.deepEqual(await b.skip(1), ['lee']);
});

test('going away tells the lead, with what is due', async (t) => {
  const b = await setup(t);
  await b.add({ due: 'wednesday' });
  says(await b.slash('lara', 'away', { until: 'friday' }), /let your lead know/);
  assert.deepEqual(b.st.sent[0].allowed_mentions.users, ['lee']);
  assert.match(b.st.sent[0].content, /<@lara> is away until Fri, Dec 11[\s\S]*<#/);
  await b.slash('lara', 'away', { until: 'back' });
  assert.match(b.st.sent[1].content, /is back/);
  await b.slash('lara', 'away', { until: 'back' });
  assert.equal(b.st.sent.length, 2);
  await b.add({ who: 'lee' });
  says(await b.slash('lee', 'away', { until: 'friday' }), /let exec know/);
  assert.deepEqual(b.st.sent[0].allowed_mentions.users, []);
  b.st.fail = () => true;
  says(await b.slash('lara', 'away', { until: 'friday' }), /please message them/);
});

test('remind me later, and every morning', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/20' });
  await b.press('lara', `got:${id}`);
  await b.press('lara', `snooze:${id}`, ['2d']);
  assert.deepEqual([await b.skip(), await b.skip(), await b.skip()], [[], ['lara'], []]);
  await b.press('lara', `snooze:${id}`, ['daily']);
  assert.deepEqual([await b.skip(), await b.skip()], [['lara'], ['lara']]);
  await b.press('lara', `snooze:${id}`, ['stop']);
  assert.deepEqual(await b.skip(), []);
});

test('handing off: offered by the owner, or given by a lead', async (t) => {
  const b = await setup(t), { id } = await b.add();
  await b.fill('lara', `handed:${id}`, { who: ['nihal'] });
  assert.equal(b.last().owner, 'lara');
  says(await b.press('lee', `take:${id}:nihal:lara`), /lara/);
  await b.press('nihal', `take:${id}:nihal:lara`);
  assert.equal(b.post().name, 'Dec 11 - nihal - Receipts');
  await b.fill('lee', `handed:${id}`, { who: ['lara'] });
  assert.deepEqual([b.last().owner, b.last().status], ['lara', 'todo']);
  says(await b.press('nihal', `done:${id}`), /lara/);
});

test('cancelled and deleted posts stop', async (t) => {
  const b = await setup(t), { id } = await b.add();
  await b.press('boss', `cancel:${id}`);
  assert.deepEqual([b.tags(), b.post().archived], ['5', true]);
  const x = await b.add();
  b.threads.delete(x.thread);
  await b.skip(2);
  assert.deepEqual(b.st.sent, []);
  assert.equal(b.last().status, 'cancelled');
});

test('someone who left the server', async (t) => {
  const b = await setup(t);
  await b.add();
  b.gone.add('lara');
  assert.deepEqual(await b.skip(), []);
  await tick(b.env);
  assert.deepEqual(b.st.sent.map((m) => m.allowed_mentions.users.join()), ['lee']);
  assert.match(b.st.sent[0].content, /left the server/);
});

test('changes made by hand are respected', async (t) => {
  const b = await setup(t);
  await b.add();
  b.post().applied_tags = ['5', '2'];
  b.post().name = 'Dec 18 - Lara - All receipts';
  await tick(b.env);
  assert.deepEqual([b.last().status, say(b.last().due), b.last().title, b.last().moves], ['doing', 'Fri, Dec 18, 9 PM', 'All receipts', 1]);
  assert.deepEqual(b.st.sent.map((m) => m.allowed_mentions.users.join()), ['lee']);
  b.post().applied_tags = ['5', '4'];
  await tick(b.env); await tick(b.env);
  assert.deepEqual([b.last().status, b.post().archived], ['done', true]);
});

test('a post Discord hid for being quiet is still open, unless it says Done', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/20' });
  await b.press('lara', `got:${id}`);
  b.post().archived = true;
  assert.deepEqual(await b.skip(10), ['lara']);
  b.post().archived = true;
  b.post().applied_tags = ['5', '4'];
  await b.skip(3);
  assert.equal(b.last().status, 'done');
});

test('handmade posts are picked up, or asked about once', async (t) => {
  const b = await setup(t), old = snow(NOW + 3e5), odd = snow(NOW + 2e5), fresh = snow(NOW + 7e5);
  t.mock.timers.tick(6e5);
  const mk = (id, name, mentions) => b.threads.set(id, { id, parent_id: 'F', name, applied_tags: ['5', '1'], owner_id: 'boss', messages: [{ id, author: { id: 'boss' }, mentions }] });
  mk(old, 'Dec 9 - Lara - Send budget', [{ id: 'lara', username: 'lara' }]);
  mk(odd, 'budget stuff', []);
  mk(fresh, 'half typed', []);
  await tick(b.env); await tick(b.env);
  assert.deepEqual([b.last().thread, b.last().owner, b.last().status, b.last().team], [old, 'lara', 'todo', 'Funds']);
  assert.equal(b.st.sent.filter((m) => /can’t tell/.test(m.content)).length, 1);
  assert.equal((await b.press('boss', `adopt:${odd}`)).type, 9);
  await b.fill('boss', `new:0::${odd}`, { what: 'Budget', who: ['lee'], due: 'friday', team: ['Funds'], details: '' });
  assert.equal(b.threads.get(odd).name, 'Dec 11 - lee - Budget');
});

test('many tasks: one message each, and inside the free limits', async (t) => {
  const b = await setup(t);
  for (let k = 0; k < 30; k++) { const x = await b.add({ who: ['lara', 'lee', 'nihal', 'boss', 'u5', 'u6'][k % 6], what: `T${k}`, due: 'thursday' }); await b.press(x.owner, `got:${x.id}`); }
  await b.skip(3);
  for (let k = 0; k < 4; k++) { b.st.requests = 0; await tick(b.env); assert.ok(b.st.requests <= 50); }
  const who = b.st.sent.map((m) => m.allowed_mentions.users.join());
  assert.equal(new Set(who).size, 6);
  assert.equal(who.length, 6);
});

test('anything Discord refuses is tried again', async (t) => {
  const b = await setup(t), { id } = await b.add();
  b.st.fail = (m, p, body) => body?.name;
  await b.fill('lara', `moved:${id}`, { due: '12/15', why: '' });
  assert.equal(b.last().dirty, 1);
  await tick(b.env);
  assert.equal(say(b.last().due), 'Tue, Dec 15, 9 PM');
  b.st.fail = null;
  await tick(b.env);
  assert.deepEqual([b.post().name, b.last().dirty], ['Dec 15 - lara - Receipts', 0]);
  b.st.fail = (m, p) => m === 'POST';
  await b.skip(5);
  b.st.fail = null;
  await tick(b.env);
  assert.deepEqual(b.st.sent.map((m) => m.allowed_mentions.users.join()).filter(Boolean), ['lara']);
});

test('other people can’t press your buttons', async (t) => {
  const b = await setup(t), { id } = await b.add();
  for (const a of ['got', 'done', 'more', 'stuck', 'cancel', 'edit', 'menu', 'handoff']) says(await b.press('nihal', `${a}:${id}`), /<@lara>’s task/);
});

// ---------- several people ----------
test('working on it together: one shared message, and anyone can answer', async (t) => {
  const b = await setup(t), { id } = await b.add({ who: ['lara', 'nihal'], due: '12/15' });
  assert.equal(b.post().name, 'Dec 15 - lara + nihal - Receipts');
  assert.deepEqual(await b.skip(), ['lara,nihal']);
  await b.press('nihal', `got:${id}`);
  assert.deepEqual([await b.skip(4), await b.skip(3)], [['lara,nihal'], ['lara,nihal']]);
  b.write('nihal', 'almost there');
  assert.deepEqual([await b.skip(), await b.skip(), await b.skip()], [[], ['lara,nihal'], ['lee']]);
  says(await b.fill('lara', `help:${id}`, { what: 'x', who: ['nihal'] }), /already on this task/);
  await b.press('lara', `done:${id}`);
  assert.equal(b.last().status, 'done');
});

test('one of several people drops out, hands off, or is away', async (t) => {
  const b = await setup(t), { id } = await b.add({ who: ['lara', 'nihal'], due: '12/15' });
  await b.fill('lara', `handed:${id}`, { who: ['u5'] });
  await b.press('u5', `take:${id}:u5:lara`);
  assert.equal(b.post().name, 'Dec 15 - u5 + nihal - Receipts');
  says(await b.press('u5', `take:${id}:u5:lara`), /sorted out/);
  await b.slash('u5', 'away', { until: '12/30' });
  assert.deepEqual((await b.skip(5)).slice(-1), ['nihal']);
  await b.fill('u5', `passed:${id}`, { why: 'finals' });
  assert.equal(b.post().name, 'Dec 15 - nihal - Receipts');
});

test('everyone does their own: only the people left hear about it', async (t) => {
  const b = await setup(t), { id } = await b.add({ who: ['lara', 'nihal', 'u5'], due: '12/10' });
  const r = await b.fill('boss', 'new:0::::1', { what: 'Availability', who: ['lara', 'nihal', 'u5'], due: '12/10', team: ['Funds'], details: '' });
  assert.equal(r.type, 5);
  const x = b.last();
  assert.deepEqual([x.solo, x.status, b.post().name], [1, 'doing', 'Dec 10 - lara + 2 - Availability']);
  says(await b.press('nihal', `done:${x.id}`), /2 to go/);
  await b.press('boss', `cancel:${id}`);
  await b.skip(3);
  assert.ok(b.st.sent.every((m) => !m.allowed_mentions.users.includes('nihal')));
  assert.deepEqual(await b.skip(), ['lara,u5']);
  assert.deepEqual(await b.skip(), ['lee']);
  assert.match(b.st.sent[0].content, /No word from <@lara> and <@u5>/);
  await b.press('lara', `done:${x.id}`);
  says(await b.press('u5', `done:${x.id}`), /Everyone’s done/);
  assert.deepEqual([b.last().status, b.post().archived], ['done', true]);
});

test('editing who is on it', async (t) => {
  const b = await setup(t), { id } = await b.add();
  await b.press('lara', `got:${id}`);
  const r = await b.fill('lee', `edited:${id}`, { what: 'Receipts', who: ['lara', 'nihal'], team: ['Funds'], details: '' });
  assert.deepEqual([r.data.allowed_mentions.users, b.last().status], [['nihal'], 'doing']);
  await b.fill('lee', `edited:${id}`, { what: 'Receipts', who: ['boss'], team: ['Funds'], details: '' });
  assert.deepEqual([b.last().owner, b.last().status], ['boss', 'todo']);
});

// ---------- repeating ----------
test('weekly: the next post comes 4 days ahead, and a missed one closes', async (t) => {
  const b = await setup(t);
  await b.fill('boss', 'new:0:::weekly:1', { what: 'Weekly update', who: ['lara', 'nihal'], due: 'sunday 5pm', team: ['Funds'], details: '' });
  const one = b.last();
  assert.equal(b.post().name, 'Dec 13 (5 PM) - lara + nihal - Weekly update');
  await b.press('lara', `done:${one.id}`);
  const log = [];
  for (let d = 8; d <= 16; d++) { const p = await b.skip(); if (p.length) log.push([d, ...p]); }
  assert.deepEqual(log, [[10, 'nihal'], [13, 'list', 'nihal'], [14, 'nihal'], [15, 'lee']]);
  const two = b.last();
  assert.equal(b.post().name, 'Dec 20 (5 PM) - lara + nihal - Weekly update');
  assert.deepEqual([b.db.prepare('SELECT status FROM posts WHERE id = ?').get(one.id).status, b.threads.get(one.thread).archived], ['missed', true]);
  await tick(b.env);
  assert.equal(b.last().id, two.id, 'only one new post');
  says(await b.press('nihal', `stop:${two.id}`), /Only the lead/);
  await b.press('lee', `stop:${two.id}`);
  await b.skip(14);
  assert.equal(b.last().id, two.id);
});

test('repeats: edits carry over, breaks are skipped, failures do not double up', async (t) => {
  const b = await setup(t);
  await b.fill('boss', 'new:0:::weekly:', { what: 'Notes', who: ['lara'], due: 'sunday', team: ['Funds'], details: '' });
  says(await b.fill('lee', `edited:${b.last().id}`, { what: 'Meeting notes', who: ['lara'], team: ['Funds'], details: '' }), /next ones will match/);
  await b.press('lara', `done:${b.last().id}`);
  await b.slash('boss', 'away', { until: '1/5', everyone: true });
  await b.skip(20);
  assert.equal(b.db.prepare('SELECT count(*) n FROM posts').get().n, 1);
  b.st.fail = (m, p) => p.endsWith('/threads') && m === 'POST';
  await b.skip(10); await tick(b.env);
  b.st.fail = null;
  await tick(b.env); await tick(b.env);
  assert.equal(b.db.prepare('SELECT count(*) n FROM posts').get().n, 2);
  assert.equal(b.post().name, 'Jan 10 - lara - Meeting notes');
});

test('monthly lands on the same day, or the last one', () => {
  const jan = at(dayNum(Date.parse('2027-01-31T17:00:00Z')), 21);
  const feb = nextDue(jan, 'monthly', 31);
  assert.deepEqual([say(feb), say(nextDue(feb, 'monthly', 31))], ['Sun, Feb 28, 9 PM', 'Wed, Mar 31, 9 PM']);
});

// ---------- each person's side ----------
test('officer: can say they can’t do it, and the lead finds someone', async (t) => {
  const b = await setup(t), { id } = await b.add();
  const labels = (m) => m.components[0].components.map((c) => c.label);
  assert.deepEqual(labels(b.post().messages[0]), ['Got it', 'Need more time', 'I can’t do this', 'More']);
  const r = await b.fill('lara', `passed:${id}`, { why: 'two exams' });
  assert.deepEqual(r.data.allowed_mentions.users, ['lee']);
  await b.fill('lee', `handed:${id}`, { who: ['nihal'] });
  assert.deepEqual([b.last().owner, b.last().status, b.last().waiting_on], ['nihal', 'todo', null]);
});

test('lead: sees the whole team, and a backup is asked while they’re away', async (t) => {
  const b = await setup(t), { id } = await b.add({ due: '12/20' });
  await b.add({ who: 'nihal', what: 'Budget', due: '12/18' });
  assert.match((await b.slash('lee', 'tasks')).data.content, /Rest of Funds[\s\S]*not picked up[\s\S]*not picked up/);
  says(await b.slash('lara', 'tasks'), /^\*\*Your tasks\*\*\n• <#\d+>, not picked up$/);
  await b.slash('lee', 'away', { until: '12/30' });
  assert.deepEqual((await b.fill('lara', `passed:${id}`, { why: 'x' })).data.allowed_mentions.users, ['boss']);
});

test('president: stays out of it unless there is no lead, or a fixed date is at risk', async (t) => {
  const b = await setup(t);
  for (const who of ['lara', 'nihal']) { const x = await b.add({ who, due: 'wednesday' }); await b.press(who, `got:${x.id}`); }
  const seen = [];
  for (let d = 0; d < 10; d++) seen.push(...await b.skip());
  assert.ok(!seen.join().includes('boss'), seen.join(' '));
  const c = await b.add({ who: 'lee', due: 'in 2 days' }, 'boss', '1:');
  await b.press('lee', `got:${c.id}`);
  const then = [];
  for (let d = 0; d < 5; d++) then.push(...await b.skip());
  assert.equal(then.filter((x) => x === 'boss').length, 1);
});

test('titles written name-first still work', () => {
  const r = readTitle('Lara - 12/20 (5 PM) - Finish the budget sheet', NOW);
  assert.deepEqual([say(r.due), r.owner, r.title], ['Sun, Dec 20, 5 PM', 'Lara', 'Finish the budget sheet']);
});

test('posts from before setup are left alone until someone runs /task in one', async (t) => {
  const b = await setup(t), before = snow(NOW - 864e5);
  b.threads.set(before, { id: before, parent_id: 'F', name: 'Sohan Parsi (12/20) - Complete sample problem set', applied_tags: ['1'], owner_id: 'boss', messages: [{ id: before, author: { id: 'boss' }, mentions: [] }] });
  await b.skip(1);
  assert.deepEqual(b.st.sent, []);
  const f = await b.call({ type: 2, member: { user: { id: 'boss' }, permissions: '32' }, channel_id: before, channel: { id: before, parent_id: 'F', type: 11, name: 'Sohan Parsi (12/20) - Complete sample problem set' }, data: { name: 'task', options: [] } });
  assert.equal(f.data.custom_id, `new:0::${before}::`);
  assert.equal(f.data.title, 'Track this post');
  assert.match(JSON.stringify(f.data.components), /Sohan Parsi \(12\/20\) - Complete sample problem set/);
  await b.fill('boss', f.data.custom_id, { what: 'Complete sample problem set', who: ['lara'], due: 'friday', team: ['Funds'], details: '' });
  assert.equal(b.threads.get(before).name, 'Dec 11 - lara - Complete sample problem set');
});

test('club map: only the unlisted link opens it, and it shows each team’s tasks safely', async (t) => {
  const b = await setup(t);
  await b.add({ what: 'Receipts <script>' });
  const get = async (path) => (await worker.fetch(new Request('https://x' + path), b.env)).text();
  assert.equal(await get('/map/nope'), 'ok');
  const link = (await b.slash('lara', 'map')).data.content.match(/https:\/\/x\/map\/\w+/)[0];
  assert.equal((await b.slash('lee', 'map')).data.content.includes(link), true);
  const page = await get(link.slice(9));
  assert.match(page, /Funds<\/b><small>1 open[\s\S]*Receipts &#60;script&#62;<\/b><small>lara · Fri, Dec 11, 9 PM<em>not picked up yet/);
  assert.match(page, /Seminars<\/b><small>nothing open/);
  assert.match(page, /<b>1<\/b> open · <b>0<\/b> late/);
  assert.doesNotMatch(page, /Receipts <script>/);
  // a team whose tag is gone keeps its branch while it still has tasks
  await b.env.DB.prepare("UPDATE posts SET team = 'Design'").run();
  assert.match(await get(link.slice(9)), /Design<\/b><small>1 open/);
});

test('on an each-task a reply only counts for whoever wrote it', async (t) => {
  const b = await setup(t);
  await b.fill('boss', 'new:0::::1', { what: 'Availability', who: ['lara', 'nihal', 'u5'], due: '12/10', team: ['Funds'], details: '' });
  await b.skip(3);
  b.write('lara', 'almost done, sending tonight');
  b.st.sent.length = 0;
  assert.deepEqual(await b.skip(), ['nihal,u5']);
  assert.deepEqual(await b.skip(), ['lee']);
  assert.match(b.st.sent.at(-1).content, /No word from <@nihal> and <@u5>/);
});
