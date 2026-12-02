export type Entry = { score: number; date: number }
export type Store = Record<string, Entry[]>

const isEntry = (x: unknown): x is Entry =>
  typeof x === 'object' &&
  x !== null &&
  'score' in x &&
  'date' in x &&
  typeof x.score === 'number' &&
  typeof x.date === 'number'

export const isStore = (x: unknown): x is Store =>
  typeof x === 'object' &&
  x !== null &&
  !Array.isArray(x) &&
  Object.values(x).every((v) => Array.isArray(v) && v.every(isEntry))

const STORAGE_KEY = 'zetamac:v1'

export const loadStore = (): Store => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const data: unknown = raw ? JSON.parse(raw) : {}
    return isStore(data) ? data : {}
  } catch {
    return {}
  }
}

export const saveStore = (store: Store) => localStorage.setItem(STORAGE_KEY, JSON.stringify(store))

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** WCA-style average: drop the ceil(5%) best and worst results, average the rest. */
export const trimmedAverage = (xs: number[]) => {
  const trim = Math.ceil(xs.length * 0.05)
  const sorted = [...xs].sort((a, b) => a - b)
  return mean(sorted.slice(trim, sorted.length - trim))
}

export type Stat = { name: string; n: number; fn: (xs: number[]) => number }

export const STATS: Stat[] = [
  { name: 'single', n: 1, fn: (xs) => Math.max(...xs) },
  { name: 'mo3', n: 3, fn: mean },
  { name: 'ao5', n: 5, fn: trimmedAverage },
  { name: 'ao12', n: 12, fn: trimmedAverage },
  { name: 'ao50', n: 50, fn: trimmedAverage },
  { name: 'ao100', n: 100, fn: trimmedAverage },
]

export const currentOf = (scores: number[], { n, fn }: Stat): number | null =>
  scores.length < n ? null : fn(scores.slice(-n))

export const bestOf = (scores: number[], { n, fn }: Stat): number | null => {
  let best: number | null = null
  for (let i = n; i <= scores.length; i++) {
    const v = fn(scores.slice(i - n, i))
    if (best === null || v > best) best = v
  }
  return best
}
