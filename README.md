[![btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![Rank](https://make.fun/badge/btc-race-24h-20261201-1800/Jeytm/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![Reward](https://make.fun/badge/btc-race-24h-20261201-1800/Jeytm/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

# btc-race-24h-20261201-1800 — Donchian Breakout Rider

A long-only trading bot for [btc-race-24h-20261201-1800](https://make.fun/bounty/btc-race-24h-20261201-1800) (Race a BTC trading bot live for 24 hours, $100). It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars from the Orca Whirlpool, starting with 1,000 USDC of paper money.

## Strategy

BTC's 24h windows are dominated by one or two strong legs, and a full round
trip costs ~26 bps in fees, slippage and price impact — so this bot waits for
a genuine breakout, rides it with a trailing stop, and otherwise sits in cash.
An entry needs three independent confirmations:

1. **Breakout** — the latest close prints above the highest high of the
   previous 60 minutes (a fresh 1-hour high).
2. **Momentum** — the close is at least 0.20% above the close 15 minutes
   ago, so the breakout has follow-through rather than being a one-minute
   spike.
3. **Regime** — the close sits above its 120-minute simple moving average,
   so breakouts are only bought in the direction of the medium trend.

**Exit:** sell everything when the close trails 1.00% below the highest close
seen since entry, or falls 0.80% below the entry fill price — whichever comes
first. After an exit, a 30-minute cooldown keeps the bot from buying the same
leg straight back. One position at a time, 100% of cash on entry, no leverage,
no shorts. Fully deterministic: no clock, no environment, no randomness.

## Dev-window result (grade-local, process driver)

- **Net PnL: +32.626632 USDC** (return +3.26%)
- 4 trades, win rate 50%, max drawdown 1.95%, fees 1.645635 USDC
- Guardrails met; L1 regrade reproduced byte for byte

## Layout

- `main.ts` — the bot (Node 22, TypeScript via type stripping)
- `vendor/makefun-bars.ts` — the kit's bars-replay/v1 shim, copied byte for byte

## License

MIT — see [LICENSE](LICENSE).
