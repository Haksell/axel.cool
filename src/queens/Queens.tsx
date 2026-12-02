import { useEffect, useRef, useState } from 'react'
import { generatePuzzle, type Puzzle } from './puzzle.ts'
import { formatTime, isStore, loadStore, saveStore, type Entry } from './store.ts'
import { personalBests, type Result } from '../lib/wca.ts'
import StatsPanel from '../lib/StatsPanel.tsx'
import DataButtons from '../lib/DataButtons.tsx'

type Mark = 'empty' | 'cross' | 'queen'
type Grid = Mark[][]
type Phase = 'ready' | 'solving' | 'solved' | 'gaveup'

const SIZES = [5, 6, 7, 8, 9, 10, 11]
const DEFAULT_SIZE = 8
const CELL_PX = 48
const AUTO_X_KEY = 'queens:autoX'

const parseSize = (query: string) => {
  const n = Number(new URLSearchParams(query).get('size'))
  return SIZES.includes(n) ? n : DEFAULT_SIZE
}

const emptyGrid = (n: number): Grid => Array.from({ length: n }, () => Array<Mark>(n).fill('empty'))

/** Saturated, LinkedIn-inspired colors; region labels are shuffled, so colors are assigned at random. */
const PALETTE = [
  '#ff7b60', // coral
  '#ffc992', // orange
  '#e6f388', // lime yellow
  '#a3d97f', // green
  '#62d9c7', // teal
  '#8ec5ff', // blue
  '#b49cf0', // purple
  '#ef8fc8', // pink
  '#c9b48f', // tan
  '#d4d4d4', // gray
  '#f5e050', // yellow
]

const regionColor = (region: number) => PALETTE[region % PALETTE.length]!

/** Keys "r,c" of queens that break a rule (row, column, region, or touching). */
const conflicts = (grid: Grid, regions: number[][]): Set<string> => {
  const queens: [number, number][] = []
  grid.forEach((row, r) => {
    row.forEach((m, c) => {
      if (m === 'queen') queens.push([r, c])
    })
  })
  const bad = new Set<string>()
  queens.forEach(([r1, c1], i) => {
    for (const [r2, c2] of queens.slice(i + 1)) {
      if (
        r1 === r2 ||
        c1 === c2 ||
        regions[r1]![c1] === regions[r2]![c2] ||
        (Math.abs(r1 - r2) <= 1 && Math.abs(c1 - c2) <= 1)
      ) {
        bad.add(`${r1},${c1}`)
        bad.add(`${r2},${c2}`)
      }
    }
  })
  return bad
}

/** Whether a queen at (qr, qc) rules out (r, c): same row, column or region, or touching. */
const rulesOut = (regions: number[][], qr: number, qc: number, r: number, c: number) =>
  qr === r ||
  qc === c ||
  regions[qr]![qc] === regions[r]![c] ||
  (Math.abs(qr - r) <= 1 && Math.abs(qc - c) <= 1)

/** Keys "r,c" of empty cells that a queen rules out: same row, column or region, or touching. */
const attacked = (grid: Grid, regions: number[][]): Set<string> => {
  const queens: [number, number][] = []
  grid.forEach((row, r) => {
    row.forEach((m, c) => {
      if (m === 'queen') queens.push([r, c])
    })
  })
  const out = new Set<string>()
  regions.forEach((row, r) => {
    row.forEach((_, c) => {
      if (grid[r]![c] !== 'empty') return
      if (queens.some(([qr, qc]) => rulesOut(regions, qr, qc, r, c))) out.add(`${r},${c}`)
    })
  })
  return out
}

/**
 * Removes the queen at (qr, qc) along with every cross it rules out that no other queen
 * also rules out.
 */
const removeQueen = (grid: Grid, regions: number[][], qr: number, qc: number): Grid => {
  const queens: [number, number][] = []
  grid.forEach((row, r) => {
    row.forEach((m, c) => {
      if (m === 'queen' && !(r === qr && c === qc)) queens.push([r, c])
    })
  })
  return grid.map((row, r) =>
    row.map((m, c) => {
      if (r === qr && c === qc) return 'empty'
      if (
        m === 'cross' &&
        rulesOut(regions, qr, qc, r, c) &&
        !queens.some(([or, oc]) => rulesOut(regions, or, oc, r, c))
      )
        return 'empty'
      return m
    }),
  )
}

const countQueens = (grid: Grid) => grid.flat().filter((m) => m === 'queen').length

const NEXT_MARK: Record<Mark, Mark> = { empty: 'cross', cross: 'queen', queen: 'empty' }

/** `grid` is the drag's own latest grid, so fast moves never build on a stale render. */
const Crown: React.FC = () => (
  <svg className="crown" viewBox="0 0 24 24" aria-label="Queen">
    <title>Queen</title>
    <g clip-path="url(#clip0_3812_70403)">
      <path d="M23.25 7C23.25 7.69 22.69 8.25 22 8.25C21.89 8.25 21.78 8.21 21.68 8.18L19 17.99H5L2.32 8.18C2.21 8.21 2.11 8.25 2 8.25C1.31 8.25 0.75 7.69 0.75 7C0.75 6.31 1.31 5.75 2 5.75C2.69 5.75 3.25 6.31 3.25 7C3.25 7.31 3.13 7.59 2.94 7.8L9 13L11.65 4.18C11.14 4.03 10.75 3.57 10.75 3C10.75 2.31 11.31 1.75 12 1.75C12.69 1.75 13.25 2.31 13.25 3C13.25 3.56 12.87 4.02 12.35 4.18L15 13L21.06 7.8C20.87 7.58 20.75 7.31 20.75 7C20.75 6.31 21.31 5.75 22 5.75C22.69 5.75 23.25 6.31 23.25 7ZM19 19H5C4.45 19 4 19.45 4 20C4 20.55 4.45 21 5 21H19C19.55 21 20 20.55 20 20C20 19.45 19.55 19 19 19Z"></path>
    </g>
    <defs>
      <clipPath id="clip0_3812_70403">
        <rect width="24" height="24" fill="white"></rect>
      </clipPath>
    </defs>
  </svg>
)

type Drag = { r: number; c: number; startMark: Mark; moved: boolean; grid: Grid }

const Board: React.FC<{
  puzzle: Puzzle
  grid: Grid
  phase: Phase
  autoX: boolean
  onChange: (grid: Grid, pushHistory: boolean) => void
}> = ({ puzzle, grid, phase, autoX, onChange }) => {
  const { n, regions } = puzzle
  const drag = useRef<Drag | null>(null)
  const bad = conflicts(grid, regions)
  // Automatic crosses are derived from the queens, never stored: removing a queen removes them.
  // Queens never change during a drag, so this stays valid for the whole drag.
  const auto = autoX ? attacked(grid, regions) : new Set<string>()
  /** The mark a cell shows: its stored mark, or a cross if a queen rules it out. */
  const effective = (g: Grid, r: number, c: number): Mark =>
    g[r]![c] === 'empty' && auto.has(`${r},${c}`) ? 'cross' : g[r]![c]!
  const interactive = phase === 'solving'

  const cellAt = (x: number, y: number): [number, number] | null => {
    // The hit may be inside the cell (e.g. the crown's SVG path), so walk up to the cell itself.
    const el = document.elementFromPoint(x, y)?.closest('[data-r]')
    if (!(el instanceof HTMLElement) || el.dataset['r'] === undefined) return null
    return [Number(el.dataset['r']), Number(el.dataset['c'])]
  }

  const set = (g: Grid, r: number, c: number, m: Mark): Grid =>
    g.map((row, i) => (i === r ? row.map((x, j) => (j === c ? m : x)) : row))

  /** While dragging, cross out empty cells (or erase crosses if the drag began on one). */
  const paint = (g: Grid, r: number, c: number, startMark: Mark): Grid => {
    if (startMark === 'cross') return g[r]![c] === 'cross' ? set(g, r, c, 'empty') : g
    return effective(g, r, c) === 'empty' ? set(g, r, c, 'cross') : g
  }

  return (
    <div
      className={`board${interactive ? ' interactive' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${n}, ${CELL_PX}px)`,
        gridTemplateRows: `repeat(${n}, ${CELL_PX}px)`,
      }}
      onPointerDown={(e) => {
        if (!interactive || e.button !== 0) return
        const cell = cellAt(e.clientX, e.clientY)
        if (!cell) return
        const [r, c] = cell
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { r, c, startMark: effective(grid, r, c), moved: false, grid }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const cell = cellAt(e.clientX, e.clientY)
        if (!cell) return
        const [r, c] = cell
        if (r === d.r && c === d.c) return
        const first = !d.moved
        let g = d.grid
        if (first) {
          d.moved = true
          g = paint(g, d.r, d.c, d.startMark)
        }
        g = paint(g, r, c, d.startMark)
        d.grid = g
        onChange(g, first)
        d.r = r
        d.c = c
      }}
      onPointerUp={() => {
        const d = drag.current
        drag.current = null
        if (!d || d.moved) return
        onChange(
          grid[d.r]![d.c] === 'queen'
            ? removeQueen(grid, regions, d.r, d.c)
            : set(grid, d.r, d.c, NEXT_MARK[effective(grid, d.r, d.c)]),
          true,
        )
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      {regions.map((row, r) =>
        row.map((region, c) => {
          const edgeTop = r > 0 && regions[r - 1]![c] !== region
          const edgeLeft = c > 0 && row[c - 1] !== region
          const shownMark: Mark =
            phase === 'gaveup'
              ? puzzle.solution[r] === c
                ? 'queen'
                : 'empty'
              : effective(grid, r, c)
          return (
            <div
              key={`${r},${c}`}
              data-r={r}
              data-c={c}
              className={`cell ${shownMark}${bad.has(`${r},${c}`) ? ' bad' : ''}`}
              style={{ background: regionColor(region) }}
            >
              {edgeTop && <span className="edge top" />}
              {edgeLeft && <span className="edge left" />}
              {shownMark === 'queen' ? <Crown /> : shownMark === 'cross' ? '×' : ''}
            </div>
          )
        }),
      )}
    </div>
  )
}

const Timer: React.FC<{ start: number }> = ({ start }) => {
  const [now, setNow] = useState(start)
  useEffect(() => {
    const id = setInterval(() => {
      setNow(performance.now())
    }, 100)
    return () => {
      clearInterval(id)
    }
  }, [])
  return <>{Math.floor((now - start) / 1000)}</>
}

const Queens: React.FC = () => {
  const [size, setSize] = useState(() => parseSize(location.search))
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [grid, setGrid] = useState<Grid>(() => emptyGrid(size))
  const [undo, setUndo] = useState<Grid[]>([])
  const [phase, setPhase] = useState<Phase>('ready')
  const [startTime, setStartTime] = useState(0)
  const [lastTime, setLastTime] = useState<Result>('DNF')
  const [pbs, setPbs] = useState<string[]>([])
  const [store, setStore] = useState(loadStore)
  const [autoX, setAutoX] = useState(() => localStorage.getItem(AUTO_X_KEY) !== '0')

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
    setPuzzle(generatePuzzle(size))
    setGrid(emptyGrid(size))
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

  const change = (next: Grid, pushHistory: boolean) => {
    if (phase !== 'solving' || !puzzle) return
    if (pushHistory) setUndo((u) => [...u, grid])
    setGrid(next)
    if (countQueens(next) === size && conflicts(next, puzzle.regions).size === 0) {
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
        <h1>Queens</h1>
        <p>
          Place one queen in each row, column and colored region. Queens cannot touch each other,
          not even diagonally. Click a cell to cycle between empty, × and queen; drag to cross out
          several cells. With Auto ×, placing a queen crosses out every cell it rules out. Clicking
          a queen removes it along with the crosses it accounts for.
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
          {phase === 'solving' ? (
            <>
              <button onClick={undoLast} disabled={undo.length === 0}>
                Undo
              </button>{' '}
              <button
                onClick={() => {
                  change(emptyGrid(size), true)
                }}
              >
                Clear
              </button>{' '}
              <button onClick={giveUp}>Give up</button>
            </>
          ) : (
            <button onClick={start}>{phase === 'ready' ? 'Start' : 'Next puzzle'}</button>
          )}
          <label className="auto-x">
            <input
              type="checkbox"
              checked={autoX}
              onChange={(e) => {
                localStorage.setItem(AUTO_X_KEY, e.target.checked ? '1' : '0')
                setAutoX(e.target.checked)
              }}
            />{' '}
            Auto ×
          </label>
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
          <Board puzzle={puzzle} grid={grid} phase={phase} autoX={autoX} onChange={change} />
        ) : (
          <div
            className="board placeholder"
            style={{ width: size * CELL_PX + 6, height: size * CELL_PX + 6 }}
          >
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
            filename="queens.json"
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

export default Queens
