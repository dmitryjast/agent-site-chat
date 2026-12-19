import type { ChatLocale, Chunk } from '../knowledge/content'
import { expandQuery, synonymGroups, type SynonymGroups } from './synonyms'
import { tokenize } from './tokenize'

// Keyword search over the chunks of one locale: Okapi BM25, the formula classic search
// engines use. For every word of the question:
//
//   idf    how rare the word is across all chunks: "ecommerce" in 3 of 88 chunks is a strong
//          signal, "website" in 80 of 88 is almost none
//   tf     how often it appears in this chunk, with saturation (k1): five mentions beat one,
//          but not five times
//   length a long chunk does not win just by being long (b)
//
// A chunk's score is the sum over the question's words; the top k chunks are the result.
// Everything is in memory and built once: for a few hundred chunks it takes milliseconds.

const K1 = 1.2
const B = 0.75

export type SearchHit = { chunk: Chunk; score: number }

type IndexedChunk = { chunk: Chunk; termCounts: Map<string, number>; length: number }

export type Bm25Index = {
  locale: ChatLocale
  search(question: string, k?: number): SearchHit[]
}

export type Bm25Options = {
  /**
   * Add synonym groups to the question (default true): the built-in ones, plus a site's own
   * when given as groups per locale. false to measure what they bring.
   */
  synonyms?: boolean | SynonymGroups
}

export function createBm25Index(
  chunks: Chunk[],
  locale: ChatLocale,
  { synonyms = true }: Bm25Options = {},
): Bm25Index {
  const indexed: IndexedChunk[] = chunks
    .filter((chunk) => chunk.locale === locale)
    .map((chunk) => {
      const terms = tokenize(chunk.text, locale)
      const termCounts = new Map<string, number>()
      for (const term of terms) termCounts.set(term, (termCounts.get(term) ?? 0) + 1)
      return { chunk, termCounts, length: terms.length }
    })

  // In how many chunks each term appears
  const chunksWithTerm = new Map<string, number>()
  for (const { termCounts } of indexed) {
    for (const term of termCounts.keys())
      chunksWithTerm.set(term, (chunksWithTerm.get(term) ?? 0) + 1)
  }

  const groups = synonyms ? synonymGroups(locale, synonyms === true ? {} : synonyms) : []
  const total = indexed.length
  const averageLength = indexed.reduce((sum, item) => sum + item.length, 0) / (total || 1)

  // The "+1" inside the log keeps idf positive even for a word that is in most chunks
  const idf = (term: string) => {
    const count = chunksWithTerm.get(term) ?? 0
    return Math.log(1 + (total - count + 0.5) / (count + 0.5))
  }

  return {
    locale,
    search(question, k = 5) {
      const terms = [...new Set(tokenize(question, locale))]
      const queryTerms = synonyms
        ? expandQuery(terms, locale, groups)
        : new Map(terms.map((term) => [term, 1]))
      const hits: SearchHit[] = []

      for (const item of indexed) {
        let score = 0
        for (const [term, weight] of queryTerms) {
          const tf = item.termCounts.get(term)
          if (!tf) continue
          const lengthNorm = 1 - B + B * (item.length / averageLength)
          score += weight * idf(term) * ((tf * (K1 + 1)) / (tf + K1 * lengthNorm))
        }
        if (score > 0) hits.push({ chunk: item.chunk, score })
      }

      return hits.sort((a, b) => b.score - a.score).slice(0, k)
    },
  }
}
