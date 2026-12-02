/** A puzzle: `regions[r][c]` is the region index (0..n-1) of each cell. */
export type Puzzle = { n: number; regions: number[][]; solution: number[] }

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

/** Up to `limit` solutions (column of the queen in each row). */
export const findSolutions = (regions: number[][], limit = 2): number[][] => {
  const n = regions.length
  const usedCols = Array<boolean>(n).fill(false)
  const usedRegions = Array<boolean>(n).fill(false)
  const cols: number[] = []
  const found: number[][] = []
  const place = (row: number) => {
    if (row === n) {
      found.push([...cols])
      return
    }
    const regionRow = regions[row]!
    const prev = cols[row - 1]
    for (let c = 0; c < n && found.length < limit; c++) {
      const region = regionRow[c]!
      if (usedCols[c] || usedRegions[region] || (prev !== undefined && Math.abs(prev - c) <= 1)) {
        continue
      }
      usedCols[c] = usedRegions[region] = true
      cols.push(c)
      place(row + 1)
      cols.pop()
      usedCols[c] = usedRegions[region] = false
    }
  }
  place(0)
  return found
}

/** Whether the cells of `region` are still connected once (skipR, skipC) is removed. */
const connectedWithout = (regions: number[][], region: number, skipR: number, skipC: number) => {
  const cells: [number, number][] = []
  regions.forEach((row, r) => {
    row.forEach((x, c) => {
      if (x === region && (r !== skipR || c !== skipC)) cells.push([r, c])
    })
  })
  const first = cells[0]
  if (!first) return false
  const seen = new Set([`${first[0]},${first[1]}`])
  const stack = [first]
  for (let cell = stack.pop(); cell; cell = stack.pop()) {
    for (const [dr, dc] of NEIGHBORS) {
      const [r, c] = [cell[0] + dr, cell[1] + dc]
      const key = `${r},${c}`
      if (regions[r]?.[c] === region && (r !== skipR || c !== skipC) && !seen.has(key)) {
        seen.add(key)
        stack.push([r, c])
      }
    }
  }
  return seen.size === cells.length
}

/**
 * Break an alternative solution: move one of its queen cells (not used by `solution`) into a
 * neighboring region, so that region now holds two of its queens. Returns false if impossible.
 */
const breakSolution = (regions: number[][], solution: number[], other: number[]): boolean => {
  const rows = shuffle([...other.keys()].filter((r) => other[r] !== solution[r]))
  for (const r of rows) {
    const c = other[r]!
    const row = regions[r]!
    const region = row[c]!
    if (!connectedWithout(regions, region, r, c)) continue
    const targets = shuffle(
      NEIGHBORS.map(([dr, dc]) => regions[r + dr]?.[c + dc]).filter(
        (x): x is number => x !== undefined && x !== region,
      ),
    )
    const target = targets[0]
    if (target === undefined) continue
    row[c] = target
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
