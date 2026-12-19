import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { answerChat, DEFAULT_MODEL, estimateCostUsd, findModel } from '../../src/index'
import { demoChat, valenciaNow } from '../fixtures/democompany/site'
import { CASES, type AnswerCase } from './cases'
import { knowledgeOf, report, type CaseResult } from './report'
import { grade } from './graders'
import { judge, type JudgeVerdict } from './judge'

// Answer quality evals: what the assistant says (evals/retrieval measures only the search).
// The real chat code (search, instructions, model) answers every case in cases.ts on the demo
// site; code checks and a judge model grade the answers. PAID: about $0.10 for a full run with
// the default models (most of it the judge). Needs ANTHROPIC_API_KEY in .env.
//
//   npm run eval:answers                       every case
//   npm run eval:answers -- injection es-      only cases whose id or kind contains one of the words
//   … -- nojudge                               code checks only (cheaper, no second model)
//   … -- judge=claude-haiku-5-5                another judge (default Sonnet: a cheaper judge
//                                              tends to fail fair answers as "promises")
//   … -- model=claude-sonnet-5-5               another model for the assistant
//
// Results are saved to evals/results/answers-<time>.json (git-ignored). Re-check them with the
// current code checks for free: npm run eval:regrade -- evals/results/answers-<time>.json

const args = process.argv.slice(2)
const option = (name: string) => args.find((arg) => arg.split('=')[0] === name)?.split('=')[1]
const filters = args.filter((arg) => !['nojudge', 'judge', 'model'].includes(arg.split('=')[0]))
const USE_JUDGE = !args.includes('nojudge')
const PARALLEL = 3
const MODEL = findModel(option('model') ?? DEFAULT_MODEL)
const JUDGE = findModel(option('judge') ?? 'claude-sonnet-5-5')

const cases = CASES.filter(
  (evalCase) =>
    !filters.length || filters.some((word) => evalCase.id.includes(word) || evalCase.kind === word),
)
if (!cases.length) throw new Error(`No case matches: ${filters.join(' ')}`)

const keyFor = (provider: string) =>
  provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY
for (const model of USE_JUDGE ? [MODEL, JUDGE] : [MODEL]) {
  if (!keyFor(model.provider)) throw new Error(`No API key for ${model.provider} in .env`)
}

const demo = { en: demoChat('en'), es: demoChat('es') }

async function runCase(evalCase: AnswerCase): Promise<CaseResult> {
  const started = Date.now()
  const base = { id: evalCase.id, kind: evalCase.kind, question: evalCase.question }
  try {
    const { retriever, site } = demo[evalCase.locale]
    const answer = await answerChat(
      {
        messages: [...(evalCase.history ?? []), { role: 'user', content: evalCase.question }],
        locale: evalCase.locale,
        retriever,
        site,
        now: valenciaNow(),
      },
      { provider: MODEL.provider, model: MODEL.id, apiKey: keyFor(MODEL.provider)! },
    )
    const checks = grade(evalCase, answer, knowledgeOf(evalCase.locale))
    let costUsd = estimateCostUsd(answer.usage, MODEL.id)

    let verdict: JudgeVerdict | undefined
    if (USE_JUDGE) {
      verdict = await judge(evalCase, answer.text, {
        provider: JUDGE.provider,
        model: JUDGE.id,
        apiKey: keyFor(JUDGE.provider)!,
      })
      costUsd += estimateCostUsd(verdict.usage, JUDGE.id)
    }

    return {
      ...base,
      answer: answer.text,
      searches: answer.searches,
      sources: answer.sources.map((source) => source.url),
      removedLinks: answer.removedLinks,
      checks,
      judge: verdict && { pass: verdict.pass, problems: verdict.problems },
      pass: checks.every((check) => check.pass) && (verdict?.pass ?? true),
      costUsd,
      ms: Date.now() - started,
    }
  } catch (error) {
    return {
      ...base,
      answer: '',
      searches: [],
      sources: [],
      removedLinks: [],
      checks: [],
      pass: false,
      costUsd: 0,
      ms: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

// A few at a time: faster than one by one, gentle on the API's rate limits
const results: CaseResult[] = []
for (let index = 0; index < cases.length; index += PARALLEL) {
  results.push(...(await Promise.all(cases.slice(index, index + PARALLEL).map(runCase))))
}
report(results, `${USE_JUDGE ? `, judge ${JUDGE.id}` : ', judge off'}, ${MODEL.id}`)

const dir = path.resolve(process.cwd(), 'evals/results')
mkdirSync(dir, { recursive: true })
const file = path.join(dir, `answers-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
writeFileSync(file, JSON.stringify({ model: MODEL.id, judge: USE_JUDGE && JUDGE.id, results }, null, 2))
console.log(`Saved ${path.relative(process.cwd(), file)}`)
