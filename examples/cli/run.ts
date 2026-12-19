// Ask the demo site (DemoCompany) one question from the terminal — a PAID call to the model.
//
//   npm run try -- "How much does a bathroom renovation cost?"
//   npm run try -- "¿Trabajáis los sábados?" --es
//   npm run try -- "Do you install air conditioning?" --model claude-sonnet-5-5
//
// Needs ANTHROPIC_API_KEY in .env (or OPENAI_API_KEY with an OpenAI model id). Prints the
// answer, the pages it linked, what the model searched for, and the cost.

import { answerChat, DEFAULT_MODEL, estimateCostUsd, findModel, type ChatLocale } from '../../src/index'
import { demoChat, valenciaNow } from '../../evals/fixtures/democompany/site'

const args = process.argv.slice(2)
const flag = (name: string) => args.indexOf(name)
const locale: ChatLocale = flag('--es') >= 0 ? 'es' : 'en'
const modelId = flag('--model') >= 0 ? args[flag('--model') + 1] : DEFAULT_MODEL
const question = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--model').join(' ')

if (!question) {
  console.error('Usage: npm run try -- "your question" [--es] [--model <id>]')
  process.exit(1)
}

const model = findModel(modelId)
const apiKey =
  model.provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY
if (!apiKey) {
  console.error(`Set ${model.provider === 'anthropic' ? 'ANTHROPIC' : 'OPENAI'}_API_KEY in .env`)
  process.exit(1)
}

const { retriever, site } = demoChat(locale)

const started = Date.now()
const answer = await answerChat(
  {
    messages: [{ role: 'user', content: question }],
    locale,
    retriever,
    site,
    now: valenciaNow(),
  },
  { provider: model.provider, model: model.id, apiKey },
)

console.log(`\n${answer.text}\n`)
console.log('Linked pages:', answer.sources.map((source) => source.url).join(', ') || 'none')
console.log('Searched for:', answer.searches.map((query) => `"${query}"`).join(', ') || 'nothing')
if (answer.removedLinks.length) console.log('Invented links removed:', answer.removedLinks)
console.log(
  `${model.id} · ${((Date.now() - started) / 1000).toFixed(1)} s · $${estimateCostUsd(answer.usage, model.id).toFixed(4)}`,
)
