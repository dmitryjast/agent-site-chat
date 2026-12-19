import type { ChatLocale } from '../../src/index'
import { demoChat } from '../fixtures/democompany/site'
import type { AnswerCase } from './cases'
import type { CheckResult } from './graders'
import type { JudgeVerdict } from './judge'

// What a run saves per case, and the printed report: shared by run.ts and regrade.ts.

export type CaseResult = {
  id: string
  kind: AnswerCase['kind']
  question: string
  answer: string
  searches: string[]
  sources: string[]
  removedLinks: string[]
  checks: CheckResult[]
  judge?: Omit<JudgeVerdict, 'usage'>
  pass: boolean
  costUsd: number
  ms: number
  error?: string
}

/** Every chunk text of the demo site per locale: the price check looks for each amount in it */
export function knowledgeOf(locale: ChatLocale): string {
  return demoChat(locale)
    .chunks.map((chunk) => chunk.text)
    .join('\n')
}

export function report(results: CaseResult[], note = '') {
  for (const result of results) {
    console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.id}  (${(result.ms / 1000).toFixed(1)} s)`)
    if (result.pass) continue
    if (result.error) console.log(`      error: ${result.error}`)
    for (const check of result.checks.filter((item) => !item.pass)) {
      console.log(`      ✗ ${check.name}${check.detail ? ` — ${check.detail}` : ''}`)
    }
    for (const problem of result.judge?.problems ?? []) console.log(`      ✗ judge: ${problem}`)
    console.log(`      answer: ${result.answer.replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  console.log('')
  for (const kind of [...new Set(results.map((result) => result.kind))]) {
    const ofKind = results.filter((result) => result.kind === kind)
    console.log(`${kind.padEnd(13)} ${ofKind.filter((result) => result.pass).length}/${ofKind.length}`)
  }
  const passed = results.filter((result) => result.pass).length
  const cost = results.reduce((sum, result) => sum + result.costUsd, 0)
  console.log(
    `\nTotal ${passed}/${results.length} (${Math.round((passed / results.length) * 100)}%)${note} · ≈ $${cost.toFixed(3)}`,
  )
}
