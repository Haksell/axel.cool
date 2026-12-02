import { useEffect, useRef, useState } from 'react'
import { clueTarget, generatePuzzle, SIZES, type Cell, type Clue, type Puzzle } from './puzzle.ts'
import { formatTime, isStore, timedStore, type Entry } from '../lib/timedStore.ts'
import { personalBests, type Result } from '../lib/wca.ts'
import StatsPanel from '../lib/StatsPanel.tsx'
import DataButtons from '../lib/DataButtons.tsx'
import Timer from '../lib/Timer.tsx'

type Grid = Cell[][]
type Phase = 'ready' | 'solving' | 'solved' | 'gaveup'

const DEFAULT_SIZE = 6
/** Cell size in pixels: 12×12 uses the largest cells that keep it within the grey header (580px). */
const cellPx = (n: number) => (n > 10 ? 47 : 52)

/** Boards shrink to fit narrower screens (see .board). */
const boardVars = (n: number) => ({ '--n': n, '--cell': `${cellPx(n)}px` }) as React.CSSProperties
const { loadStore, saveStore } = timedStore('tango:v1')

const parseSize = (query: string) => {
  const n = Number(new URLSearchParams(query).get('size'))
  return SIZES.includes(n) ? n : DEFAULT_SIZE
}

const emptyGrid = (n: number): Grid => Array.from({ length: n }, () => Array<Cell>(n).fill(-1))

const clueKey = (clue: Clue) => `${clue.r},${clue.c},${clue.dir}`

/** Keys "r,c" of cells that break a rule, and keys of signs that are broken. */
const conflicts = (grid: Grid, clues: Clue[]): { cells: Set<string>; clues: Set<string> } => {
  const n = grid.length
  const cells = new Set<string>()
  const badClues = new Set<string>()
  const idx = [...Array(n).keys()]
  const allLines = [
    ...idx.map((r) => idx.map((c): [number, number] => [r, c])),
    ...idx.map((c) => idx.map((r): [number, number] => [r, c])),
  ]
  for (const line of allLines) {
    const vs = line.map(([r, c]) => grid[r]![c]!)
    for (const v of [0, 1] as const) {
      if (vs.filter((x) => x === v).length > n / 2) {
        line.forEach(([r, c], i) => {
          if (vs[i] === v) cells.add(`${r},${c}`)
        })
      }
    }
    for (let i = 0; i + 2 < n; i++) {
      if (vs[i] !== -1 && vs[i] === vs[i + 1] && vs[i] === vs[i + 2]) {
        for (const [r, c] of line.slice(i, i + 3)) cells.add(`${r},${c}`)
      }
    }
  }
  for (const clue of clues) {
    const [r2, c2] = clueTarget(clue)
    const a = grid[clue.r]![clue.c]!
    const b = grid[r2]![c2]!
    if (a !== -1 && b !== -1 && (a === b) !== clue.same) {
      badClues.add(clueKey(clue))
      cells.add(`${clue.r},${clue.c}`)
      cells.add(`${r2},${c2}`)
    }
  }
  return { cells, clues: badClues }
}

const isFull = (grid: Grid) => grid.every((row) => row.every((v) => v !== -1))

/** Left click cycles empty → sun → moon; right click goes the other way. */
const NEXT: Record<Cell, Cell> = { [-1]: 0, 0: 1, 1: -1 }
const PREV: Record<Cell, Cell> = { [-1]: 1, 1: 0, 0: -1 }

/** Errors caused by filling an empty cell wait this long, so a double click (empty → sun → moon) doesn't flash red. */
const ERROR_DELAY_MS = 300

const Sun: React.FC = () => (
  <svg className="symbol sun" viewBox="0 0 24 24" aria-label="Sun">
    <circle cx="12" cy="12" r="8" />
  </svg>
)

const Moon: React.FC = () => (
  <svg className="symbol moon" viewBox="0 0 24 24" aria-label="Moon">
    <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </svg>
)

const Board: React.FC<{
  puzzle: Puzzle
  grid: Grid
  phase: Phase
  onChange: (grid: Grid) => void
}> = ({ puzzle, grid, phase, onChange }) => {
  const { n, givens, clues, solution } = puzzle
  // A cell just filled from empty: its errors are hidden until the delay passes.
  const [pending, setPending] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )
  const checked = pending
    ? grid.map((row, r) => row.map((v, c) => (`${r},${c}` === pending ? -1 : v)))
    : grid
  const bad = conflicts(checked, clues)
  const interactive = phase === 'solving'
  const shown: Grid = phase === 'gaveup' ? solution : grid

  const clicked = (r: number, c: number, next: Record<Cell, Cell>) => {
    if (!interactive || givens[r]![c] !== -1) return
    clearTimeout(timer.current)
    if (grid[r]![c] === -1) {
      setPending(`${r},${c}`)
      timer.current = setTimeout(() => {
        setPending(null)
      }, ERROR_DELAY_MS)
    } else {
      setPending(null)
    }
    onChange(grid.map((row, i) => (i === r ? row.map((v, j) => (j === c ? next[v] : v)) : row)))
  }

  const cluesAt = new Map<string, Clue[]>()
  for (const clue of clues) {
    const key = `${clue.r},${clue.c}`
    cluesAt.set(key, [...(cluesAt.get(key) ?? []), clue])
  }

  return (
    <div
      className={`board${interactive ? ' interactive' : ''}`}
      style={boardVars(n)}
      onContextMenu={(e) => {
        e.preventDefault()
      }}
    >
      {shown.map((row, r) =>
        row.map((v, c) => {
          const given = givens[r]![c] !== -1
          return (
            <div
              key={`${r},${c}`}
              data-r={r}
              data-c={c}
              className={`cell${given ? ' given' : ''}${
                phase !== 'gaveup' && bad.cells.has(`${r},${c}`) ? ' bad' : ''
              }`}
              onMouseDown={(e) => {
                if (e.button === 0) clicked(r, c, NEXT)
                else if (e.button === 2) clicked(r, c, PREV)
              }}
            >
              {v === 0 ? <Sun /> : v === 1 ? <Moon /> : null}
              {(cluesAt.get(`${r},${c}`) ?? []).map((clue) => (
                <span
                  key={clue.dir}
                  className={`clue ${clue.dir}${
                    phase !== 'gaveup' && bad.clues.has(clueKey(clue)) ? ' bad' : ''
                  }`}
                >
                  {clue.same ? '=' : '×'}
                </span>
              ))}
            </div>
          )
        }),
      )}
    </div>
  )
}

const Tango: React.FC = () => {
  const [size, setSize] = useState(() => parseSize(location.search))
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [grid, setGrid] = useState<Grid>(() => emptyGrid(size))
  const [undo, setUndo] = useState<Grid[]>([])
  const [phase, setPhase] = useState<Phase>('ready')
  const [startTime, setStartTime] = useState(0)
  const [lastTime, setLastTime] = useState<Result>('DNF')
  const [pbs, setPbs] = useState<string[]>([])
  const [store, setStore] = useState(loadStore)

  const key = String(size)
  const entries = store[key] ?? []

  const updateEntries = (next: Entry[]) => {
    const nextStore = { ...loadStore(), [key]: next }
    saveStore(nextStore)
    setStore(nextStore)
  }

  const record = (time: Result) => {
    setPbs(
      personalBests(
        entries.map((e) => e.time),
        time,
        'lower',
      ),
    )
    updateEntries([...entries, { time, date: Date.now() }])
    setLastTime(time)
  }

  const start = () => {
    const p = generatePuzzle(size)
    setPuzzle(p)
    setGrid(p.givens)
    setUndo([])
    setPhase('solving')
    setStartTime(performance.now())
  }

  const changeSize = (n: number) => {
    history.replaceState(null, '', `?size=${n}`)
    setSize(n)
    setPuzzle(null)
    setGrid(emptyGrid(n))
    setPhase('ready')
  }

  const change = (next: Grid) => {
    if (phase !== 'solving' || !puzzle) return
    setUndo((u) => [...u, grid])
    setGrid(next)
    if (isFull(next) && conflicts(next, puzzle.clues).cells.size === 0) {
      record(performance.now() - startTime)
      setPhase('solved')
    }
  }

  const undoLast = () => {
    const prev = undo.at(-1)
    if (phase !== 'solving' || !prev) return
    setUndo(undo.slice(0, -1))
    setGrid(prev)
  }

  const giveUp = () => {
    if (phase !== 'solving' || !confirm('Give up? This counts as a DNF.')) return
    record('DNF')
    setPhase('gaveup')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault()
        undoLast()
      } else if ((e.key === ' ' || e.key === 'Enter') && phase !== 'solving') {
        e.preventDefault()
        start()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  })

  return (
    <>
      <div id="top">
        <h1>Tango</h1>
        <p>
          Fill the grid with suns and moons. Each row and column holds as many suns as moons, and
          never three of the same in a row. Cells joined by = are the same; cells joined by × are
          opposite. Click a cell to cycle between empty, sun and moon; right-click to go backwards.
        </p>
        <p className="controls">
          Size:{' '}
          <select
            value={size}
            disabled={phase === 'solving'}
            onChange={(e) => {
              changeSize(Number(e.target.value))
            }}
          >
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n}×{n}
              </option>
            ))}
          </select>{' '}
          {phase === 'solving' && puzzle ? (
            <>
              <button onClick={undoLast} disabled={undo.length === 0}>
                Undo
              </button>{' '}
              <button
                onClick={() => {
                  change(puzzle.givens)
                }}
              >
                Clear
              </button>{' '}
              <button onClick={giveUp}>Give up</button>
            </>
          ) : (
            <button onClick={start}>{phase === 'ready' ? 'Start' : 'Next puzzle'}</button>
          )}
          <span className="clock">
            {phase === 'solving' ? (
              <Timer start={startTime} />
            ) : phase === 'ready' ? (
              ''
            ) : lastTime === 'DNF' ? (
              'DNF'
            ) : (
              formatTime(lastTime)
            )}
          </span>
        </p>
      </div>
      <div id="play">
        {puzzle ? (
          <Board puzzle={puzzle} grid={grid} phase={phase} onChange={change} />
        ) : (
          <div className="board placeholder" style={boardVars(size)}>
            Press Start (or space) to begin.
          </div>
        )}
        {phase === 'solved' && (
          <p>
            Solved in {lastTime === 'DNF' ? 'DNF' : formatTime(lastTime)}!
            {pbs.length > 0 && ` New best: ${pbs.join(', ')}!`}
          </p>
        )}
        {phase === 'gaveup' && <p>DNF. The solution is shown above.</p>}
      </div>
      <div id="stats">
        <h2>
          {size}×{size}
        </h2>
        <StatsPanel
          results={entries.map((e) => e.time)}
          dates={entries.map((e) => e.date)}
          better="lower"
          format={formatTime}
          onDelete={(i) => {
            updateEntries(entries.filter((_, j) => j !== i))
          }}
        />
        {phase !== 'solving' && (
          <DataButtons
            filename="tango.json"
            exportData={loadStore}
            importData={(data) => {
              if (!isStore(data)) return false
              saveStore(data)
              setStore(data)
              return true
            }}
          />
        )}
      </div>
    </>
  )
}

export default Tango
