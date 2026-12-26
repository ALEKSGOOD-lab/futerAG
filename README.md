# footer-ag

Animated usage-limit bar for Claude Code, in the footer next to the model picker.

- Footer: a thin line with a running light that shrinks and turns from green to red as the limit runs out, the percent **left**, and the time until reset (`4:36` for hours, `2д` for days on the weekly limit). Below 15% left it pulses red. With no reading yet the bar is grey and the percent is `—`.
- ⓘ: opens a card above the prompt with three columns: the 5-hour limit, the weekly limit and this chat. The mark on a limit's bar is where it would end if spent evenly until the reset; under it, the current pace, the pace that still lasts, or when the limit runs out. In a narrow window the columns stack. ✕ or «Скрыть» closes it.
- Tips: up to two lines on what eats the limit now (pace, a long chat, a cold cache after a break, helpers, plugins) and what to do about it. All figures are Claude Code's own, some of them estimates; counting them sends nothing and spends nothing.
- Notifications: a toast when a limit passes 50%, 80% and 95% used, once per level and window, not repeated in every open chat.
- `/limit` switches the bar between the 5-hour and the weekly limit (`/limit 5ч`, `/limit неделя`).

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
