import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createBm25Index, type SearchHit } from '../../src/chat/search/bm25'
import {
  chunkDocument,
  DEFAULT_MAX_CHARS,
  type ChatLocale,
  type Chunk,
} from '../../src/chat/knowledge/content'
import { fuseRankings, onePerPage } from '../../src/chat/search/hybrid'
import {
  createLocalEmbedder,
  LOCAL_MODELS,
  type LocalModelName,
} from '../../src/chat/embeddings/localEmbedder'
import { createKeywordRetriever } from '../../src/chat/search/retriever'
import { writeSearchQueries } from '../../src/chat/search/searchQueries'
import { createVectorIndex, type Embedder } from '../../src/chat/search/vectors'
import { DEFAULT_MODEL, estimateCostUsd, findModel } from '../../src/providers/pricing'
import { DEMO_SYNONYMS, loadDemoSite } from '../fixtures/democompany/site'
import { CASES, type RetrievalCase } from './cases'

// Retrieval evals: does the search put the right page in front of the model?
// Runs on the demo site (evals/fixtures/democompany); embeddings run on this machine.
//
//   npm run eval:retrieval                        every variant
//   npm run eval:retrieval -- bm25                only variants whose name starts with one of the words
//   … -- all-chunks                               allow several chunks of one page in the top 5 (default: best chunk per page)
//   … -- chunk=800                                split the content into chunks of up to 800 characters (default DEFAULT_MAX_CHARS)
//
// Free: bm25 variants. The first vector run downloads the embeddings models (~120–280 MB each)
// into .models/. The "claude" and "keyword retriever" variants call the model
// (ANTHROPIC_API_KEY from .env, about $0.01 per full run); its queries are cached in
// evals/results/search-queries.json, so later runs are free and identical. Delete that file
// after changing the query instructions.
//
// For every case the search returns the top 5 chunks (what the model will be given).
//   recall@k  share of questions with an expected page among the first k chunks
//   MRR       mean of 1 / position of the first expected page (1 = always first, 0 = never found)
// Every search method is a "variant": add one here to compare it on the same questions.

const K = 5
const POOL = 20 // every variant returns its top 20; the run cuts to K (after one-per-page, if on)
const OPTIONS = ['all-chunks', 'chunk']
const isOption = (arg: string) => OPTIONS.includes(arg.split('=')[0])
const flag = (name: string) => process.argv.slice(2).find((arg) => arg.split('=')[0] === name)
const PER_PAGE = !flag('all-chunks')
const CHUNK_CHARS = Number(flag('chunk')?.split('=')[1] ?? DEFAULT_MAX_CHARS)
if (!Number.isFinite(CHUNK_CHARS) || CHUNK_CHARS < 100)
  throw new Error(`chunk=<characters> expected, got ${flag('chunk')}`)
const LOCALES: ChatLocale[] = ['en', 'es']
const CACHE_DIR = path.resolve(process.cwd(), '.models')

type Search = (question: string) => Promise<SearchHit[]>
type Variant = { name: string; build: (chunks: Chunk[], locale: ChatLocale) => Promise<Search> }

// ---- Embeddings models: loaded once, measured for the shared-hosting question --------------------

type ModelStats = {
  loadMs: number
  ramMb: number
  diskMb: number
  embedChunksMs: number
  chunks: number
  queryMs: number[]
}
const embedders = new Map<LocalModelName, Promise<Embedder>>()
const stats = new Map<LocalModelName, ModelStats>()

const mb = (bytes: number) => Math.round(bytes / 1024 / 1024)

function folderSize(dir: string): number {
  try {
    return readdirSync(dir).reduce((sum, name) => {
      const full = path.join(dir, name)
      const info = statSync(full)
      return sum + (info.isDirectory() ? folderSize(full) : info.size)
    }, 0)
  } catch {
    return 0
  }
}

function getEmbedder(name: LocalModelName): Promise<Embedder> {
  if (!embedders.has(name)) {
    embedders.set(
      name,
      (async () => {
        const rssBefore = process.memoryUsage().rss
        const started = performance.now()
        const embedder = await createLocalEmbedder(name, { cacheDir: CACHE_DIR })
        await embedder.embed(['warm-up'], 'query')
        stats.set(name, {
          loadMs: performance.now() - started,
          ramMb: mb(process.memoryUsage().rss - rssBefore),
          diskMb: mb(folderSize(path.join(CACHE_DIR, LOCAL_MODELS[name].id))),
          embedChunksMs: 0,
          chunks: 0,
          queryMs: [],
        })
        return embedder
      })(),
    )
  }
  return embedders.get(name)!
}

/** The chunk vectors of one model and locale are computed once and shared by all variants */
const vectorIndexes = new Map<string, ReturnType<typeof createVectorIndex>>()

async function getVectorIndex(name: LocalModelName, chunks: Chunk[], locale: ChatLocale) {
  const embedder = await getEmbedder(name)
  const key = `${name}:${locale}`
  if (!vectorIndexes.has(key)) {
    vectorIndexes.set(
      key,
      (async () => {
        const started = performance.now()
        const index = await createVectorIndex(chunks, locale, embedder)
        const modelStats = stats.get(name)!
        modelStats.embedChunksMs += performance.now() - started
        modelStats.chunks += chunks.filter((chunk) => chunk.locale === locale).length
        return index
      })(),
    )
  }
  return vectorIndexes.get(key)!
}

/** Vector search with the query time recorded */
async function vectorSearch(
  name: LocalModelName,
  chunks: Chunk[],
  locale: ChatLocale,
): Promise<Search> {
  const index = await getVectorIndex(name, chunks, locale)
  return async (question) => {
    const started = performance.now()
    const hits = await index.search(question, POOL)
    stats.get(name)!.queryMs.push(performance.now() - started)
    return hits
  }
}

// ---- Variants --------------------------------------------------------------------------------------

const bm25 =
  (synonyms: boolean): Variant['build'] =>
  async (chunks, locale) => {
    const index = createBm25Index(chunks, locale, { synonyms: synonyms && DEMO_SYNONYMS })
    return async (question) => index.search(question, POOL)
  }

const vectors =
  (name: LocalModelName): Variant['build'] =>
  (chunks, locale) =>
    vectorSearch(name, chunks, locale)

/** BM25 (with synonyms) and the vectors merged by rank: each list contributes its top 20 */
const hybrid =
  (name: LocalModelName): Variant['build'] =>
  async (chunks, locale) => {
    const keyword = createBm25Index(chunks, locale, { synonyms: DEMO_SYNONYMS })
    const meaning = await getVectorIndex(name, chunks, locale)
    return async (question) =>
      fuseRankings([keyword.search(question, POOL), await meaning.search(question, POOL)], POOL)
  }

// ---- Claude writes the queries, BM25 searches ----------------------------------------------------

const QUERY_MODEL = findModel(DEFAULT_MODEL)
const QUERY_CACHE = path.resolve(process.cwd(), 'evals/results/search-queries.json')
const queryCache: Record<string, string[]> = existsSync(QUERY_CACHE)
  ? JSON.parse(readFileSync(QUERY_CACHE, 'utf8'))
  : {}
let querySpendUsd = 0
let queryCalls = 0

async function claudeQueries(
  question: string,
  locale: ChatLocale,
  chunks: Chunk[],
): Promise<string[]> {
  const key = `${QUERY_MODEL.id}|${locale}|${question}`
  if (!queryCache[key]) {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in .env')
    const pageTitles = [
      ...new Set(chunks.filter((chunk) => chunk.locale === locale).map((chunk) => chunk.title)),
    ]
    const { queries, usage } = await writeSearchQueries(
      { question, locale, pageTitles },
      { provider: QUERY_MODEL.provider, model: QUERY_MODEL.id, apiKey },
    )
    querySpendUsd += estimateCostUsd(usage, QUERY_MODEL.id)
    queryCalls++
    queryCache[key] = queries
    mkdirSync(path.dirname(QUERY_CACHE), { recursive: true })
    writeFileSync(QUERY_CACHE, JSON.stringify(queryCache, null, 2))
  }
  return queryCache[key]
}

/** BM25 for each of Claude's queries (and the visitor's own words, if asked), merged by rank */
const claude =
  (withQuestion: boolean): Variant['build'] =>
  async (chunks, locale) => {
    const index = createBm25Index(chunks, locale, { synonyms: DEMO_SYNONYMS })
    return async (question) => {
      const queries = await claudeQueries(question, locale, chunks)
      const lists = [...(withQuestion ? [question] : []), ...queries].map((query) =>
        index.search(query, POOL),
      )
      return fuseRankings(lists, POOL)
    }
  }

/** The keyword retriever a host runs (src/chat/search/retriever.ts), with the same cached queries */
const production: Variant['build'] = async (chunks, locale) => {
  const retriever = createKeywordRetriever({
    chunks,
    locale,
    synonyms: DEMO_SYNONYMS,
    writeQueries: (question) => claudeQueries(question, locale, chunks),
  })
  return async (question) => (await retriever.search(question, POOL)).hits
}

const ALL_VARIANTS: Variant[] = [
  { name: 'keyword retriever (claude queries)', build: production },
  { name: 'bm25 + synonyms', build: bm25(true) },
  { name: 'bm25', build: bm25(false) },
  { name: 'e5-small', build: vectors('multilingual-e5-small') },
  { name: 'e5-base', build: vectors('multilingual-e5-base') },
  { name: 'minilm', build: vectors('multilingual-minilm') },
  { name: 'hybrid bm25 + e5-small', build: hybrid('multilingual-e5-small') },
  { name: 'hybrid bm25 + e5-base', build: hybrid('multilingual-e5-base') },
  { name: 'claude queries → bm25', build: claude(false) },
  { name: 'claude queries + question → bm25', build: claude(true) },
]

const filters = process.argv.slice(2).filter((arg) => !arg.startsWith('-') && !isOption(arg))
// A word picks the variants whose name is it or starts with it: "bm25" → the two bm25 variants
// (free), "hybrid", "claude", "keyword", "e5-small"…
const VARIANTS = filters.length
  ? ALL_VARIANTS.filter((variant) =>
      filters.some((word) => variant.name === word || variant.name.startsWith(`${word} `)),
    )
  : ALL_VARIANTS

// ---- Run -------------------------------------------------------------------------------------------

type Result = { testCase: RetrievalCase; rank: number | null; top: string[] }

const chunksByLocale = new Map<ChatLocale, Chunk[]>()
for (const locale of LOCALES) {
  chunksByLocale.set(
    locale,
    loadDemoSite(locale).flatMap((doc) => chunkDocument(doc, CHUNK_CHARS)),
  )
}

const percent = (part: number, total: number) =>
  total ? `${Math.round((part / total) * 100)}%` : '—'

function summarize(results: Result[]) {
  const found = (k: number) =>
    results.filter((result) => result.rank !== null && result.rank <= k).length
  const mrr =
    results.reduce((sum, result) => sum + (result.rank ? 1 / result.rank : 0), 0) /
    (results.length || 1)
  return {
    questions: results.length,
    'recall@1': percent(found(1), results.length),
    'recall@3': percent(found(3), results.length),
    'recall@5': percent(found(5), results.length),
    MRR: mrr.toFixed(2),
  }
}

const allResults = new Map<string, Result[]>()

for (const variant of VARIANTS) {
  process.stdout.write(`  ${variant.name}…\n`)
  const results: Result[] = []
  for (const locale of LOCALES) {
    const search = await variant.build(chunksByLocale.get(locale) ?? [], locale)
    for (const testCase of CASES.filter((item) => item.locale === locale)) {
      const hits = await search(testCase.question)
      const urls = (PER_PAGE ? onePerPage(hits, K) : hits.slice(0, K)).map((hit) => hit.chunk.url)
      const index = urls.findIndex((url) => testCase.expect.includes(url))
      results.push({ testCase, rank: index === -1 ? null : index + 1, top: urls })
    }
  }
  allResults.set(variant.name, results)
}

const chunkCount = [...chunksByLocale.values()].map((chunks) => chunks.length).join(' / ')
console.log(
  `\nRetrieval evals: ${CASES.length} questions, top ${K}${PER_PAGE ? ', one chunk per page' : ' chunks'}, chunks up to ${CHUNK_CHARS} chars (en / es: ${chunkCount})\n`,
)
console.table(
  Object.fromEntries([...allResults].map(([name, results]) => [name, summarize(results)])),
)

if (stats.size) {
  console.log(
    '\nEmbeddings models on this machine (RAM = growth of the process when the model loaded):',
  )
  console.table(
    Object.fromEntries(
      [...stats].map(([name, s]) => {
        const sorted = [...s.queryMs].sort((a, b) => a - b)
        return [
          name,
          {
            'disk MB': s.diskMb,
            'RAM MB': s.ramMb,
            'load s': (s.loadMs / 1000).toFixed(1),
            'all chunks s': (s.embedChunksMs / 1000).toFixed(1),
            'ms/chunk': s.chunks ? Math.round(s.embedChunksMs / s.chunks) : '—',
            'query ms (median)': sorted.length
              ? Math.round(sorted[Math.floor(sorted.length / 2)])
              : '—',
          },
        ]
      }),
    ),
  )
}

if (queryCalls)
  console.log(
    `\nClaude query calls: ${queryCalls} (${QUERY_MODEL.id}), about $${querySpendUsd.toFixed(4)}; cached for the next runs`,
  )

// Breakdown and misses for every variant except the first one, or for the only one run
for (const [name, results] of VARIANTS.length === 1 ? [...allResults] : [...allResults].slice(1)) {
  const groups = new Map<string, Result[]>(
    ['en', 'es', 'direct', 'paraphrase', 'sloppy'].map((key) => [key, []]),
  )
  for (const result of results) {
    for (const key of [result.testCase.locale, result.testCase.kind]) groups.get(key)?.push(result)
  }
  const missed = results.filter((result) => result.rank === null)
  console.log(
    `\n${name}: recall@5 by language / kind — ${[...groups].map(([key, items]) => `${key} ${summarize(items)['recall@5']}`).join(', ')}`,
  )
  console.log(`  not found in the top ${K} (${missed.length}):`)
  for (const { testCase, top } of missed) {
    console.log(
      `    [${testCase.locale}, ${testCase.kind}] ${testCase.question}  →  ${top.slice(0, 3).join(' | ') || '—'}  (expected ${testCase.expect.join(' | ')})`,
    )
  }
}

