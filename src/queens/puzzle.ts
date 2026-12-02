/** A puzzle: `regions[r][c]` is the region index (0..n-1) of each cell. */
export type Puzzle = { n: number; regions: number[][]; solution: number[] }

/** Board sizes offered to the player. */
export const SIZES = [5, 6, 7, 8, 9, 10, 11]

const shuffle = <T>(xs: T[]): T[] => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = xs[i] as T
    xs[i] = xs[j] as T
    xs[j] = t
  }
  return xs
}

/** Random column per row with no two queens in the same column or touching. */
const randomQueens = (n: number): number[] => {
  const cols: number[] = []
  const used = new Set<number>()
  const place = (row: number): boolean => {
    if (row === n) return true
    for (const c of shuffle([...Array(n).keys()])) {
      const prev = cols[row - 1]
      if (used.has(c) || (prev !== undefined && Math.abs(prev - c) <= 1)) continue
      cols.push(c)
      used.add(c)
      if (place(row + 1)) return true
      cols.pop()
      used.delete(c)
    }
    return false
  }
  place(0)
  return cols
}

const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const

/** Grow one region around each queen by random flood fill. */
const growRegions = (n: number, queens: number[]): number[][] => {
  const regions = Array.from({ length: n }, () => Array<number>(n).fill(-1))
  const frontier: [number, number, number][] = []
  const claim = (r: number, c: number, region: number) => {
    const row = regions[r]
    if (row?.[c] !== -1) return
    row[c] = region
    for (const [dr, dc] of NEIGHBORS) {
      if (regions[r + dr]?.[c + dc] === -1) frontier.push([r + dr, c + dc, region])
    }
  }
  queens.forEach((c, r) => {
    claim(r, c, r)
  })
  while (frontier.length > 0) {
    const i = Math.floor(Math.random() * frontier.length)
    const [r, c, region] = frontier[i]!
    frontier[i] = frontier[frontier.length - 1]!
    frontier.pop()
    claim(r, c, region)
  }
  return regions
}

/**
 * Up to `limit` solutions (column of the queen in each row). Branches on the row, column or
 * region with the fewest cells left open, which keeps the search tiny even on large boards.
 */
export const findSolutions = (regions: number[][], limit = 2): number[][] => {
  const n = regions.length
  const flat = regions.flat()
  // units[u]: the cells of row u, column u - n, or region u - 2n.
  const units: number[][] = Array.from({ length: 3 * n }, () => [])
  flat.forEach((region, i) => {
    units[Math.floor(i / n)]!.push(i)
    units[n + (i % n)]!.push(i)
    units[2 * n + region]!.push(i)
  })
  const cols = Array<number>(n).fill(-1)
  const found: number[][] = []
  const search = (open: Uint8Array, done: Uint8Array) => {
    let best = -1
    let bestCount = Infinity
    for (let u = 0; u < 3 * n; u++) {
      if (done[u]) continue
      let count = 0
      for (const i of units[u]!) count += open[i]!
      if (count < bestCount) {
        best = u
        bestCount = count
        if (count === 0) return
      }
    }
    if (best === -1) {
      found.push([...cols])
      return
    }
    for (const i of units[best]!) {
      if (!open[i]) continue
      const r = Math.floor(i / n)
      const c = i % n
      // Rule out the queen's row, column, region and touching cells.
      const nextOpen = open.slice()
      for (const u of [r, n + c, 2 * n + flat[i]!]) for (const j of units[u]!) nextOpen[j] = 0
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const r2 = r + dr
          const c2 = c + dc
          if (r2 >= 0 && r2 < n && c2 >= 0 && c2 < n) nextOpen[r2 * n + c2] = 0
        }
      }
      const nextDone = done.slice()
      nextDone[r] = nextDone[n + c] = nextDone[2 * n + flat[i]!] = 1
      cols[r] = c
      search(nextOpen, nextDone)
      if (found.length >= limit) return
    }
  }
  search(new Uint8Array(n * n).fill(1), new Uint8Array(3 * n))
  return found
}

/**
 * Break an alternative solution: move one of its queen cells (not used by `solution`) into a
 * neighboring region, so that region now holds two of its queens. If that cuts its old region
 * in two, the part without the old region's queen follows the cell into the new region.
 * Returns false if no queen cell of `other` borders another region.
 */
const breakSolution = (regions: number[][], solution: number[], other: number[]): boolean => {
  const n = regions.length
  const rows = shuffle([...other.keys()].filter((r) => other[r] !== solution[r]))
  for (const r of rows) {
    const c = other[r]!
    const region = regions[r]![c]!
    const target = shuffle(
      NEIGHBORS.map(([dr, dc]) => regions[r + dr]?.[c + dc]).filter(
        (x): x is number => x !== undefined && x !== region,
      ),
    )[0]
    if (target === undefined) continue
    regions[r]![c] = target
    // Flood the old region from its queen; whatever is not reached joins the target region,
    // which it touches through the moved cell.
    const queenRow = solution.findIndex((qc, qr) => regions[qr]![qc] === region)
    const seen = new Set([queenRow * n + solution[queenRow]!])
    const stack = [[queenRow, solution[queenRow]!] as const]
    for (let cell = stack.pop(); cell; cell = stack.pop()) {
      for (const [dr, dc] of NEIGHBORS) {
        const r2 = cell[0] + dr
        const c2 = cell[1] + dc
        if (regions[r2]?.[c2] === region && !seen.has(r2 * n + c2)) {
          seen.add(r2 * n + c2)
          stack.push([r2, c2])
        }
      }
    }
    regions.forEach((row, r2) => {
      row.forEach((x, c2) => {
        if (x === region && !seen.has(r2 * n + c2)) row[c2] = target
      })
    })
    return true
  }
  return false
}

const MAX_REPAIRS = 200

/** Generate a puzzle with a unique solution. */
export const generatePuzzle = (n: number): Puzzle => {
  for (;;) {
    const solution = randomQueens(n)
    const regions = growRegions(n, solution)
    for (let i = 0; i < MAX_REPAIRS; i++) {
      const other = findSolutions(regions).find((s) => s.some((c, r) => c !== solution[r]))
      if (!other) {
        // Shuffle region labels so colors carry no information.
        const order = shuffle([...Array(n).keys()])
        return { n, regions: regions.map((row) => row.map((x) => order[x]!)), solution }
      }
      if (!breakSolution(regions, solution, other)) break
    }
  }
}
