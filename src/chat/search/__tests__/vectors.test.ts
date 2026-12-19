import { describe, expect, it } from 'vitest'
import type { Chunk } from '../../knowledge/content'
import { fuseRankings, onePerPage } from '../hybrid'
import { createVectorIndex, dot, type Embedder } from '../vectors'

const chunk = (id: string, text: string, locale: 'en' | 'es' = 'en'): Chunk => ({
  id,
  locale,
  url: `/${id}`,
  title: id,
  source: { collection: 'test', id },
  text,
  hash: id,
})

// A fake model: a 3-number vector from three topics, normalized. Enough to test the search
// logic without loading a real model.
const TOPICS = [/price|cost|precio/, /shop|store|tienda/, /contact|email|correo/]
const fakeEmbedder = (calls: { kind: string; count: number }[] = []): Embedder => ({
  model: 'fake',
  dimensions: 3,
  async embed(texts, kind) {
    calls.push({ kind, count: texts.length })
    return texts.map((text) => {
      const raw = TOPICS.map((topic) => (topic.test(text.toLowerCase()) ? 1 : 0.01))
      const length = Math.hypot(...raw)
      return raw.map((value) => value / length)
    })
  },
})

describe('dot', () => {
  it('is the cosine for normalized vectors', () => {
    expect(dot([1, 0], [1, 0])).toBe(1)
    expect(dot([1, 0], [0, 1])).toBe(0)
  })
})

describe('createVectorIndex', () => {
  const chunks = [
    chunk('pricing', 'What a website costs'),
    chunk('shop', 'Online store builds'),
    chunk('contact', 'Email us'),
    chunk('tienda', 'Tiendas online', 'es'),
  ]

  it('ranks the chunk closest in meaning first', async () => {
    const index = await createVectorIndex(chunks, 'en', fakeEmbedder())
    const hits = await index.search('how much does a store cost to build? price please', 2)
    expect(hits.map((hit) => hit.chunk.id)).toEqual(['pricing', 'shop'])
  })

  it('searches one locale only and embeds chunks as documents once', async () => {
    const calls: { kind: string; count: number }[] = []
    const index = await createVectorIndex(chunks, 'es', fakeEmbedder(calls))
    const hits = await index.search('tienda')
    expect(hits.map((hit) => hit.chunk.id)).toEqual(['tienda'])
    expect(calls).toEqual([
      { kind: 'document', count: 1 },
      { kind: 'query', count: 1 },
    ])
  })

  it('uses stored vectors instead of embedding the chunks again', async () => {
    const calls: { kind: string; count: number }[] = []
    const own = chunks.filter((item) => item.locale === 'en')
    await createVectorIndex(
      chunks,
      'en',
      fakeEmbedder(calls),
      own.map(() => [1, 0, 0]),
    )
    expect(calls).toEqual([])
  })

  it('refuses vectors that do not match the chunks', async () => {
    await expect(createVectorIndex(chunks, 'en', fakeEmbedder(), [[1, 0, 0]])).rejects.toThrow(
      'One vector per chunk',
    )
  })
})

describe('onePerPage', () => {
  const part = (id: string, doc: string, url = `/${doc}`) => ({
    chunk: { ...chunk(id, id), url, source: { collection: 'test', id: doc } },
    score: 0,
  })

  it('keeps the best chunk of each document in order and cuts to k', () => {
    const hits = [
      part('a1', 'a'),
      part('a2', 'a'),
      part('b1', 'b'),
      part('a3', 'a'),
      part('c1', 'c'),
    ]
    expect(onePerPage(hits).map((hit) => hit.chunk.id)).toEqual(['a1', 'b1', 'c1'])
    expect(onePerPage(hits, 2).map((hit) => hit.chunk.id)).toEqual(['a1', 'b1'])
  })

  it('keeps separate documents that share a page (testimonials on the home page)', () => {
    const hits = [
      part('t1', 'testimonial-1', '/'),
      part('t2', 'testimonial-2', '/'),
      part('t3', 'testimonial-3', '/'),
    ]
    expect(onePerPage(hits)).toHaveLength(3)
  })
})

describe('fuseRankings', () => {
  const hit = (id: string) => ({ chunk: chunk(id, id), score: 0 })

  it('puts a chunk that is high in both lists first', () => {
    const fused = fuseRankings([
      [hit('a'), hit('b'), hit('c')],
      [hit('b'), hit('d'), hit('a')],
    ])
    expect(fused[0].chunk.id).toBe('b')
    expect(fused.map((item) => item.chunk.id)).toEqual(['b', 'a', 'd', 'c'])
  })

  it('keeps chunks found by only one list and cuts to k', () => {
    const fused = fuseRankings([[hit('a'), hit('b')], [hit('c')]], 2)
    expect(fused.map((item) => item.chunk.id)).toEqual(['a', 'c'])
  })
})
