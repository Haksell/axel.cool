// Skelet 17: 1RB---_0LC1RE_0LD1LC_1RA1LB_0RB0RA
// States A..E are 0..4. Transitions are indexed by state * 2 + symbol read.
export const STATE_NAMES = 'ABCDE'
export const STATES = ['A', 'B', 'C', 'D', 'E']
export const MACHINE = '1RB---_0LC1RE_0LD1LC_1RA1LB_0RB0RA'
export const B = 1
const HALT = -1

const WRITE = new Int8Array([1, 0, 0, 1, 0, 1, 1, 1, 0, 0])
const MOVE = new Int8Array([1, 0, -1, 1, -1, -1, 1, -1, 1, 1])
const NEXT = new Int8Array([1, HALT, 2, 4, 3, 2, 0, 1, 1, 0])

export const transitionText = (state: number, read: number): string => {
  const i = state * 2 + read
  if (NEXT[i] === HALT) return '---'
  return `${WRITE[i]}${MOVE[i]! > 0 ? 'R' : 'L'}${STATE_NAMES[NEXT[i]!]}`
}

export type StopReason = 'budget' | 'macro' | 'halt'

/**
 * A Turing machine on a growable tape. Positions are relative to the starting cell. `lo` and `hi`
 * are the exact leftmost and rightmost 1s (hi < lo when the tape is blank).
 */
export class Machine {
  tape = new Uint8Array(1 << 16)
  off = 1 << 15
  pos = 0
  state = 0
  steps = 0
  lo = 0
  hi = -1
  halted = false

  /** The blank tape, state A. */
  static blank(): Machine {
    return new Machine()
  }

  /** The tape 0^∞ (10)^a0 1 (10)^a1 1 … 1 (10)^ak B> 0^∞. */
  static fromList(list: number[]): Machine {
    const m = new Machine()
    const cells = encode(list)
    m.ensure(0, cells.length + 1)
    for (let i = 0; i < cells.length; i++) m.tape[m.off + i] = cells[i]!
    m.lo = cells.indexOf(1)
    m.hi = cells.lastIndexOf(1)
    if (m.lo < 0) m.lo = 0
    m.pos = cells.length
    m.state = B
    return m
  }

  read(p: number): number {
    const i = this.off + p
    return i >= 0 && i < this.tape.length ? this.tape[i]! : 0
  }

  /** Whether the machine is in B, past every 1 of the tape: the configurations the lists live in. */
  atMacro(): boolean {
    return this.state === B && this.pos > this.hi
  }

  private ensure(from: number, to: number) {
    if (this.off + from >= 0 && this.off + to < this.tape.length) return
    const used = to - from
    let size = this.tape.length
    while (size < used * 3) size *= 2
    const tape = new Uint8Array(size)
    const off = Math.floor(size / 2) - Math.floor((from + to) / 2)
    tape.set(this.tape, off - this.off)
    this.tape = tape
    this.off = off
  }

  /** Runs at most `budget` steps; stops early at a halt, or at a macro configuration if asked. */
  run(budget: number, stopAtMacro: boolean): StopReason {
    if (this.halted) return 'halt'
    // Keep some room on both sides so the inner loop never needs to grow the tape.
    const margin = 4096
    let { tape, off, pos, state, lo, hi } = this
    let done = 0
    let reason: StopReason = 'budget'
    while (done < budget) {
      if (off + pos < margin || off + pos >= tape.length - margin) {
        Object.assign(this, { pos, lo, hi })
        this.ensure(Math.min(lo, pos) - 2 * margin, Math.max(hi, pos) + 2 * margin)
        tape = this.tape
        off = this.off
      }
      const chunk = Math.min(budget - done, margin - 1)
      let k = 0
      for (; k < chunk; k++) {
        const r = tape[off + pos]!
        const t = state * 2 + r
        const next = NEXT[t]!
        if (next === HALT) {
          this.halted = true
          reason = 'halt'
          break
        }
        const w = WRITE[t]!
        if (w !== r) {
          tape[off + pos] = w
          if (w) {
            if (hi < lo) lo = hi = pos
            else if (pos > hi) hi = pos
            else if (pos < lo) lo = pos
          } else {
            if (pos === hi) while (hi >= lo && tape[off + hi] === 0) hi--
            if (pos === lo && hi >= lo) while (tape[off + lo] === 0) lo++
          }
        }
        pos += MOVE[t]!
        state = next
        if (stopAtMacro && state === B && pos > hi) {
          k++
          reason = 'macro'
          break
        }
      }
      done += k
      if (reason !== 'budget') break
    }
    Object.assign(this, { pos, state, lo, hi })
    this.steps += done
    return reason
  }

  /** The list encoded by the tape, if it has the form 0^∞ (10)^a0 1 … 1 (10)^ak B> 0^∞. */
  list(): number[] | null {
    if (!this.atMacro() || this.hi < this.lo) return null
    return decode(this.tape, this.off + this.lo, this.off + this.pos)
  }
}

export const encode = (list: number[]): number[] => {
  const cells: number[] = []
  list.forEach((n, i) => {
    if (i > 0) cells.push(1)
    for (let j = 0; j < n; j++) cells.push(1, 0)
  })
  return cells
}

const decode = (tape: Uint8Array, from: number, to: number): number[] | null => {
  const out: number[] = []
  let n = 0
  let i = from
  while (i < to) {
    if (tape[i] === 1 && i + 1 < to && tape[i + 1] === 0) {
      n++
      i += 2
    } else if (tape[i] === 1) {
      out.push(n)
      n = 0
      i++
    } else return null
  }
  out.push(n)
  return out
}

/** Where each list element and separator sits on the tape, relative to the tape's leftmost 1. */
export const segments = (list: number[]): { start: number; len: number; index: number }[] => {
  const out: { start: number; len: number; index: number }[] = []
  let p = 0
  list.forEach((n, i) => {
    if (i > 0) p++
    out.push({ start: p, len: 2 * n, index: i })
    p += 2 * n
  })
  return out
}

/** The Gray code value: the parities of every element but the last, read as a Gray code. */
export const grayValue = (list: number[]): bigint => {
  let v = 0n
  let bit = 0
  for (let i = 0; i < list.length - 1; i++) {
    bit ^= list[i]! & 1
    v = v * 2n + BigInt(bit)
  }
  return v
}

/** σ = +1 when the sum is odd (the Gray value counts up), −1 when it is even (it counts down). */
export const sigma = (list: number[]): 1 | -1 => (list.reduce((s, x) => s + x, 0) % 2 ? 1 : -1)

export type Rule = 'increment' | 'overflow'

export type Prediction = {
  rule: Rule
  next: number[]
  /** Index of the element that grows by 1 (increment only). */
  bumped: number
}

/**
 * The next list, by the rules observed on the machine:
 * - increment: if the rightmost odd element is at index i ≥ 1, element i−1 grows by 1 and the last
 *   element shrinks by 1 (a last element of −1 is dropped: a "virtual" step).
 * - overflow: otherwise, [a0, a1, …, z] becomes [0, 0, a0+1, a1, …, z−1] when a0 is even and
 *   [0, 0, 1, a0+1, a1, …, z−1] when a0 is odd.
 */
export const predict = (list: number[]): Prediction => {
  const k = list.length
  let i = k - 1
  while (i >= 0 && list[i]! % 2 === 0) i--
  let next: number[]
  let rule: Rule
  if (i >= 1) {
    rule = 'increment'
    next = list.slice()
    next[i - 1]!++
    next[k - 1]!--
  } else {
    rule = 'overflow'
    const head = list[0]! % 2 === 0 ? [0, 0, list[0]! + 1] : [0, 0, 1, list[0]! + 1]
    next = [...head, ...list.slice(1, k - 1), list[k - 1]! - 1]
  }
  if (next[next.length - 1]! < 0) next.pop()
  return { rule, next, bumped: rule === 'increment' ? i - 1 : -1 }
}

export const sameList = (a: number[] | null, b: number[] | null): boolean =>
  !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i])
