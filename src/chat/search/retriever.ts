import { createBm25Index, type SearchHit } from './bm25'
import type { SynonymGroups } from './synonyms'
import type { ChatLocale, Chunk } from '../knowledge/content'
import { fuseRankings, onePerPage } from './hybrid'
import {
  createMemoryVectorStore,
  type Embedder,
  type StoredVector,
  type VectorStore,
} from './vectors'

// The one search interface the chat uses. Two kinds, chosen per project in its config:
//
//   keyword  BM25 over the chunks; the model can rewrite the question into the site's words first
//            (writeQueries). No model on the server, near-zero RAM — fits shared hosting.
//            Measured: 96% of questions have the right page in the top 5 (with Claude's queries).
//   vector   meaning search: the question becomes a vector (Embedder: local transformers.js model
//            or a hosted API) and the closest chunk vectors win (VectorStore). Local model: ~750 MB
//            RAM per process — a VPS. Measured: 94% (MiniLM, local).
//
// Both return the best chunk of each page, top k: one long page cannot fill all the places.

export const DEFAULT_TOP_K = 5
const POOL = 20 // candidates taken from each list before one-per-page and the cut to k

export type RetrievalResult = {
  hits: SearchHit[]
  /** The queries actually searched (keyword retriever with writeQueries); for logs and evals */
  queries?: string[]
}

export type Retriever = {
  kind: 'keyword' | 'vector'
  locale: ChatLocale
  search(question: string, k?: number): Promise<RetrievalResult>
}

/** Rewrites a question into keyword queries (e.g. writeSearchQueries with the site's titles) */
export type WriteQueries = (question: string, locale: ChatLocale) => Promise<string[]>

export type KeywordRetrieverOptions = {
  chunks: Chunk[]
  locale: ChatLocale
  writeQueries?: WriteQueries
  /** Called when writeQueries fails; the search then uses the visitor's own words */
  onQueryError?: (error: unknown) => void
  /** The site's own synonym groups (its city, its products), added to the built-in ones */
  synonyms?: SynonymGroups
}

export function createKeywordRetriever({
  chunks,
  locale,
  writeQueries,
  onQueryError,
  synonyms,
}: KeywordRetrieverOptions): Retriever {
  const index = createBm25Index(chunks, locale, { synonyms: synonyms ?? true })

  return {
    kind: 'keyword',
    locale,
    async search(question, k = DEFAULT_TOP_K) {
      let queries = [question]
      if (writeQueries) {
        try {
          const written = await writeQueries(question, locale)
          if (written.length) queries = written
        } catch (error) {
          // A failed model call must not break the chat: plain BM25 still finds 86%
          onQueryError?.(error)
        }
      }
      const lists = queries.map((query) => index.search(query, POOL))
      const ranked = lists.length === 1 ? lists[0] : fuseRankings(lists, POOL)
      return { hits: onePerPage(ranked, k), queries }
    },
  }
}

export type VectorRetrieverOptions = {
  locale: ChatLocale
  embedder: Embedder
  /** Defaults to an in-memory store of `vectors` */
  store?: VectorStore
  /** Stored chunk vectors of this locale, made by the same embedder model */
  vectors?: StoredVector[]
}

export function createVectorRetriever({
  locale,
  embedder,
  store,
  vectors = [],
}: VectorRetrieverOptions): Retriever {
  const own = vectors.filter((item) => item.chunk.locale === locale)
  const vectorStore = store ?? createMemoryVectorStore(own)
  if (!store && own.some((item) => item.vector.length !== embedder.dimensions)) {
    throw new Error(
      `Stored vectors do not match ${embedder.model} (${embedder.dimensions} numbers): re-index`,
    )
  }

  return {
    kind: 'vector',
    locale,
    async search(question, k = DEFAULT_TOP_K) {
      const [queryVector] = await embedder.embed([question], 'query')
      return { hits: onePerPage(await vectorStore.search(queryVector, POOL), k) }
    },
  }
}
