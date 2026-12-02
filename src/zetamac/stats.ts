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
