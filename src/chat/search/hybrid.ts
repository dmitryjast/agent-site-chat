import type { SearchHit } from './bm25'

// Hybrid search: keyword search (BM25) is precise on exact words — names, "WordPress", a city name —
// and meaning search finds paraphrases. Their scores are on different scales (BM25 7.3 vs cosine 0.82),
// so they are merged by position, not by score: Reciprocal Rank Fusion.
//
//   score(chunk) = Σ over the lists  1 / (RRF_K + position in that list)
//
// A chunk near the top of both lists wins; a chunk first in one list and missing from the other
// still ranks well. RRF_K = 60 is the value from the original paper and the common default:
// it keeps the first few positions from dominating.

const RRF_K = 60

/**
 * Keeps only the best chunk of each source document (hits must be sorted best first). A long post
 * split into several chunks would otherwise fill 2–3 of the 5 places and push other pages out.
 * Separate documents that share a URL (three testimonials on the home page, the FAQ items of one
 * page) stay separate: each holds its own answer.
 * Pass more hits than you need (e.g. the top 20), then cut to k.
 */
export function onePerPage(hits: SearchHit[], k = 5): SearchHit[] {
  const seen = new Set<string>()
  const result: SearchHit[] = []
  for (const hit of hits) {
    const key = `${hit.chunk.source.collection}:${hit.chunk.source.id}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(hit)
    if (result.length === k) break
  }
  return result
}

export function fuseRankings(lists: SearchHit[][], k = 5): SearchHit[] {
  const fused = new Map<string, SearchHit>()
  for (const list of lists) {
    list.forEach((hit, index) => {
      const score = 1 / (RRF_K + index + 1)
      const existing = fused.get(hit.chunk.id)
      fused.set(hit.chunk.id, { chunk: hit.chunk, score: (existing?.score ?? 0) + score })
    })
  }
  return [...fused.values()].sort((a, b) => b.score - a.score).slice(0, k)
}
