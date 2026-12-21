// Talking to Discord: the API call, and small builders for messages, buttons and forms
export async function discord(env, method, path, body) {
  const r = await fetch('https://discord.com/api/v10' + path, {
    method,
    headers: { authorization: `Bot ${env.DISCORD_TOKEN}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) {
    const e = new Error(`Discord ${r.status} on ${method} ${path.split('?')[0]}: ${(await r.text()).slice(0, 300)}`);
    e.status = r.status;
    throw e;
  }
  return r.status === 204 ? null : r.json();
}

// Only people listed in `ping` get notified, whatever the text says
export const msg = (content, { ping = [], rows = [], hidden = false } = {}) => ({
  content: content.slice(0, 2000), components: rows,
  allowed_mentions: { parse: [], users: [...new Set(ping.filter(Boolean))] }, flags: hidden ? 64 : 0,
});
export const reply = (content, opts) => ({ type: 4, data: msg(content, opts) });
export const hidden = (content, rows) => reply(content, { rows, hidden: true });
export const row = (...components) => ({ type: 1, components });
export const button = (label, id, style = 2) => ({ type: 2, label, custom_id: id, style });

export const label = (text, component, description) => ({ type: 18, label: text, ...(description && { description }), component });
export const text = (id, name, { value, hint, long, optional, max = 300 } = {}) => label(name, {
  type: 4, custom_id: id, style: long ? 2 : 1, required: !optional, max_length: max,
  ...(value && { value }), ...(hint && { placeholder: hint }),
});
export const person = (id, name, { value, optional, description, many } = {}) => label(name, {
  type: 5, custom_id: id, required: !optional, min_values: optional ? 0 : 1, max_values: many ? 15 : 1,
  ...([value ?? []].flat().length && { default_values: [value].flat().map((v) => ({ id: v, type: 'user' })) }),
}, description);
export const choice = (id, name, options, value) => label(name, {
  type: 3, custom_id: id, required: true, options: options.map((o) => ({ label: o, value: o, default: o === value })),
});
export const form = (id, title, ...components) => ({ type: 9, data: { custom_id: id, title, components } });

// What someone typed or picked in a form
export const field = (i, name) => {
  const c = (i.data.components ?? []).map((r) => r.component ?? r.components?.[0]).find((x) => x?.custom_id === name);
  return c?.value?.trim() ?? c?.values?.[0] ?? '';
};
export const picked = (i, name) => (i.data.components ?? []).map((r) => r.component).find((x) => x?.custom_id === name)?.values ?? [];
export const nameOf = (i, id) => {
  const u = i.data.resolved?.users?.[id] ?? {}, m = i.data.resolved?.members?.[id] ?? {};
  return m.nick ?? u.global_name ?? u.username ?? 'Someone';
};
