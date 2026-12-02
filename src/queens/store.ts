import type { Result } from '../lib/wca.ts'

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

const STORAGE_KEY = 'queens:v1'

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

/** 12.34 or 1:02.34 */
export const formatTime = (ms: number): string => {
  const cs = Math.round(ms / 10)
  const minutes = Math.floor(cs / 6000)
  const seconds = ((cs % 6000) / 100).toFixed(2)
  return minutes > 0 ? `${minutes}:${seconds.padStart(5, '0')}` : seconds
}
