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

/** Distinct pastels; region labels are shuffled, so colors are assigned at random. */
const PALETTE = [
  '#f4a6a6',
  '#f9c98d',
  '#f6e58d',
  '#b8e994',
  '#7fd8be',
  '#9fd3f5',
  '#a5b4fc',
  '#d6a8f0',
  '#f7b2d9',
  '#d9c2a5',
  '#c8d1d9',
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
    row.forEach((region, c) => {
      if (grid[r]![c] !== 'empty') return
      const hit = queens.some(
        ([qr, qc]) =>
          qr === r ||
          qc === c ||
          regions[qr]![qc] === region ||
          (Math.abs(qr - r) <= 1 && Math.abs(qc - c) <= 1),
      )
      if (hit) out.add(`${r},${c}`)
    })
  })
  return out
}

const countQueens = (grid: Grid) => grid.flat().filter((m) => m === 'queen').length

const NEXT_MARK: Record<Mark, Mark> = { empty: 'cross', cross: 'queen', queen: 'empty' }

/** `grid` is the drag's own latest grid, so fast moves never build on a stale render. */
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
    const el = document.elementFromPoint(x, y)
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
      className="board"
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
        if (d && !d.moved) onChange(set(grid, d.r, d.c, NEXT_MARK[effective(grid, d.r, d.c)]), true)
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      {regions.map((row, r) =>
        row.map((region, c) => {
          const thick = (other: number | undefined) =>
            other === undefined || other !== region ? '2px solid #333' : '1px solid #0002'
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
              className={`cell ${shownMark}${bad.has(`${r},${c}`) ? ' bad' : ''}${
                phase !== 'gaveup' && grid[r]![c] === 'empty' && shownMark === 'cross'
                  ? ' auto'
                  : ''
              }`}
              style={{
                background: regionColor(region),
                borderTop: thick(regions[r - 1]?.[c]),
                borderLeft: thick(row[c - 1]),
                borderBottom: r === n - 1 ? '2px solid #333' : undefined,
                borderRight: c === n - 1 ? '2px solid #333' : undefined,
              }}
            >
              {shownMark === 'queen' ? '♛' : shownMark === 'cross' ? '×' : ''}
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
          not even diagonally. Click a cell to cycle between empty, × and ♛; drag to cross out
          several cells. With Auto ×, placing a queen crosses out every cell it rules out.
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
            style={{ width: size * CELL_PX + 2, height: size * CELL_PX + 2 }}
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
