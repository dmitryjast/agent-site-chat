import type { Payload } from 'payload'
import type { ChatLocale, Chunk, ChunkRecord, ChunkStore } from 'agent-site-chat'
import type { KnowledgeChunk } from '@/payload-types'

// The core's ChunkStore on the "knowledge-chunks" collection (Local API, no access checks).

const collection = 'knowledge-chunks' as const

function toRecord(row: KnowledgeChunk): ChunkRecord {
  const chunk: Chunk = {
    id: row.chunkId,
    locale: row.locale as ChatLocale,
    url: row.url,
    title: row.title,
    source: { collection: row.sourceCollection, id: row.sourceId },
    text: row.text,
    hash: row.hash,
  }
  const embedding = Array.isArray(row.embedding) ? (row.embedding as number[]) : null
  return { chunk, embedding, embeddingModel: row.embeddingModel ?? null }
}

export function createPayloadChunkStore(payload: Payload): ChunkStore {
  const all = async (where?: Parameters<Payload['find']>[0]['where']) =>
    (await payload.find({ collection, where, pagination: false, depth: 0 }))
      .docs as KnowledgeChunk[]

  return {
    async list() {
      return (await all()).map((row) => ({
        id: row.chunkId,
        hash: row.hash,
        embeddingModel: row.embeddingModel ?? null,
      }))
    },

    async upsert(records) {
      const existing = await all({ chunkId: { in: records.map((record) => record.chunk.id) } })
      const rowIdByChunkId = new Map(existing.map((row) => [row.chunkId, row.id]))
      for (const { chunk, embedding, embeddingModel } of records) {
        const data = {
          chunkId: chunk.id,
          locale: chunk.locale,
          title: chunk.title,
          url: chunk.url,
          sourceCollection: chunk.source.collection,
          sourceId: chunk.source.id,
          text: chunk.text,
          hash: chunk.hash,
          embedding,
          embeddingModel,
        }
        const rowId = rowIdByChunkId.get(chunk.id)
        if (rowId) await payload.update({ collection, id: rowId, data, depth: 0 })
        else await payload.create({ collection, data, depth: 0 })
      }
    },

    async remove(ids) {
      if (ids.length) await payload.delete({ collection, where: { chunkId: { in: ids } } })
    },

    async load(locale) {
      return (await all(locale ? { locale: { equals: locale } } : undefined)).map(toRecord)
    },
  }
}
