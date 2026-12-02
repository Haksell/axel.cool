/** WCA-style statistics over a chronological list of results. */

export type Result = number | 'DNF'
export type Better = 'higher' | 'lower'
export type Stat = { name: string; n: number; kind: 'single' | 'average' }

export const STATS: Stat[] = [
  { name: 'single', n: 1, kind: 'single' },
  { name: 'avg5', n: 5, kind: 'average' },
  { name: 'avg25', n: 25, kind: 'average' },
  { name: 'avg100', n: 100, kind: 'average' },
  { name: 'avg1000', n: 1000, kind: 'average' },
]

/**
 * Averages drop this share of the best and of the worst results, rounded up:
 * 1 each for avg5, 3 for avg25, 10 for avg100, 100 for avg1000.
 */
export const TRIM = 0.1

/** Lower is better; DNF is worst. */
const cost = (r: Result, better: Better) => (r === 'DNF' ? Infinity : better === 'lower' ? r : -r)

const mean = (xs: Result[]): Result => {
  let sum = 0
  for (const x of xs) {
    if (x === 'DNF') return 'DNF'
    sum += x
  }
  return sum / xs.length
}

/** Value of one stat over a window of exactly `stat.n` results. */
const compute = (window: Result[], stat: Stat, better: Better): Result => {
  if (stat.kind !== 'average') return mean(window)
  const trim = Math.ceil(window.length * TRIM)
  const sorted = [...window].sort((a, b) => cost(a, better) - cost(b, better))
  return mean(sorted.slice(trim, sorted.length - trim))
}

/** The stat over the most recent results, or null if there are not enough. */
export const current = (results: Result[], stat: Stat, better: Better): Result | null =>
  results.length < stat.n ? null : compute(results.slice(-stat.n), stat, better)

/** The best value of the stat over all windows, or null if there are not enough results. */
export const best = (results: Result[], stat: Stat, better: Better): Result | null => {
  let bestValue: Result | null = null
  for (let i = stat.n; i <= results.length; i++) {
    const v = compute(results.slice(i - stat.n, i), stat, better)
    if (bestValue === null || cost(v, better) < cost(bestValue, better)) bestValue = v
  }
  return bestValue
}

/** Names of the stats whose best improved when `result` was appended to `previous`. */
export const personalBests = (previous: Result[], result: Result, better: Better): string[] =>
  STATS.filter((stat) => {
    const before = best(previous, stat, better)
    const after = best([...previous, result], stat, better)
    return before !== null && after !== null && cost(after, better) < cost(before, better)
  }).map((stat) => stat.name)
