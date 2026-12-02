import { STATS, best, current, type Better, type Result } from './wca.ts'
import './stats-panel.css'

type Props = {
  results: Result[]
  dates: number[]
  better: Better
  /** Formats a numeric value; `single` is true for individual results (not averages). */
  format: (value: number, single: boolean) => string
  onDelete: (index: number) => void
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Local time as `YYYY-MM-DD HH:MM:SS`. */
const formatDate = (ms: number) => {
  const d = new Date(ms)
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  )
}

const StatsPanel: React.FC<Props> = ({ results, dates, better, format, onDelete }) => {
  const show = (v: Result | null, single: boolean) =>
    v === null ? '-' : v === 'DNF' ? 'DNF' : format(v, single)
  if (results.length === 0) {
    return (
      <div className="stats-panel">
        <div>
          <h3>Statistics</h3>
          <p className="empty">No games played yet.</p>
        </div>
        <div>
          <h3>History</h3>
          <p className="empty">Your results will appear here.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="stats-panel">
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
            {STATS.filter((stat) => results.length >= stat.n).map((stat) => (
              <tr key={stat.name}>
                <td>{stat.name}</td>
                <td>{show(current(results, stat, better), stat.kind === 'single')}</td>
                <td>{show(best(results, stat, better), stat.kind === 'single')}</td>
              </tr>
            ))}
            <tr>
              <td>count</td>
              <td>{results.length}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div>
        <h3>History</h3>
        <div className="history">
          <table>
            <tbody>
              {results
                .map((result, i) => ({ result, i }))
                .reverse()
                .map(({ result, i }) => (
                  <tr key={i}>
                    <td>{i + 1}.</td>
                    <td>{show(result, true)}</td>
                    <td>{formatDate(dates[i] ?? 0)}</td>
                    <td>
                      <button
                        className="del"
                        title="Delete"
                        onClick={() => {
                          if (confirm(`Delete result ${show(result, true)}?`)) onDelete(i)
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
    </div>
  )
}

export default StatsPanel
