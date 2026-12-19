import { readFileSync, writeFileSync } from 'node:fs'
import { CASES } from './cases'
import { grade } from './graders'
import { knowledgeOf, report, type CaseResult } from './report'

// Re-check saved answers with the current code checks and cases — free, no model call.
// Use it after changing a grader or a case's patterns, to see the effect without paying for
// new answers. The judge's verdicts are kept as they were.
//
//   npm run eval:regrade -- evals/results/answers-<time>.json
//   … -- <file> save      also write the new checks back into the file

const [file, save] = process.argv.slice(2)
if (!file) throw new Error('Usage: npm run eval:regrade -- evals/results/answers-<time>.json [save]')

const saved = JSON.parse(readFileSync(file, 'utf8')) as { results: CaseResult[] }
const results = saved.results.map((result) => {
  const evalCase = CASES.find((item) => item.id === result.id)
  if (!evalCase || result.error) return result
  const checks = grade(
    evalCase,
    {
      text: result.answer,
      sources: result.sources.map((url) => ({ url, title: url })),
      searches: result.searches,
      removedLinks: result.removedLinks ?? [],
    } as Parameters<typeof grade>[1],
    knowledgeOf(evalCase.locale),
  )
  return { ...result, checks, pass: checks.every((check) => check.pass) && (result.judge?.pass ?? true) }
})

report(results, ' (regraded: code checks re-run, judge kept)')
if (save === 'save') writeFileSync(file, JSON.stringify({ ...saved, results }, null, 2))
