import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  DURATIONS,
  TWO_DIGIT_MULTIPLICATION,
  isValid,
  parseSettings,
  settingsKey,
  type Range,
  type Settings,
} from './settings.ts'
import { generateProblem, type Problem } from './problems.ts'
import { isStore, loadStore, saveStore, type Entry } from './stats.ts'
import { personalBests } from '../lib/wca.ts'
import StatsPanel from '../lib/StatsPanel.tsx'
import DataButtons from '../lib/DataButtons.tsx'

type Phase = 'settings' | 'playing' | 'done'

/** The question that took longest; `answered` is false for the one left on screen at the buzzer. */
type Slowest = Problem & { ms: number; answered: boolean }

/** Text input like the original; invalid text makes the number NaN, which disables Start. */
const NumberInput: React.FC<{ value: number; onChange: (n: number) => void }> = ({
  value,
  onChange,
}) => {
  const [text, setText] = useState(Number.isNaN(value) ? '' : String(value))
  return (
    <input
      type="text"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const t = e.target.value.trim()
        onChange(/^\d+$/.test(t) ? Number(t) : NaN)
      }}
    />
  )
}

const RangeInputs: React.FC<{ value: Range; onChange: (r: Range) => void }> = ({
  value,
  onChange,
}) => (
  <>
    (<NumberInput value={value.min} onChange={(min) => onChange({ ...value, min })} /> to{' '}
    <NumberInput value={value.max} onChange={(max) => onChange({ ...value, max })} />)
  </>
)

const SettingsForm: React.FC<{
  settings: Settings
  setSettings: (s: Settings) => void
  onStart: () => void
}> = ({ settings: s, setSettings, onStart }) => {
  // Bumped when settings are replaced wholesale, so the text inputs reinitialize.
  const [formId, setFormId] = useState(0)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...s, [k]: v })
  const replace = (next: Settings) => {
    setSettings(next)
    setFormId((id) => id + 1)
  }
  return (
    <div id="welcome">
      <h1>Arithmetic Game</h1>
      <p>
        The Arithmetic Game is a fast-paced speed drill where you are given two minutes to solve as
        many arithmetic problems as you can.
      </p>
      <form
        key={formId}
        className="game-options"
        onSubmit={(e) => {
          e.preventDefault()
          if (isValid(s)) onStart()
        }}
      >
        <dl>
          <dt>
            <label>
              <input
                type="checkbox"
                checked={s.add}
                onChange={(e) => set('add', e.target.checked)}
              />{' '}
              Addition
            </label>
          </dt>
          <dd>
            Range: <RangeInputs value={s.addLeft} onChange={(r) => set('addLeft', r)} /> +{' '}
            <RangeInputs value={s.addRight} onChange={(r) => set('addRight', r)} />
          </dd>
          <dt>
            <label>
              <input
                type="checkbox"
                checked={s.sub}
                onChange={(e) => set('sub', e.target.checked)}
              />{' '}
              Subtraction
            </label>
          </dt>
          <dd>Addition problems in reverse.</dd>
          <dt>
            <label>
              <input
                type="checkbox"
                checked={s.mul}
                onChange={(e) => set('mul', e.target.checked)}
              />{' '}
              Multiplication
            </label>
          </dt>
          <dd>
            Range: <RangeInputs value={s.mulLeft} onChange={(r) => set('mulLeft', r)} /> ×{' '}
            <RangeInputs value={s.mulRight} onChange={(r) => set('mulRight', r)} />
          </dd>
          <dt>
            <label>
              <input
                type="checkbox"
                checked={s.div}
                onChange={(e) => set('div', e.target.checked)}
              />{' '}
              Division
            </label>
          </dt>
          <dd>Multiplication problems in reverse.</dd>
        </dl>
        <p>
          Duration:{' '}
          <select value={s.duration} onChange={(e) => set('duration', Number(e.target.value))}>
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d} seconds
              </option>
            ))}
          </select>
        </p>
        <input type="submit" value="Start" disabled={!isValid(s)} />
        <button type="button" onClick={() => replace(DEFAULT_SETTINGS)}>
          Reset settings
        </button>{' '}
        <button
          type="button"
          onClick={() => replace({ ...TWO_DIGIT_MULTIPLICATION, duration: s.duration })}
        >
          2-digit multiplication
        </button>
      </form>
    </div>
  )
}

const Game: React.FC<{
  settings: Settings
  onEnd: (score: number, slowest: Slowest) => void
}> = ({ settings, onEnd }) => {
  const [problem, setProblem] = useState(() => generateProblem(settings))
  const [answer, setAnswer] = useState('')
  const [score, setScore] = useState(0)
  const [left, setLeft] = useState(settings.duration)
  const scoreRef = useRef(0)
  const problemRef = useRef(problem)
  const problemStart = useRef(0)
  const slowest = useRef<Slowest | null>(null)
  const onEndRef = useRef(onEnd)

  useEffect(() => {
    onEndRef.current = onEnd
  })

  useEffect(() => {
    const start = performance.now()
    problemStart.current = start
    const id = setInterval(() => {
      const remaining = Math.max(
        0,
        settings.duration - Math.floor((performance.now() - start) / 1000),
      )
      setLeft(remaining)
      if (remaining === 0) {
        clearInterval(id)
        const ms = performance.now() - problemStart.current
        const best = slowest.current
        onEndRef.current(
          scoreRef.current,
          best && best.ms >= ms ? best : { ...problemRef.current, ms, answered: false },
        )
      }
    }, 50)
    return () => clearInterval(id)
  }, [settings.duration])

  return (
    <div id="game">
      <span className="left">Seconds left: {left}</span>
      <span className="correct">Score: {score}</span>
      <div className="banner">
        <div className="start">
          <span className="problem">{problem.text}</span> ={' '}
          <input
            className="answer"
            autoFocus
            inputMode="numeric"
            value={answer}
            onChange={(e) => {
              if (e.target.value.trim() === String(problem.answer)) {
                const now = performance.now()
                const ms = now - problemStart.current
                if (!slowest.current || ms > slowest.current.ms)
                  slowest.current = { ...problem, ms, answered: true }
                problemStart.current = now
                scoreRef.current += 1
                setScore(scoreRef.current)
                setAnswer('')
                problemRef.current = generateProblem(settings)
                setProblem(problemRef.current)
              } else {
                setAnswer(e.target.value)
              }
            }}
          />
        </div>
      </div>
    </div>
  )
}

const Zetamac: React.FC = () => {
  const [settings, setSettings] = useState(() => parseSettings(location.search))
  const [phase, setPhase] = useState<Phase>('settings')
  const [store, setStore] = useState(loadStore)
  const [lastScore, setLastScore] = useState(0)
  const [pbs, setPbs] = useState<string[]>([])
  const [slowest, setSlowest] = useState<Slowest | null>(null)
  const [gameId, setGameId] = useState(0)

  const key = settingsKey(settings)
  const entries = store[key] ?? []

  const updateEntries = (next: Entry[]) => {
    const nextStore = { ...loadStore(), [key]: next }
    saveStore(nextStore)
    setStore(nextStore)
  }

  const start = () => {
    history.replaceState(null, '', `?${key}`)
    setGameId((id) => id + 1)
    setPhase('playing')
  }

  const end = (score: number, slowestQuestion: Slowest) => {
    setSlowest(slowestQuestion)
    setPbs(
      personalBests(
        entries.map((e) => e.score),
        score,
        'higher',
      ),
    )
    updateEntries([...entries, { score, date: Date.now() }])
    setLastScore(score)
    setPhase('done')
  }

  useEffect(() => {
    if (phase !== 'done') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') start()
    }
    // Delay so a keystroke at the buzzer cannot immediately restart the game.
    const id = setTimeout(() => window.addEventListener('keydown', onKey), 1000)
    return () => {
      clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  })

  const stats = (
    <div id="stats">
      <StatsPanel
        results={entries.map((e) => e.score)}
        dates={entries.map((e) => e.date)}
        better="higher"
        format={(v, single) => v.toFixed(single ? 0 : 2)}
        onDelete={(i) => updateEntries(entries.filter((_, j) => j !== i))}
      />
      {phase === 'settings' && (
        <DataButtons
          filename="zetamac.json"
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
  )

  if (phase === 'playing') return <Game key={gameId} settings={settings} onEnd={end} />

  if (phase === 'done')
    return (
      <>
        <div id="game">
          <span className="left">Seconds left: 0</span>
          <span className="correct">Score: {lastScore}</span>
          <div className="banner">
            <div className="end">
              <p className="correct">Score: {lastScore}</p>
              {pbs.length > 0 && <p>New best: {pbs.join(', ')}!</p>}
              {slowest && (
                <p>
                  Slowest: {slowest.text} = {slowest.answer} ({(slowest.ms / 1000).toFixed(1)}s
                  {slowest.answered ? '' : ', unanswered'})
                </p>
              )}
              <p>
                <a
                  href=""
                  onClick={(e) => {
                    e.preventDefault()
                    start()
                  }}
                >
                  Try again
                </a>{' '}
                or{' '}
                <a
                  href=""
                  onClick={(e) => {
                    e.preventDefault()
                    setPhase('settings')
                  }}
                >
                  change settings
                </a>
                .
              </p>
            </div>
          </div>
        </div>
        {stats}
      </>
    )

  return (
    <>
      <SettingsForm settings={settings} setSettings={setSettings} onStart={start} />
      {stats}
    </>
  )
}

export default Zetamac
