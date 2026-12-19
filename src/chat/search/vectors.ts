import type { SearchHit } from './bm25'
import type { ChatLocale, Chunk } from '../knowledge/content'

// Meaning search: every chunk and every question becomes a vector (a list of numbers) made by
// an embeddings model; texts with a similar meaning get vectors that point the same way.
// "What do customers say?" and a chunk of testimonials share no words, but their vectors are close.
//
// Closeness is cosine similarity: 1 = same direction, 0 = unrelated. The vectors are normalized
// (length 1), so the cosine is just the dot product. For a few hundred chunks a plain loop over
// all of them takes well under a millisecond; a vector database only pays off at tens of thousands.

/** What a chunk is embedded as: some models expect a different prefix for questions and for documents */
export type EmbedKind = 'query' | 'document'

/** Any embeddings model: local (transformers.js) or a hosted API, behind the same shape */
export type Embedder = {
  /** Model id; stored with the vectors: vectors of different models must never be mixed */
  model: string
  /** Length of every vector this model returns */
  dimensions: number
  /** Normalized vectors (length 1), one per text, in the same order */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>
}

export function dot(a: number[], b: number[]): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}

/**
 * Where the chunk vectors live and how the closest ones are found. The default keeps them in
 * memory and compares with a loop (fine for a few thousand chunks); a pgvector or hosted
 * vector-database implementation can replace it without touching the retriever.
 */
export type VectorStore = {
  search(queryVector: number[], k: number): Promise<SearchHit[]>
}

export type StoredVector = { chunk: Chunk; vector: number[] }

export function createMemoryVectorStore(items: StoredVector[]): VectorStore {
  return {
    async search(queryVector, k) {
      return items
        .map(({ chunk, vector }) => ({ chunk, score: dot(queryVector, vector) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, k)
    },
  }
}

export type VectorIndex = {
  locale: ChatLocale
  search(question: string, k?: number): Promise<SearchHit[]>
}

/**
 * Embeds the chunks of one locale once and searches them by cosine similarity (used by the evals).
 * `vectors`, when given, are the chunks' stored vectors (same order); otherwise they are computed here.
 */
export async function createVectorIndex(
  chunks: Chunk[],
  locale: ChatLocale,
  embedder: Embedder,
  vectors?: number[][],
): Promise<VectorIndex> {
  const own = chunks.filter((chunk) => chunk.locale === locale)
  const chunkVectors =
    vectors ??
    (await embedder.embed(
      own.map((chunk) => chunk.text),
      'document',
    ))
  if (chunkVectors.length !== own.length) throw new Error('One vector per chunk expected')
  const store = createMemoryVectorStore(
    own.map((chunk, index) => ({ chunk, vector: chunkVectors[index] })),
  )

  return {
    locale,
    async search(question, k = 5) {
      const [queryVector] = await embedder.embed([question], 'query')
      return store.search(queryVector, k)
    },
  }
}
