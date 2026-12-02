/**
 * Puzzle generation benchmark: generates RUNS puzzles of every size of every game and fails
 * if any single one takes longer than LIMIT_MS. Run with `npm run bench`.
 * A new game with generated puzzles gets an entry in GAMES.
 */
import * as queens from '../src/queens/puzzle.ts'
import * as tango from '../src/tango/puzzle.ts'

const GAMES: { name: string; sizes: number[]; generate: (n: number) => unknown }[] = [
  { name: 'queens', sizes: queens.SIZES, generate: queens.generatePuzzle },
  { name: 'tango', sizes: tango.SIZES, generate: tango.generatePuzzle },
]

const RUNS = 200
const LIMIT_MS = 500

const print = (line: string) => process.stdout.write(`${line}\n`)

let failed = false
print('game      size   median      p99      max')
for (const { name, sizes, generate } of GAMES) {
  for (const n of sizes) {
    const times: number[] = []
    for (let i = 0; i < RUNS; i++) {
      const start = performance.now()
      generate(n)
      times.push(performance.now() - start)
    }
    times.sort((a, b) => a - b)
    const at = (q: number) => times[Math.min(RUNS - 1, Math.floor(q * RUNS))]!
    const max = times[RUNS - 1]!
    const over = max > LIMIT_MS
    failed ||= over
    const ms = (x: number) => `${x.toFixed(1)}ms`.padStart(9)
    print(
      `${name.padEnd(8)} ${`${n}×${n}`.padStart(6)}${ms(at(0.5))}${ms(at(0.99))}${ms(max)}${
        over ? `  over ${LIMIT_MS}ms` : ''
      }`,
    )
  }
}
if (failed) {
  print(`\nFAIL: some puzzles took over ${LIMIT_MS}ms to generate.`)
  process.exit(1)
}
print(`\nOK: every puzzle generated in under ${LIMIT_MS}ms.`)
