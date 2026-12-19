import { MockEmbeddingModelV4 } from 'ai/test'
import { describe, expect, it, vi } from 'vitest'
import { createApiEmbedder, normalize } from '../embeddings/apiEmbedder'
import { chunkDocument, type Chunk } from '../knowledge/content'
import { createKeywordRetriever, createVectorRetriever } from '../search/retriever'
import { planSync, syncIndex, type ChunkRecord, type ChunkStore } from '../knowledge/syncIndex'
import type { Embedder } from '../search/vectors'

const doc = (id: string, url: string, text: string, locale: 'en' | 'es' = 'en') =>
  chunkDocument({ locale, url, title: id, source: { collection: 'test', id }, text }, 200)

const CHUNKS: Chunk[] = [
  ...doc(
    'pricing',
    '/capabilities#pricing',
    'Our prices start at 1,500 euros for a corporate website.',
  ),
  ...doc('shop', '/capabilities#ecommerce', 'We build online stores and ecommerce shops.'),
  ...doc('reviews', '/', 'Testimonials: clients say we deliver on time.'),
  ...doc('tienda', '/es/capabilities#ecommerce', 'Hacemos tiendas online.', 'es'),
]

// A fake model: one dimension per topic word, normalized
const TOPICS = ['price', 'store', 'testimonial']
const fakeEmbedder = (model = 'fake-v1', calls: string[][] = []): Embedder => ({
  model,
  dimensions: TOPICS.length,
  async embed(texts) {
    calls.push(texts)
    return texts.map((text) =>
      normalize(TOPICS.map((topic) => (text.toLowerCase().includes(topic) ? 1 : 0.01))),
    )
  },
})

function memoryStore(): ChunkStore & { records: Map<string, ChunkRecord> } {
  const records = new Map<string, ChunkRecord>()
  return {
    records,
    async list() {
      return [...records.values()].map(({ chunk, embeddingModel }) => ({
        id: chunk.id,
        hash: chunk.hash,
        embeddingModel,
      }))
    },
    async upsert(items) {
      for (const item of items) records.set(item.chunk.id, item)
    },
    async remove(ids) {
      for (const id of ids) records.delete(id)
    },
    async load(locale) {
      return [...records.values()].filter((record) => !locale || record.chunk.locale === locale)
    },
  }
}

describe('planSync', () => {
  const [a, b] = CHUNKS
  it('writes new and changed chunks, removes the gone ones', () => {
    const plan = planSync(
      [
        { id: a.id, hash: a.hash, embeddingModel: null },
        { id: b.id, hash: 'old', embeddingModel: null },
        { id: 'gone', hash: 'x', embeddingModel: null },
      ],
      [a, b, CHUNKS[2]],
      null,
    )
    expect(plan.write.map((chunk) => chunk.id)).toEqual([b.id, CHUNKS[2].id])
    expect(plan.remove).toEqual(['gone'])
    expect(plan.unchanged).toBe(1)
  })

  it('re-embeds unchanged text when the embeddings model is different', () => {
    const stored = [{ id: a.id, hash: a.hash, embeddingModel: 'old-model' }]
    expect(planSync(stored, [a], 'new-model').write).toEqual([a])
    expect(planSync(stored, [a], null).write).toEqual([]) // keyword mode ignores vectors
  })
})

describe('syncIndex', () => {
  it('fills an empty store, then writes nothing when nothing changed', async () => {
    const store = memoryStore()
    expect(await syncIndex({ fresh: CHUNKS, store })).toMatchObject({
      written: CHUNKS.length,
      removed: 0,
      embedded: 0,
    })
    expect(await syncIndex({ fresh: CHUNKS, store })).toMatchObject({
      written: 0,
      removed: 0,
      unchanged: CHUNKS.length,
    })
  })

  it('embeds only the changed chunks and removes deleted content', async () => {
    const store = memoryStore()
    const calls: string[][] = []
    await syncIndex({ fresh: CHUNKS, store, embedder: fakeEmbedder('fake-v1', calls) })
    const changed = { ...CHUNKS[0], text: CHUNKS[0].text + ' VAT included.', hash: 'changed' }
    const result = await syncIndex({
      fresh: [changed, CHUNKS[1]],
      store,
      embedder: fakeEmbedder('fake-v1', calls),
    })
    expect(result).toMatchObject({ written: 1, removed: 2, embedded: 1 })
    expect(calls.at(-1)).toEqual([changed.text])
    expect(store.records.get(changed.id)?.embeddingModel).toBe('fake-v1')
  })

  it('refuses duplicate chunk ids', async () => {
    await expect(
      syncIndex({ fresh: [CHUNKS[0], CHUNKS[0]], store: memoryStore() }),
    ).rejects.toThrow('Duplicate chunk id')
  })
})

describe('createKeywordRetriever', () => {
  it('searches the written queries, one result per page', async () => {
    const writeQueries = vi.fn(async () => ['testimonials clients'])
    const retriever = createKeywordRetriever({ chunks: CHUNKS, locale: 'en', writeQueries })
    const result = await retriever.search('What do people think of you?')
    expect(result.queries).toEqual(['testimonials clients'])
    expect(result.hits[0].chunk.url).toBe('/')
    expect(new Set(result.hits.map((hit) => hit.chunk.url)).size).toBe(result.hits.length)
  })

  it("falls back to the visitor's words when the query writer fails", async () => {
    const onQueryError = vi.fn()
    const retriever = createKeywordRetriever({
      chunks: CHUNKS,
      locale: 'en',
      writeQueries: async () => {
        throw new Error('API down')
      },
      onQueryError,
    })
    const result = await retriever.search('online stores')
    expect(onQueryError).toHaveBeenCalledOnce()
    expect(result.queries).toEqual(['online stores'])
    expect(result.hits[0].chunk.url).toBe('/capabilities#ecommerce')
  })
})

describe('createVectorRetriever', () => {
  it('finds the closest stored vectors of its locale', async () => {
    const embedder = fakeEmbedder()
    const store = memoryStore()
    await syncIndex({ fresh: CHUNKS, store, embedder })
    const vectors = (await store.load('en')).map((record) => ({
      chunk: record.chunk,
      vector: record.embedding!,
    }))
    const retriever = createVectorRetriever({ locale: 'en', embedder, vectors })
    const { hits } = await retriever.search('what does a store cost? price')
    expect(hits[0].chunk.url).toMatch(/^\/capabilities/)
    expect(hits.every((hit) => hit.chunk.locale === 'en')).toBe(true)
  })

  it('refuses vectors of another size (another model): re-index first', () => {
    expect(() =>
      createVectorRetriever({
        locale: 'en',
        embedder: fakeEmbedder(),
        vectors: [{ chunk: CHUNKS[0], vector: [1, 0] }],
      }),
    ).toThrow('re-index')
  })
})

describe('createApiEmbedder', () => {
  const mock = (vector: number[]) =>
    new MockEmbeddingModelV4({ doEmbed: { embeddings: [vector], warnings: [] } })

  it('returns normalized vectors and skips empty input', async () => {
    const model = mock([3, 4])
    const embedder = createApiEmbedder(
      { provider: 'openai', model: 'test', apiKey: 'none', dimensions: 2 },
      model,
    )
    expect(embedder.model).toBe('openai:test')
    expect(await embedder.embed(['hello'], 'query')).toEqual([[0.6, 0.8]])
    expect(model.doEmbedCalls[0].values).toEqual(['hello'])
    expect(await embedder.embed([], 'document')).toEqual([])
  })

  it('tells Cohere and Voyage whether the text is a question or a document', async () => {
    const cohere = mock([1, 0])
    const cohereEmbedder = createApiEmbedder(
      { provider: 'cohere', model: 'test', apiKey: 'none', dimensions: 2 },
      cohere,
    )
    await cohereEmbedder.embed(['q'], 'query')
    await cohereEmbedder.embed(['d'], 'document')
    expect(cohere.doEmbedCalls.map((call) => call.providerOptions)).toEqual([
      { cohere: { inputType: 'search_query' } },
      { cohere: { inputType: 'search_document' } },
    ])

    const voyage = mock([1, 0])
    await createApiEmbedder(
      { provider: 'voyage', model: 'test', apiKey: 'none', dimensions: 2 },
      voyage,
    ).embed(['q'], 'query')
    expect(voyage.doEmbedCalls[0].providerOptions).toEqual({ voyage: { inputType: 'query' } })
  })

  it('knows the sizes of common models and checks the answer against them', async () => {
    expect(
      createApiEmbedder({ provider: 'voyage', model: 'voyage-3.5', apiKey: 'none' }, mock([1]))
        .dimensions,
    ).toBe(1024)
    expect(() =>
      createApiEmbedder({ provider: 'cohere', model: 'unknown', apiKey: 'none' }, mock([1])),
    ).toThrow('CHAT_EMBEDDING_DIMENSIONS')
    const wrongSize = createApiEmbedder(
      { provider: 'openai', model: 'test', apiKey: 'none', dimensions: 3 },
      mock([1, 0]),
    )
    await expect(wrongSize.embed(['x'], 'query')).rejects.toThrow('returned 2 numbers, expected 3')
  })
})
