# footer-ag

Usage limits for Claude Code: a small button in the footer next to the model picker, and a card with the details.

- Footer: one button of words that change with the situation: the percent **left** and the time until reset (`88%  1:47`, `осталось 88%`), before sending a warning when the next answer will cost more or may not fit (`чат остыл  ответ дороже`), now and then the other limit and this chat, for a moment the cost of the last answer, and when something is running out, that (`хватит на 17 мин`, `сожми чат`). A soft light runs over the letters every few seconds, without a rest while Claude works. Green, orange below 40%, red below 15%.
- A press opens a card above the prompt: a headline for the whole picture and three columns, the 5-hour limit, the weekly limit and this chat, with the one that matters now lit up. It is a low plate of one height, so it never needs scrolling. The headline, figures and bars are pictures that move by themselves; under Reduce Motion they stand still. Another press or «Скрыть» closes it.
- Below the columns one place that turns by itself between the chart, the week by days, the costliest answers, the chats and the tips; a press on a tab stops it there, one more lets it turn again. When something is running out, the tips come first.
- The chart is of the 5-hour window (solid: readings, dashes: where it goes at this pace). The costliest answers are this chat's top three, each with the percent of the 5-hour limit that went while it was written. Other chats running at the same time count into that percent. They are named by the answer's first sentence.
- Days: the percent of the weekly limit that went on each of the last seven days, today's norm and the chat that took most today. Counted from the day the plugin first saw the limit.
- Chats: the share of each chat on this computer in what they spent in the 5-hour window. Chats' names and spend are kept in the plugin's own store on this computer; nothing is sent anywhere.
- «Сжать чат» appears in a long chat and compacts it, as `/compact` does. Near the end of the limit the footer's words also glow after the light.
- Tips: up to two lines on what eats the limit now (pace, a long chat, a cold cache after a break, helpers, plugins) and what to do about it. All figures are Claude Code's own, some of them estimates; counting them sends nothing and spends nothing.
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
