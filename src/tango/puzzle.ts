/** 0 = sun, 1 = moon. */
export type Sym = 0 | 1
/** A cell: a symbol, or -1 while unknown. */
export type Cell = Sym | -1
/** A sign between (r, c) and its neighbor to the right or below: `same` is =, otherwise ×. */
export type Clue = { r: number; c: number; dir: 'right' | 'down'; same: boolean }
export type Puzzle = { n: number; givens: Cell[][]; clues: Clue[]; solution: Sym[][] }

/** Board sizes offered to the player. */
export const SIZES = [6, 8, 10, 12]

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

/**
 * A deduction-only solver for one board size and set of signs. Grids are flat: cell (r, c) is
 * index r * n + c, holding 0, 1, or -1 while unknown.
 */
const makeSolver = (n: number, clues: Clue[]) => {
  const half = n / 2
  // Each row, then each column: n cell indices per line.
  const lineCells = new Int32Array(2 * n * n)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      lineCells[i * n + j] = i * n + j
      lineCells[(n + i) * n + j] = j * n + i
    }
  }
  // Every three consecutive cells of a line.
  const windows: number[] = []
  for (let l = 0; l < 2 * n; l++) {
    for (let j = 0; j + 2 < n; j++) {
      windows.push(lineCells[l * n + j]!, lineCells[l * n + j + 1]!, lineCells[l * n + j + 2]!)
    }
  }
  const clueA = clues.map(({ r, c }) => r * n + c)
  const clueB = clues.map((clue) => {
    const [r, c] = clueTarget(clue)
    return r * n + c
  })
  const clueSame = clues.map(({ same }) => same)

  /** Apply the simple rules until nothing changes. Mutates `g`; false on a contradiction. */
  const propagate = (g: Int8Array): boolean => {
    for (let changed = true; changed; ) {
      changed = false
      for (let l = 0; l < 2 * n; l++) {
        let count0 = 0
        let count1 = 0
        for (let j = l * n; j < (l + 1) * n; j++) {
          const v = g[lineCells[j]!]!
          if (v === 0) count0++
          else if (v === 1) count1++
        }
        if (count0 > half || count1 > half) return false
        const fill =
          count0 === half && count1 < half ? 1 : count1 === half && count0 < half ? 0 : -1
        if (fill !== -1) {
          for (let j = l * n; j < (l + 1) * n; j++) {
            if (g[lineCells[j]!] === -1) g[lineCells[j]!] = fill
          }
          changed = true
        }
      }
      for (let w = 0; w < windows.length; w += 3) {
        const i0 = windows[w]!
        const i1 = windows[w + 1]!
        const i2 = windows[w + 2]!
        const a = g[i0]!
        const b = g[i1]!
        const c = g[i2]!
        if (a === -1) {
          if (b !== -1 && b === c) {
            g[i0] = 1 - b
            changed = true
          }
        } else if (b === -1) {
          if (a === c) {
            g[i1] = 1 - a
            changed = true
          }
        } else if (c === -1) {
          if (a === b) {
            g[i2] = 1 - a
            changed = true
          }
        } else if (a === b && b === c) return false
      }
      for (let k = 0; k < clueA.length; k++) {
        const ia = clueA[k]!
        const ib = clueB[k]!
        const a = g[ia]!
        const b = g[ib]!
        if (a !== -1 && b !== -1) {
          if ((a === b) !== clueSame[k]) return false
        } else if (a !== -1) {
          g[ib] = clueSame[k] ? a : 1 - a
          changed = true
        } else if (b !== -1) {
          g[ia] = clueSame[k] ? b : 1 - b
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
  return (givens: Int8Array): Int8Array | null => {
    const g = givens.slice()
    const trial = new Int8Array(n * n)
    if (!propagate(g)) return null
    for (let progress = true; progress; ) {
      progress = false
      for (let i = 0; i < n * n; i++) {
        if (g[i] !== -1) continue
        for (const v of [0, 1]) {
          trial.set(g)
          trial[i] = v
          if (!propagate(trial)) {
            g[i] = 1 - v
            if (!propagate(g)) return null
            progress = true
            break
          }
        }
      }
    }
    return g.includes(-1) ? null : g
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
  const solver = makeSolver(n, clues)
  const flat = Int8Array.from(solution.flat())
  for (const i of shuffle([...Array(n * n).keys()])) {
    const v = flat[i]!
    flat[i] = -1
    if (!solver(flat)) flat[i] = v
  }
  const givens = Array.from(
    { length: n },
    (_, r) => Array.from(flat.subarray(r * n, (r + 1) * n)) as Cell[],
  )
  return { n, givens, clues, solution }
}
