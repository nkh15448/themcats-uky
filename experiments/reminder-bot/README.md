# M-CATS reminder bot (prototype)

Keeps a Discord tasks forum organized and does the reminding. Runs on a Cloudflare Worker (free plan) with a small
D1 database. Tests: `npm test`. Deploy: `npx wrangler deploy`.

## What officers need to know

- `/task` adds a task. The bot makes the post, with the title and tags filled in.
- Then just tap the buttons on the post. They change the tag, title and due date, and close the post when it's done.
- `/tasks` shows what's yours and what people are waiting on you for. `/away until friday` pauses your reminders
  and posts in the exec channel, pinging your lead, with anything due before you're back.
- `/map` gives the link to the club map, a page that shows every team's open tasks and what got done this week.
  The link is unlisted: anyone who has it can read it. To change it, delete `map_key` from the `settings` table.

Posts made or edited by hand still work, as long as the title looks like `Dec 9 - Andrew - Send the results`.

Extras on `/task`, filled in before the form opens:

- `repeat` brings it back weekly, every 2 weeks or monthly. **More** > **Stop repeating** ends it.
- `each` means everyone picked does their own, and it closes when they all have. Without it, people picked together share
  the task, and any of them can answer for the group.
- `fixed` is for dates that can't move. `check` names someone who has to look before it closes. If you forget, the owner can tap **More**, then **Ask someone to check**, once their part is done.

Weekly updates: `/task repeat:weekly each:True`, pick the leads, due `sunday 5pm`.

## What the bot does

| When | Who hears about it |
| --- | --- |
| New task, no "Got it" or reply after 1 day | The owner, then their team lead a day later (whoever made it, if there's no lead) |
| 3 days before it's due, and the day it's due (plus a week before for fixed dates) | The owner |
| 1 day late with no word | The owner |
| 2 days late with no word | The team lead, once. If there's no lead above them, whoever made it, but only for fixed dates |
| Waiting on someone who hasn't answered for 1 day | That person, then the team lead a day later |
| Waiting on someone outside Discord, 3 days | The owner |
| Sunday morning | One list in the exec channel, with no pings |

- Each person gets at most one message a day, between 9am and 9pm, covering all their tasks. Reminders they ask for are extra.
- Writing in the post counts as speaking up and buys a day.
- The first date move is free, but the team lead is pinged about every move. After that they bring in their lead, or whoever asked for the task.
- Writing in a closed post reopens it in Discord. The bot closes it again after a quiet hour. To put the task itself back, tap **Reopen**.
- While a lead is away, whoever made the task is asked instead.
- The next weekly post shows up 4 days ahead (a week for the others). If the last one was never done, it closes as missed and
  goes in the Sunday list.
- If someone is the lead of their own team, late tasks only show up in the Sunday list.

## Files

`src/logic.js` dates and reminder rules · `src/index.js` commands and buttons · `src/tick.js` the 5-minute run ·
`src/store.js` database and keeping posts in sync · `src/discord.js` message and form builders · `src/map.js` the club map page ·
`src/logo.js` the lion, made from `site/src/assets/logo.svg` · `public/fonts` the site's fonts, served for the map

## Test server

Invite link (the extra Manage Channels permission lets `/setup` make the forum):
`https://discord.com/oauth2/authorize?client_id=1581336311879704728&scope=bot+applications.commands&permissions=326417583120`

`/skip days:1` jumps the bot's clock to 9am the next day. `/skip days:0` goes back to the real date.

## Before the real server

- Invite it with `permissions=326417583104` instead (no Manage Channels) and run `/setup` with the existing #tasks forum.
  If a tag there needs Manage Threads to use, the bot has it.
- Set `TEST_MODE` to `0`, change `GUILD_ID`, and use a fresh database.
- Open posts without a readable title will each get one message asking for the details, so tidy those up first.
- Update the Discord guide: `/task`, the buttons, the one free date move, and that a task can have more than one person.
