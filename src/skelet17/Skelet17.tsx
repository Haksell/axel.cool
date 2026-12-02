import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  MACHINE,
  Machine,
  STATE_NAMES,
  STATES,
  grayValue,
  predict,
  sameList,
  segments,
  sigma,
  transitionText,
  type Rule,
} from './machine.ts'

type Entry = {
  step: number
  list: number[]
  /** The rule that led here from the previous configuration, and whether the prediction held. */
  rule: Rule | null
  predicted: boolean
}

type Goal =
  | { kind: 'free' }
  | { kind: 'macro' }
  | { kind: 'overflow' }
  | { kind: 'step'; step: number }

const HISTORY = 200
const CHART_POINTS = 4000
const FRAME_MS = 25

const fmt = (n: number) => n.toLocaleString('en-US')
const listText = (l: number[]) => `[${l.join(', ')}]`

/** Speed slider position → steps per second. */
const speedOf = (x: number) => Math.round(10 ** x)

const parseList = (text: string): number[] | null => {
  const parts = text
    .replace(/[[\]()]/g, '')
    .split(/[\s,]+/)
    .filter(Boolean)
  if (parts.length === 0 || parts.length > 64) return null
  const list = parts.map(Number)
  return list.every((n) => Number.isInteger(n) && n >= 0 && n <= 100000) ? list : null
}

/** Everything the simulation accumulates; lives in a ref so the hot loop never touches React. */
class Session {
  m: Machine
  history: Entry[] = []
  last: number[] | null = null
  macros = 0
  increments = 0
  overflows = 0
  mismatches = 0
  /** One chart point per configuration, thinned by halving when full. */
  chart: { step: number; n: number; len: number }[] = []
  chartEvery = 1
  chartSkip = 0
  origin: string

  constructor(m: Machine, origin: string) {
    this.m = m
    this.origin = origin
    if (m.atMacro()) this.record()
  }

  /** Called whenever the machine sits at a list configuration. */
  record(): Rule | null {
    const list = this.m.list()
    if (!list) return null
    let rule: Rule | null = null
    let predicted = true
    if (this.last) {
      const p = predict(this.last)
      rule = p.rule
      predicted = sameList(p.next, list)
      if (!predicted) this.mismatches++
      else if (rule === 'increment') this.increments++
      else this.overflows++
    }
    this.macros++
    this.last = list
    this.history.push({ step: this.m.steps, list, rule, predicted })
    if (this.history.length > 2 * HISTORY) this.history.splice(0, HISTORY)
    if (++this.chartSkip >= this.chartEvery) {
      this.chartSkip = 0
      this.chart.push({ step: this.m.steps, n: Number(grayValue(list)), len: list.length })
      if (this.chart.length >= CHART_POINTS) {
        this.chart = this.chart.filter((_, i) => i % 2 === 0)
        this.chartEvery *= 2
      }
    }
    return rule
  }
}

const STATE_COLORS = ['#d33', '#1a6', '#36c', '#c80', '#93c']
const ELEMENT_COLORS = ['#f6d7a7', '#bfe0f5']

const useWidth = (ref: React.RefObject<HTMLElement | null>) => {
  const [width, setWidth] = useState(600)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // The content width, without the padding.
    const measure = () => {
      const style = getComputedStyle(el)
      setWidth(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [ref])
  return width
}

const setupCanvas = (canvas: HTMLCanvasElement, width: number, height: number) => {
  const dpr = window.devicePixelRatio || 1
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  return ctx
}

const TapeView = ({ s, width }: { s: Session; width: number }) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const m = s.m
  const list = m.atMacro() ? s.last : null
  const from = Math.min(m.lo, m.pos) - 2
  const to = Math.max(m.hi, m.pos) + 2
  const n = to - from + 1
  const cell = Math.min(22, width / n)
  const height = cell >= 10 ? 64 : 52
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = setupCanvas(canvas, width, height)
    if (!ctx) return
    const used = cell * n
    const x0 = Math.max(0, (width - used) / 2)
    const top = 18
    const h = cell >= 10 ? Math.min(cell, 22) : 22
    // Element bands under the cells, when the tape is a list.
    if (list && m.hi >= m.lo) {
      for (const seg of segments(list)) {
        const x = x0 + (seg.start + m.lo - from) * cell
        ctx.fillStyle = ELEMENT_COLORS[seg.index % 2]!
        ctx.fillRect(x, top + h + 3, Math.max(seg.len * cell, 1), 6)
      }
    }
    if (cell >= 1) {
      for (let p = from; p <= to; p++) {
        const x = x0 + (p - from) * cell
        const v = m.read(p)
        ctx.fillStyle = v ? '#222' : '#fff'
        ctx.fillRect(x, top, cell, h)
        if (cell >= 6) {
          ctx.strokeStyle = '#bbb'
          ctx.lineWidth = 1
          ctx.strokeRect(x + 0.5, top + 0.5, cell - 1, h - 1)
        }
      }
    } else {
      // More cells than pixels: each pixel column shows the density of 1s it covers.
      for (let px = 0; px < width; px++) {
        const a = from + Math.floor(px / cell)
        const b = Math.min(to, from + Math.floor((px + 1) / cell))
        let ones = 0
        for (let p = a; p <= b; p++) ones += m.read(p)
        const shade = Math.round(255 - (220 * ones) / (b - a + 1))
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`
        ctx.fillRect(px, top, 1, h)
      }
    }
    // The head.
    const hx = x0 + (m.pos - from + 0.5) * cell
    ctx.fillStyle = m.halted ? '#000' : STATE_COLORS[m.state]!
    ctx.beginPath()
    ctx.moveTo(hx, top - 1)
    ctx.lineTo(hx - 5, top - 9)
    ctx.lineTo(hx + 5, top - 9)
    ctx.closePath()
    ctx.fill()
    ctx.font = 'bold 11px Helvetica, Arial, sans-serif'
    ctx.textAlign = hx > width - 30 ? 'right' : 'left'
    ctx.fillText(
      m.halted ? 'halt' : STATE_NAMES[m.state]!,
      hx + (hx > width - 30 ? -8 : 8),
      top - 4,
    )
    // Values of the list elements under their bands.
    if (list && cell >= 4) {
      ctx.textAlign = 'center'
      ctx.font = '10px Helvetica, Arial, sans-serif'
      ctx.fillStyle = '#555'
      for (const seg of segments(list)) {
        const x = x0 + (seg.start + m.lo - from + seg.len / 2) * cell
        ctx.fillText(String(list[seg.index]), x, top + h + 20)
      }
    }
  })
  return <canvas ref={ref} className="tape" />
}

const Chart = ({ s, width }: { s: Session; width: number }) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const height = 180
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = setupCanvas(canvas, width, height)
    if (!ctx) return
    const pts = s.chart
    const left = 36
    const right = 8
    const top = 10
    const bottom = 22
    const w = width - left - right
    const h = height - top - bottom
    let maxN = 1
    for (const p of pts) maxN = Math.max(maxN, p.n)
    ctx.strokeStyle = '#ccc'
    ctx.lineWidth = 1
    ctx.strokeRect(left + 0.5, top + 0.5, w, h)
    ctx.fillStyle = '#555'
    ctx.font = '11px Helvetica, Arial, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(fmt(maxN), left - 4, top + 9)
    ctx.fillText('0', left - 4, top + h)
    ctx.textAlign = 'left'
    ctx.fillText('configuration 0', left, height - 6)
    ctx.textAlign = 'right'
    ctx.fillText(`configuration ${fmt(s.macros)}`, left + w, height - 6)
    if (pts.length < 2) return
    ctx.strokeStyle = '#36c'
    ctx.beginPath()
    pts.forEach((p, i) => {
      const x = left + (i / (pts.length - 1)) * w
      const y = top + h - (p.n / maxN) * h
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
  })
  return <canvas ref={ref} className="chart" />
}

const ListView = ({ list }: { list: number[] }) => {
  const p = predict(list)
  const n = grayValue(list)
  const sg = sigma(list)
  const bits: number[] = []
  list.slice(0, -1).reduce((bit, x) => {
    bits.push(bit ^ (x & 1))
    return bit ^ (x & 1)
  }, 0)
  return (
    <div className="list">
      <div className="chips">
        {list.map((x, i) => {
          const cls = ['chip', x % 2 ? 'odd' : 'even']
          if (i === p.bumped) cls.push('bump')
          if (i === list.length - 1) cls.push('last')
          return (
            <div key={i} className={cls.join(' ')}>
              <span className="gray">{bits[i] ?? 'σ'}</span>
              <span className="value">{x}</span>
              <span className="delta">
                {i === p.bumped
                  ? '+1'
                  : p.rule === 'increment' && i === list.length - 1
                    ? '−1'
                    : ''}
              </span>
            </div>
          )
        })}
      </div>
      <p>
        Gray code value <b>n = {n.toString()}</b> (binary{' '}
        {n.toString(2).padStart(list.length - 1, '0')}
        ), σ = <b>{sg > 0 ? '+1' : '−1'}</b> (n counts {sg > 0 ? 'up' : 'down'}), length{' '}
        {list.length}.
      </p>
      <p>
        Next: <b>{p.rule}</b> → {listText(p.next)}
        {p.rule === 'increment' &&
          p.next.length < list.length &&
          ' (the last element hits −1 and vanishes)'}
      </p>
    </div>
  )
}

const ScanResults = ({ prefix }: { prefix: number[] }) => {
  const [rows, setRows] = useState<{ z: number; halt: number | null }[]>([])
  const [running, setRunning] = useState(false)
  const budget = 2_000_000
  const scan = async () => {
    setRunning(true)
    setRows([])
    const out: { z: number; halt: number | null }[] = []
    for (let z = 0; z <= 24; z++) {
      const m = Machine.fromList([...prefix, z])
      const r = m.run(budget, false)
      out.push({ z, halt: r === 'halt' ? m.steps : null })
      setRows([...out])
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    setRunning(false)
  }
  return (
    <div>
      <button onClick={() => void scan()} disabled={running}>
        try z = 0…24
      </button>{' '}
      {running && 'running…'}
      {rows.length > 0 && (
        <table className="scan">
          <tbody>
            {rows.map(({ z, halt }) => (
              <tr key={z} className={halt === null ? '' : 'halts'}>
                <td>{listText([...prefix, z])}</td>
                <td>
                  {halt === null
                    ? `no halt in ${fmt(budget)} steps`
                    : `halts after ${fmt(halt)} steps`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

const Skelet17 = () => {
  const [s, setSession] = useState(() => new Session(Machine.blank(), 'blank tape'))
  const [, redraw] = useReducer((x: number) => x + 1, 0)
  const [playing, setPlaying] = useState(false)
  const [goal, setGoal] = useState<Goal>({ kind: 'free' })
  const [speed, setSpeed] = useState(2)
  const [target, setTarget] = useState('1000000')
  const [custom, setCustom] = useState('1, 2, 8')
  const [prefix, setPrefix] = useState('1, 2')
  const [message, setMessage] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const m = s.m

  /** Runs up to `budget` steps, recording every list configuration; true when the goal is reached. */
  const advance = useCallback(
    (budget: number, g: Goal): boolean => {
      const ss = s
      const start = performance.now()
      let left = budget
      if (g.kind === 'step') left = Math.min(left, g.step - ss.m.steps)
      while (left > 0) {
        const before = ss.m.steps
        const r = ss.m.run(left, true)
        left -= ss.m.steps - before
        if (r === 'halt') {
          setMessage(`Halted after ${fmt(ss.m.steps)} steps.`)
          return true
        }
        if (r === 'macro') {
          const rule = ss.record()
          if (g.kind === 'macro') return true
          if (g.kind === 'overflow' && rule === 'overflow') return true
        }
        if (performance.now() - start > FRAME_MS) break
      }
      return g.kind === 'step' && ss.m.steps >= g.step
    },
    [s],
  )

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    let carry = 0
    const frame = (now: number) => {
      const dt = Math.min(now - last, 100)
      last = now
      // Goals other than free play run flat out.
      const perSecond = goal.kind === 'free' ? speedOf(speed) : 1e10
      carry += (perSecond * dt) / 1000
      const budget = Math.floor(carry)
      carry -= budget
      const reached = budget > 0 && advance(budget, goal)
      redraw()
      if (reached || s.m.halted) {
        setPlaying(false)
        setGoal({ kind: 'free' })
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [playing, goal, speed, advance, s])

  const go = (g: Goal) => {
    setMessage('')
    if (g.kind === 'free') {
      setGoal(g)
      setPlaying((p) => !p)
      return
    }
    setGoal(g)
    setPlaying(true)
  }

  const stepOnce = () => {
    setPlaying(false)
    setGoal({ kind: 'free' })
    advance(1, { kind: 'free' })
    redraw()
  }

  /** Lists are at most a few tape sweeps apart, so the next one is found synchronously. */
  const nextList = () => {
    setPlaying(false)
    setGoal({ kind: 'free' })
    setMessage('')
    advance(1e9, { kind: 'macro' })
    redraw()
  }

  const reset = (machine: Machine, origin: string) => {
    setPlaying(false)
    setGoal({ kind: 'free' })
    setMessage('')
    setSession(new Session(machine, origin))
    redraw()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === ' ') {
        e.preventDefault()
        go({ kind: 'free' })
      } else if (e.key === '.') stepOnce()
      else if (e.key === 'ArrowRight') nextList()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const customList = parseList(custom)
  const prefixList = parseList(prefix)
  const targetStep = Number(target.replace(/[_,\s]/g, ''))
  const read = m.read(m.pos)
  const history = s.history.slice(-HISTORY).reverse()
  const busy = playing && goal.kind !== 'free'

  return (
    <div className="skelet" ref={box}>
      <div className="box">
        <h1>Skelet 17</h1>
        <p>
          <code>{MACHINE}</code> was one of the last holdouts of{' '}
          <a href="https://bbchallenge.org">BB(5)</a>: one of the few five-state Turing machines
          whose non-halting needed a proof of its own. Its tape, whenever its head is in state B at
          the right end, encodes a list of numbers that behaves like a{' '}
          <a href="https://en.wikipedia.org/wiki/Gray_code">Gray code</a> counter. Read more on the{' '}
          <a href="https://wiki.bbchallenge.org/wiki/Skelet_17">bbchallenge wiki</a>.
        </p>
      </div>

      <h2>The machine</h2>
      <table className="tm">
        <thead>
          <tr>
            <th></th>
            {STATES.map((c, i) => (
              <th key={c} style={{ color: STATE_COLORS[i] }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 1].map((r) => (
            <tr key={r}>
              <th>{r}</th>
              {STATES.map((c, i) => (
                <td key={c} className={!m.halted && i === m.state && r === read ? 'current' : ''}>
                  {transitionText(i, r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="controls">
        <button onClick={stepOnce}>step</button>
        <button onClick={nextList}>next list</button>
        <button onClick={() => go({ kind: 'overflow' })}>next overflow</button>
        <button onClick={() => go({ kind: 'free' })}>
          {playing && goal.kind === 'free' ? 'pause' : 'run'}
        </button>
        <label>
          speed{' '}
          <input
            type="range"
            min={0}
            max={9}
            step={0.5}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />{' '}
          {fmt(speedOf(speed))} steps/s
        </label>
      </div>
      <div className="controls">
        <label>
          go to step{' '}
          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="num"
          />
        </label>
        <button
          disabled={!Number.isSafeInteger(targetStep) || targetStep <= m.steps}
          onClick={() => go({ kind: 'step', step: targetStep })}
        >
          go
        </button>
        {busy && <button onClick={() => setPlaying(false)}>stop</button>}
        <button onClick={() => reset(Machine.blank(), 'blank tape')}>reset</button>
      </div>

      <p className="status">
        Step <b>{fmt(m.steps)}</b> · state <b>{m.halted ? 'halted' : STATE_NAMES[m.state]}</b> ·
        tape {fmt(Math.max(0, m.hi - m.lo + 1))} cells · {fmt(s.macros)} lists ({fmt(s.increments)}{' '}
        increments, {fmt(s.overflows)} overflows
        {s.mismatches > 0 && `, ${s.mismatches} unpredicted`}) · from {s.origin}
        {message && (
          <>
            {' '}
            · <b>{message}</b>
          </>
        )}
      </p>

      <TapeView s={s} width={width} />

      <h2>The list</h2>
      {m.atMacro() && s.last ? (
        <ListView list={s.last} />
      ) : (
        <p className="muted">
          The head is moving: the tape only reads as a list when the head is in state B, right of
          every 1 (<i>B&gt; 0^∞</i>). Last list{s.last ? `: ${listText(s.last)}` : ': none yet'}.
        </p>
      )}

      <h2>Gray code value over time</h2>
      <Chart s={s} width={width} />

      <h2>History</h2>
      <div className="history">
        <table>
          <thead>
            <tr>
              <th>step</th>
              <th>rule</th>
              <th>list</th>
              <th>n</th>
              <th>σ</th>
            </tr>
          </thead>
          <tbody>
            {history.map((e) => (
              <tr key={e.step} className={e.rule ?? ''}>
                <td>{fmt(e.step)}</td>
                <td>
                  {e.rule ?? 'start'}
                  {!e.predicted && ' ⚠'}
                </td>
                <td className="mono">{listText(e.list)}</td>
                <td>{grayValue(e.list).toString()}</td>
                <td>{sigma(e.list) > 0 ? '+' : '−'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>How it works</h2>
      <p>
        When the head is in state B at the right end, the tape is{' '}
        <span className="mono">0^∞ (10)^a₀ 1 (10)^a₁ 1 … 1 (10)^aₖ B&gt; 0^∞</span>: blocks of{' '}
        <span className="mono">10</span> separated by single 1s, which this page reads as the list
        [a₀, a₁, …, aₖ]. The parities of every element but the last, read as a Gray code, give a
        number <b>n</b>; the parity of the whole list gives a direction <b>σ</b>. Between two lists,
        one of two rules applies (checked live above: a ⚠ would mark a transition they fail to
        predict):
      </p>
      <ul>
        <li>
          <b>increment</b>: if the rightmost odd element is at index i ≥ 1, element i−1 grows by one
          and the last element shrinks by one. That flips two parities, which is exactly one step of
          a <a href="https://en.wikipedia.org/wiki/Gray_code">Lucal Gray code</a> counter: n moves
          by σ, while σ stays put. When the last element is already 0 it becomes −1 and vanishes, a
          step that the wiki calls “virtual”.
        </li>
        <li>
          <b>overflow</b>: otherwise the counter has run out, and the list gets longer: [a₀, a₁, …,
          z] becomes [0, 0, a₀+1, a₁, …, z−1] (or [0, 0, 1, a₀+1, a₁, …, z−1] when a₀ is odd).
        </li>
      </ul>
      <p>
        Increments make up almost every transition, and their share tends to 1: the machine is a
        Gray code counter running back and forth while its list slowly grows. Proving that it never
        halts took a proof of its own (by Chris Xu, building on savask's analysis), formalized in
        Coq by mxdys for the BB(5) proof.
      </p>

      <h2>Start anywhere</h2>
      <p>
        Load any list onto the tape (head in state B at the right end) and watch what the machine
        does with it.
      </p>
      <div className="controls">
        <input
          type="text"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          className="wide"
        />
        <button
          disabled={!customList}
          onClick={() => customList && reset(Machine.fromList(customList), listText(customList))}
        >
          load
        </button>
      </div>
      <p>
        Skelet 17 is{' '}
        <a href="https://wiki.bbchallenge.org/wiki/Irregular_Turing_Machine">irregular</a>: no
        regular language of tapes contains its blank-tape run while excluding every halting tape
        (proven by Daniel Yuan in 2024). The idea: make the last element large enough and the Gray
        counter runs down to 0 without ever switching direction, and the machine halts; yet on the
        real run the last element grows without bound. Try a prefix below with last elements from 0
        to 24:
      </p>
      <div className="controls">
        <input
          type="text"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          className="wide"
        />
        <span className="muted">, z</span>
      </div>
      {prefixList ? (
        <ScanResults key={prefixList.join(',')} prefix={prefixList} />
      ) : (
        <p>Not a list.</p>
      )}

      <p className="muted footer">
        Keys: space runs or pauses, → jumps to the next list, . takes one step. Further reading:{' '}
        <a href="https://docs.bbchallenge.org/other/skelet17_savasks_analysis.pdf">
          savask's analysis
        </a>
        , <a href="https://chrisxudoesmath.com/papers/skelet17.pdf">Chris Xu's proof</a>,{' '}
        <a href="https://github.com/ccz181078/Coq-BB5/blob/main/CoqBB5/BB5/BB5_Skelet17.v">
          the Coq proof
        </a>
        .
      </p>
    </div>
  )
}

export default Skelet17
