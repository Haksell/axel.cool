export type Range = { min: number; max: number }

export type Settings = {
  add: boolean
  addLeft: Range
  addRight: Range
  sub: boolean
  mul: boolean
  mulLeft: Range
  mulRight: Range
  div: boolean
  duration: number
}

export const DURATIONS = [30, 60, 120, 300, 600]

export const DEFAULT_SETTINGS: Settings = {
  add: true,
  addLeft: { min: 2, max: 100 },
  addRight: { min: 2, max: 100 },
  sub: true,
  mul: true,
  mulLeft: { min: 2, max: 12 },
  mulRight: { min: 2, max: 100 },
  div: true,
  duration: 120,
}

const RANGE_KEYS = ['addLeft', 'addRight', 'mulLeft', 'mulRight'] as const
const BOOL_KEYS = ['add', 'sub', 'mul', 'div'] as const

/** Canonical string, used both as the URL query and as the stats bucket key. */
export const settingsKey = (s: Settings): string => {
  const p = new URLSearchParams()
  for (const k of BOOL_KEYS) p.set(k, s[k] ? '1' : '0')
  for (const k of RANGE_KEYS) p.set(k, `${s[k].min}-${s[k].max}`)
  p.set('duration', String(s.duration))
  return p.toString()
}

const parseRange = (v: string | null, fallback: Range): Range => {
  const m = v?.match(/^(\d+)-(\d+)$/)
  if (!m) return fallback
  const min = Number(m[1])
  const max = Number(m[2])
  return min <= max ? { min, max } : fallback
}

export const parseSettings = (query: string): Settings => {
  const p = new URLSearchParams(query)
  if (![...p.keys()].length) return DEFAULT_SETTINGS
  const s: Settings = { ...DEFAULT_SETTINGS }
  for (const k of BOOL_KEYS) if (p.has(k)) s[k] = p.get(k) === '1'
  for (const k of RANGE_KEYS) s[k] = parseRange(p.get(k), DEFAULT_SETTINGS[k])
  const d = Number(p.get('duration'))
  if (DURATIONS.includes(d)) s.duration = d
  return s
}

export const isValid = (s: Settings): boolean =>
  (s.add || s.sub || s.mul || s.div) &&
  RANGE_KEYS.every(
    (k) => Number.isInteger(s[k].min) && Number.isInteger(s[k].max) && s[k].min <= s[k].max,
  )

export const TWO_DIGIT_MULTIPLICATION: Omit<Settings, 'duration'> = {
  add: false,
  addLeft: DEFAULT_SETTINGS.addLeft,
  addRight: DEFAULT_SETTINGS.addRight,
  sub: false,
  mul: true,
  mulLeft: { min: 10, max: 99 },
  mulRight: { min: 10, max: 99 },
  div: false,
}
