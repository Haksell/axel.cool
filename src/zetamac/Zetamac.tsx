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
import { generateProblem } from './problems.ts'
import { STATS, bestOf, currentOf, loadStore, saveStore, type Entry } from './stats.ts'

type Phase = 'settings' | 'playing' | 'done'

const fmt = (v: number | null, digits: number) => (v === null ? '-' : v.toFixed(digits))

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

const Game: React.FC<{ settings: Settings; onEnd: (score: number) => void }> = ({
  settings,
  onEnd,
}) => {
  const [problem, setProblem] = useState(() => generateProblem(settings))
  const [answer, setAnswer] = useState('')
  const [score, setScore] = useState(0)
  const [left, setLeft] = useState(settings.duration)
  const scoreRef = useRef(0)
  const onEndRef = useRef(onEnd)

  useEffect(() => {
    onEndRef.current = onEnd
  })

  useEffect(() => {
    const start = performance.now()
    const id = setInterval(() => {
      const remaining = Math.max(
        0,
        settings.duration - Math.floor((performance.now() - start) / 1000),
      )
      setLeft(remaining)
      if (remaining === 0) {
        clearInterval(id)
        onEndRef.current(scoreRef.current)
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
                scoreRef.current += 1
                setScore(scoreRef.current)
                setAnswer('')
                setProblem(generateProblem(settings))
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

const StatsPanel: React.FC<{ entries: Entry[]; onDelete: (i: number) => void }> = ({
  entries,
  onDelete,
}) => {
  const scores = entries.map((e) => e.score)
  return (
    <div className="panels">
      <div>
        <h3>Statistics</h3>
        <table>
          <thead>
            <tr>
              <th></th>
              <th>current</th>
              <th>best</th>
            </tr>
          </thead>
          <tbody>
            {STATS.map((stat) => (
              <tr key={stat.name}>
                <td>{stat.name}</td>
                <td>{fmt(currentOf(scores, stat), stat.n === 1 ? 0 : 2)}</td>
                <td>{fmt(bestOf(scores, stat), stat.n === 1 ? 0 : 2)}</td>
              </tr>
            ))}
            <tr>
              <td>games</td>
              <td>{entries.length}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {entries.length > 0 && (
        <div>
          <h3>History</h3>
          <div className="history">
            <table>
              <tbody>
                {entries
                  .map((e, i) => ({ e, i }))
                  .reverse()
                  .map(({ e, i }) => (
                    <tr key={i}>
                      <td>{i + 1}.</td>
                      <td>{e.score}</td>
                      <td>{new Date(e.date).toLocaleString()}</td>
                      <td>
                        <button
                          className="del"
                          title="Delete"
                          onClick={() => {
                            if (confirm(`Delete score ${e.score}?`)) onDelete(i)
                          }}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

const DataButtons: React.FC<{ onImport: () => void }> = ({ onImport }) => {
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <p>
      <button
        onClick={() => {
          const blob = new Blob([JSON.stringify(loadStore())], { type: 'application/json' })
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = 'zetamac.json'
          a.click()
          URL.revokeObjectURL(a.href)
        }}
      >
        Export
      </button>{' '}
      <button onClick={() => fileRef.current?.click()}>Import</button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            const data = JSON.parse(await file.text())
            if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error()
            if (!confirm('Replace all saved scores with the imported file?')) return
            saveStore(data)
            onImport()
          } catch {
            alert('Invalid file.')
          }
        }}
      />
    </p>
  )
}

const Zetamac: React.FC = () => {
  const [settings, setSettings] = useState(() => parseSettings(location.search))
  const [phase, setPhase] = useState<Phase>('settings')
  const [store, setStore] = useState(loadStore)
  const [lastScore, setLastScore] = useState(0)
  const [pbs, setPbs] = useState<string[]>([])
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

  const end = (score: number) => {
    const before = entries.map((e) => e.score)
    const after = [...before, score]
    setPbs(
      STATS.filter((stat) => {
        const prev = bestOf(before, stat)
        const next = bestOf(after, stat)
        return prev !== null && next !== null && next > prev
      }).map((stat) => stat.name),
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
        entries={entries}
        onDelete={(i) => updateEntries(entries.filter((_, j) => j !== i))}
      />
      {phase === 'settings' && <DataButtons onImport={() => setStore(loadStore())} />}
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
