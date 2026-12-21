const opt = (type, name, description, required = false, more = {}) => ({ type, name, description, required, ...more });
const ADMIN = { default_member_permissions: '32' };

export const commands = (test, teams) => [
  { name: 'task', description: 'Add a task. Inside an older post, this starts tracking that post', options: [
    opt(3, 'repeat', 'Make it come back on its own', false, { choices: ['weekly', 'every 2 weeks', 'monthly'].map((v) => ({ name: v, value: v })) }),
    opt(5, 'each', 'Everyone you pick has to do their own, like weekly updates'),
    opt(5, 'fixed', 'The date can’t move, like a grant deadline'),
    opt(6, 'check', 'Someone who has to check it before it closes')] },
  { name: 'tasks', description: 'See your tasks, or someone else’s (only you see this)', options: [
    opt(6, 'who', 'Someone else’s tasks'), opt(5, 'everyone', 'All open tasks')] },
  { name: 'map', description: 'Get the link to the club map: what every team is working on' },
  { name: 'away', description: 'Pause your reminders while you’re busy or sick, and let your lead know', options: [
    opt(3, 'until', 'friday, 12/18, or "back" to turn reminders on again', true), opt(5, 'everyone', 'Admins: pause the whole club, like for a break')] },
  { name: 'setup', description: 'Admins: pick the bot’s channels', ...ADMIN, options: [
    opt(7, 'exec', 'Where the Sunday list goes', true, { channel_types: [0] }),
    opt(7, 'tasks', 'The tasks forum. Leave empty to make a new one', false, { channel_types: [15] })] },
  ...(teams.length ? [{ name: 'lead', description: 'Admins: set who leads a team', ...ADMIN, options: [
    opt(3, 'team', 'Team', true, { choices: teams.slice(0, 25).map((t) => ({ name: t, value: t })) }), opt(6, 'who', 'Their lead', true)] }] : []),
  ...(test ? [{ name: 'skip', description: 'Test only: jump the bot’s clock to 9am, this many days ahead (0 = back to today)', ...ADMIN, options: [
    opt(4, 'days', 'How many days', true, { min_value: 0, max_value: 30 })] }] : []),
];
