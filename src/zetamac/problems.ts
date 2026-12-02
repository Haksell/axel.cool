import type { Range, Settings } from './settings.ts'

export type Problem = { text: string; answer: number }

const rand = ({ min, max }: Range) => min + Math.floor(Math.random() * (max - min + 1))

export const generateProblem = (s: Settings): Problem => {
  const ops = (['add', 'sub', 'mul', 'div'] as const).filter((op) => s[op])
  const op = ops[Math.floor(Math.random() * ops.length)]
  if (op === 'add' || op === 'sub') {
    const a = rand(s.addLeft)
    const b = rand(s.addRight)
    return op === 'add'
      ? { text: `${a} + ${b}`, answer: a + b }
      : { text: `${a + b} – ${a}`, answer: b }
  }
  const a = rand(s.mulLeft)
  const b = rand(s.mulRight)
  if (op === 'mul') return { text: `${a} × ${b}`, answer: a * b }
  // Avoid division by zero if the user configured a range containing 0.
  if (a === 0) return { text: `${a} × ${b}`, answer: 0 }
  return { text: `${a * b} ÷ ${a}`, answer: b }
}
