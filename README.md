# footer-ag

Usage limits for Claude Code: a small button in the footer next to the model picker, and a card with the details.

- Footer: one button of words that change with the situation: the percent **left** and the time until reset (`88%  1:47`, `осталось 88%`), now and then the other limit and this chat, for a moment the cost of the last answer, and when something is running out, that (`хватит на 17 мин`, `недели хватит на 1 дн 19 ч`, `сожми чат`), for either limit, whichever one is shown. Pace warnings start once half of a limit is spent: before that the speed says little. Once a reset has passed, the limit shows as full without waiting for an answer. A soft light runs over the letters every few seconds, without a rest while Claude works. Green, orange below 40%, red below 15%.
- A press opens a card above the prompt: a headline for the whole picture and three columns, the 5-hour limit, the weekly limit and this chat, with the one that matters now lit up. It is a low plate of one height, so it never needs scrolling. The headline, figures and bars are pictures that move by themselves; under Reduce Motion they stand still. Another press or «Скрыть» closes it.
- A press on a column opens its details in place of the tabs: when the window began and resets, the speed and the speed that would last, the forecast, who spent most; for the week also today, its norm, the dearest day and the next payment; for the chat what fills it and when it will compact itself. «‹ Назад» or a second press brings the tabs back. In VS Code and the mobile apps the column's name is the button.
- The next payment: the day of the month the subscription began on, read from Claude Code's own account file on this computer (only that date is used), for a monthly plan. `/limit оплата 6` sets another day, `/limit оплата нет` hides it.
- Below the columns three tabs, changed only by a press: the chart, the week by days, the chats. The card opens on the tab it was left at.
- The chart is of the 5-hour window (solid: readings, dashes: where it goes at this pace).
- Days: the percent of the weekly limit that went on each of the last seven days, today's norm and the chat that took most today. Counted from the day the plugin first saw the limit. What went between two readings on different days (other computers, this one off) is spread evenly over that time, so it is an estimate.
- Chats: the share of each chat on this computer in what they spent in the 5-hour window. Chats' names and spend are kept in the plugin's own store on this computer; nothing is sent anywhere.
- «Сжать чат» appears in a long chat and runs `/compact`; pressed during an answer, it waits for the end. Near the end of the limit the footer's words also glow after the light.
- Every compaction of the chat (the button, a typed `/compact`, the automatic one) is given a long prompt on what to keep word for word and what to drop: `hooks/compact-prompt.ts`. What you type after `/compact` is added to it and outranks it. The prompt is sent once per compaction and does not stay in the chat.
- All figures are Claude Code's own, some of them estimates; counting them sends nothing and spends nothing.
- Notifications: a toast when a limit passes 50%, 80% and 95% used, once per level and window, not repeated in every open chat. When a limit runs out, one more is booked for a minute after its reset; the app has to stay running for it.
- `/limit` switches the button between the 5-hour and the weekly limit (`/limit 5ч`, `/limit неделя`).

Based on pulse-bar by german-98 (IT-SKP marketplace).

## Install

For every computer at once: on claude.ai/plugins, Add → Add marketplace → Add from a repository → `ALEKSGOOD-lab/futerAG` → Sync, then Add on the plugin. The desktop app signed in to that account picks it up in new chats.

For the terminal on one computer:

```
claude plugin marketplace add ALEKSGOOD-lab/futerAG
claude plugin install footer-ag@footer-ag
```

## Update

After changes are pushed here: Sync the marketplace on claude.ai/plugins; in the terminal, `claude plugin marketplace update footer-ag` and `claude plugin update footer-ag@footer-ag`. Then restart the app.
