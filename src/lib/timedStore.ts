import type { Result } from './wca.ts'

export type Entry = { time: Result; date: number }
/** Results per board size. Times are in milliseconds. */
export type Store = Record<string, Entry[]>

const isEntry = (x: unknown): x is Entry =>
  typeof x === 'object' &&
  x !== null &&
  'time' in x &&
  'date' in x &&
  (typeof x.time === 'number' || x.time === 'DNF') &&
  typeof x.date === 'number'

export const isStore = (x: unknown): x is Store =>
  typeof x === 'object' &&
  x !== null &&
  !Array.isArray(x) &&
  Object.values(x).every((v) => Array.isArray(v) && v.every(isEntry))

/** Load/save for one game's results, kept in localStorage under `storageKey`. */
export const timedStore = (storageKey: string) => ({
  loadStore: (): Store => {
    try {
      const raw = localStorage.getItem(storageKey)
      const data: unknown = raw ? JSON.parse(raw) : {}
      return isStore(data) ? data : {}
    } catch {
      return {}
    }
  },
  saveStore: (store: Store) => {
    localStorage.setItem(storageKey, JSON.stringify(store))
  },
})

/** 12.34 or 1:02.34 */
export const formatTime = (ms: number): string => {
  const cs = Math.round(ms / 10)
  const minutes = Math.floor(cs / 6000)
  const seconds = ((cs % 6000) / 100).toFixed(2)
  return minutes > 0 ? `${minutes}:${seconds.padStart(5, '0')}` : seconds
}
