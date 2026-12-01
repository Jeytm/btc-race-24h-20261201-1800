// btc-race-24h-20261201-1800 — Donchian breakout rider (long-only cbBTC/USDC, 1m bars)
//
// Idea: BTC's 24h windows are dominated by one or two strong legs. Instead of
// trading every wiggle (a full round trip costs ~26 bps in fees, slippage and
// impact), this bot waits for a genuine breakout, rides it with a trailing
// stop, and otherwise sits in cash. Three independent confirmations gate an
// entry, so flat/choppy stretches produce no trades at all:
//
//   1. Breakout: the latest close prints above the highest high of the
//      previous 60 minutes (a fresh 1-hour high).
//   2. Momentum: the close is at least 0.20% above the close 15 minutes ago,
//      so the breakout has follow-through rather than being a single
//      one-minute spike.
//   3. Regime: the close sits above its 120-minute simple moving average,
//      so we only buy breakouts that point the same way as the medium trend.
//
// Exit (holding): sell everything when the close trails 1.00% below the
// highest close seen since entry, or when it falls 0.80% below the fill
// price — whichever comes first. After an exit, a 30-minute cooldown keeps
// the bot from buying the same leg straight back. One position at a time, 100% of cash on entry, no leverage, no shorts.
// Fully deterministic: no clock, no environment, no randomness.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Strategy constants (all in basis points unless noted).
const LOOKBACK_BARS = 60; // breakout window: fresh 1-hour high
const MOMENTUM_BARS = 15; // momentum window in minutes
const MOMENTUM_MIN_BPS = 20; // +0.20% over the momentum window
const REGIME_BARS = 120; // regime filter: 120-minute SMA
const TRAIL_BPS = 100; // sell when 1.00% below the peak close since entry
const STOP_BPS = 80; // sell when 0.80% below the entry fill price
const REENTRY_COOLDOWN_BARS = 30; // after an exit, wait 30 minutes before
// re-entering: the leg just exited is usually still printing fresh highs,
// and buying it straight back would pay a second ~26 bps round trip for
// the same move.
const MAX_SLIPPAGE_BPS = 200; // cap vs latest close; rejects gap fills

// Prices arrive at price_scale 5 (1 unit = 0.00001 USDC), so work in raw
// integer price units and compare ratios in basis points with bigint math.
const BPS = 10_000n;

// (close - reference) / reference in bps, positive when close is above.
function bpsAbove(close: bigint, reference: bigint): bigint {
  if (reference <= 0n) return 0n;
  return ((close - reference) * BPS) / reference;
}

// (reference - close) / reference in bps, positive when close has fallen.
function bpsBelow(close: bigint, reference: bigint): bigint {
  if (reference <= 0n) return 0n;
  return ((reference - close) * BPS) / reference;
}

const closes: bigint[] = [];
const highs: bigint[] = [];
let entryPrice: bigint | null = null;
let peakClose: bigint | null = null;
let lastExitSeq = -1_000_000;

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    if (state.warmingUp) return [];

    const close = BigInt(bar.c);
    const high = BigInt(bar.h);
    closes.push(close);
    highs.push(high);
    if (closes.length > REGIME_BARS + 1) {
      closes.shift();
      highs.shift();
    }

    // Fold in fills from the previous batch: record the entry price when a
    // buy fills, and clear it when the position is gone.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') {
        entryPrice = BigInt(fill.price);
        peakClose = BigInt(fill.price);
      }
    }
    const position = state.positions.get(SYMBOL);
    const heldQty = position?.qty ?? 0n;
    if (heldQty === 0n) {
      entryPrice = null;
      peakClose = null;
    } else if (peakClose !== null && close > peakClose) {
      peakClose = close;
    }

    if (heldQty === 0n) {
      // --- Entry: flat, needs all three confirmations, plus the cooldown. ---
      if (batch.seq - lastExitSeq <= REENTRY_COOLDOWN_BARS) return [];
      if (closes.length < REGIME_BARS + 1) return [];
      if (highs.length < LOOKBACK_BARS + 1) return [];

      // 1. Fresh 1-hour high: close above every high of the previous 60 bars.
      let highest = 0n;
      for (let i = highs.length - LOOKBACK_BARS - 1; i < highs.length - 1; i++) {
        if (highs[i]! > highest) highest = highs[i]!;
      }
      if (close <= highest) return [];

      // 2. Momentum: +0.20% over the last 15 minutes.
      const ago = closes[closes.length - 1 - MOMENTUM_BARS]!;
      if (bpsAbove(close, ago) < BigInt(MOMENTUM_MIN_BPS)) return [];

      // 3. Regime: close above the 120-minute SMA.
      let sum = 0n;
      for (let i = closes.length - REGIME_BARS; i < closes.length; i++) {
        sum += closes[i]!;
      }
      const sma = sum / BigInt(REGIME_BARS);
      if (close <= sma) return [];

      // Buy with all available cash (the harness caps at 100% of equity).
      const cash = state.cash;
      if (cash <= 1_000_000n) return []; // below the 1 USDC minimum
      return [
        {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }

    // --- Exit: holding, trailing stop or hard stop. ---
    if (entryPrice === null || peakClose === null) return [];
    const trailDrawdown = bpsBelow(close, peakClose);
    const fromEntry = bpsBelow(close, entryPrice);
    if (trailDrawdown >= BigInt(TRAIL_BPS) || fromEntry >= BigInt(STOP_BPS)) {
      lastExitSeq = batch.seq;
      return [
        {
          side: 'sell',
          symbol: SYMBOL,
          qty: heldQty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  },
});
