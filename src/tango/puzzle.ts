/** 0 = sun, 1 = moon. */
export type Sym = 0 | 1
/** A cell: a symbol, or -1 while unknown. */
export type Cell = Sym | -1
/** A sign between (r, c) and its neighbor to the right or below: `same` is =, otherwise ×. */
export type Clue = { r: number; c: number; dir: 'right' | 'down'; same: boolean }
export type Puzzle = { n: number; givens: Cell[][]; clues: Clue[]; solution: Sym[][] }

const shuffle = <T>(xs: T[]): T[] => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = xs[i] as T
    xs[i] = xs[j] as T
    xs[j] = t
  }
  return xs
}

export const clueTarget = ({ r, c, dir }: Clue): [number, number] =>
  dir === 'right' ? [r, c + 1] : [r + 1, c]

/** A random full grid: every row and column half suns, half moons, never three alike in a row. */
const randomSolution = (n: number): Sym[][] => {
  const g: Sym[][] = Array.from({ length: n }, () => Array<Sym>(n).fill(0))
  const rowCount = Array.from({ length: n }, () => [0, 0])
  const colCount = Array.from({ length: n }, () => [0, 0])
  const place = (i: number): boolean => {
    if (i === n * n) return true
    const r = Math.floor(i / n)
    const c = i % n
    for (const v of shuffle<Sym>([0, 1])) {
      if (rowCount[r]![v] === n / 2 || colCount[c]![v] === n / 2) continue
      if (c >= 2 && g[r]![c - 1] === v && g[r]![c - 2] === v) continue
      if (r >= 2 && g[r - 1]![c] === v && g[r - 2]![c] === v) continue
      g[r]![c] = v
      rowCount[r]![v]!++
      colCount[c]![v]!++
      if (place(i + 1)) return true
      rowCount[r]![v]!--
      colCount[c]![v]!--
    }
    return false
  }
  place(0)
  return g
}

/** Every row and column, as lists of [r, c]. */
const lines = (n: number): [number, number][][] => {
  const idx = [...Array(n).keys()]
  return [
    ...idx.map((r) => idx.map((c): [number, number] => [r, c])),
    ...idx.map((c) => idx.map((r): [number, number] => [r, c])),
  ]
}

/**
 * Apply the simple rules until nothing changes: full counts, no three alike, signs.
 * Mutates `g`; returns false on a contradiction.
 */
const propagate = (g: Cell[][], clues: Clue[], allLines: [number, number][][]): boolean => {
  const n = g.length
  const get = ([r, c]: [number, number]) => g[r]![c]!
  const put = ([r, c]: [number, number], v: Sym) => {
    g[r]![c] = v
  }
  for (let changed = true; changed; ) {
    changed = false
    for (const line of allLines) {
      const counts = [0, 0]
      for (const p of line) {
        const v = get(p)
        if (v !== -1) counts[v]!++
      }
      for (const v of [0, 1] as const) {
        if (counts[v]! > n / 2) return false
        if (counts[v] === n / 2 && counts[1 - v] !== n / 2) {
          for (const p of line) if (get(p) === -1) put(p, (1 - v) as Sym)
          changed = true
        }
      }
      for (let i = 0; i + 2 < n; i++) {
        const w = [line[i]!, line[i + 1]!, line[i + 2]!]
        const vs = w.map(get)
        const known = vs.filter((v) => v !== -1)
        if (known.length === 3 && vs[0] === vs[1] && vs[1] === vs[2]) return false
        if (known.length === 2 && known[0] === known[1]) {
          put(w[vs.indexOf(-1)]!, (1 - known[0]!) as Sym)
          changed = true
        }
      }
    }
    for (const clue of clues) {
      const a: [number, number] = [clue.r, clue.c]
      const b = clueTarget(clue)
      const va = get(a)
      const vb = get(b)
      if (va !== -1 && vb !== -1) {
        if ((va === vb) !== clue.same) return false
      } else if (va !== -1 || vb !== -1) {
        const known = va === -1 ? vb : va
        put(va === -1 ? a : b, (clue.same ? known : 1 - known) as Sym)
        changed = true
      }
    }
  }
  return true
}

/**
 * Solve by deduction alone: the simple rules, plus ruling out a value when trying it leads to
 * a contradiction under the simple rules. Returns null if that is not enough. Every step is
 * forced, so a solved grid is the only solution.
 */
export const solve = (givens: Cell[][], clues: Clue[]): Sym[][] | null => {
  const n = givens.length
  const allLines = lines(n)
  const g = givens.map((row) => [...row])
  for (;;) {
    if (!propagate(g, clues, allLines)) return null
    if (g.every((row) => row.every((v) => v !== -1))) return g
    let progress = false
    search: for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (g[r]![c] !== -1) continue
        for (const v of [0, 1] as const) {
          const trial = g.map((row) => [...row])
          trial[r]![c] = v
          if (!propagate(trial, clues, allLines)) {
            g[r]![c] = (1 - v) as Sym
            progress = true
            break search
          }
        }
      }
    }
    if (!progress) return null
  }
}

/** Generate a puzzle that can be solved by deduction, with as few given symbols as possible. */
export const generatePuzzle = (n: number): Puzzle => {
  const solution = randomSolution(n)
  const edges: Clue[] = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (c + 1 < n)
        edges.push({ r, c, dir: 'right', same: solution[r]![c] === solution[r]![c + 1] })
      if (r + 1 < n)
        edges.push({ r, c, dir: 'down', same: solution[r]![c] === solution[r + 1]![c] })
    }
  }
  const clues = shuffle(edges).slice(0, n + Math.floor(Math.random() * (n / 2)))
  const givens: Cell[][] = solution.map((row) => [...row])
  const cells = shuffle([...Array(n * n).keys()])
  for (const i of cells) {
    const r = Math.floor(i / n)
    const c = i % n
    const v = givens[r]![c]!
    givens[r]![c] = -1
    if (!solve(givens, clues)) givens[r]![c] = v
  }
  return { n, givens, clues, solution }
}
