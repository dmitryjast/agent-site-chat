import type { ChatLocale, Chunk } from './content'
import type { Embedder } from '../search/vectors'

// Keeps the stored chunks in step with the site's content. Idempotent: run it after every save,
// from a nightly cron or by hand — when nothing changed it writes nothing.
//
//   1. compare the fresh chunks with the stored ones by id and content hash
//   2. write only new and changed chunks (with an embedder: compute their vectors first)
//   3. delete chunks whose content is gone
//
// With an embedder, a chunk whose vector was made by another model (or has none) is re-embedded
// even if its text did not change: vectors of different models must never be mixed. Changing the
// embeddings model therefore re-embeds everything — a full re-index.

/** What the store keeps besides the chunk itself */
export type StoredChunkMeta = { id: string; hash: string; embeddingModel: string | null }

export type ChunkRecord = {
  chunk: Chunk
  embedding: number[] | null
  embeddingModel: string | null
}

/** Persistence of the chunks (and their vectors), implemented by the adapter (e.g. a Payload collection) */
export type ChunkStore = {
  list(): Promise<StoredChunkMeta[]>
  upsert(records: ChunkRecord[]): Promise<void>
  remove(ids: string[]): Promise<void>
  load(locale?: ChatLocale): Promise<ChunkRecord[]>
}

export type SyncPlan = { write: Chunk[]; remove: string[]; unchanged: number }

export function planSync(
  stored: StoredChunkMeta[],
  fresh: Chunk[],
  embeddingModel: string | null,
): SyncPlan {
  const storedById = new Map(stored.map((item) => [item.id, item]))
  const freshIds = new Set(fresh.map((chunk) => chunk.id))
  const write = fresh.filter((chunk) => {
    const existing = storedById.get(chunk.id)
    if (!existing || existing.hash !== chunk.hash) return true
    return embeddingModel !== null && existing.embeddingModel !== embeddingModel
  })
  return {
    write,
    remove: stored.filter((item) => !freshIds.has(item.id)).map((item) => item.id),
    unchanged: fresh.length - write.length,
  }
}

export type SyncResult = {
  written: number
  removed: number
  unchanged: number
  embedded: number
  ms: number
}

export type SyncOptions = {
  /** All current chunks of the site (every locale) */
  fresh: Chunk[]
  store: ChunkStore
  /** Only for the vector retriever; without it no vectors are made and old ones are dropped on change */
  embedder?: Embedder | null
  /** Chunks per embedder call */
  batchSize?: number
}

export async function syncIndex({
  fresh,
  store,
  embedder = null,
  batchSize = 32,
}: SyncOptions): Promise<SyncResult> {
  const started = Date.now()
  const duplicate = fresh.find(
    (chunk, index) => fresh.findIndex((other) => other.id === chunk.id) !== index,
  )
  if (duplicate) throw new Error(`Duplicate chunk id: ${duplicate.id}`)

  const plan = planSync(await store.list(), fresh, embedder?.model ?? null)

  for (let start = 0; start < plan.write.length; start += batchSize) {
    const batch = plan.write.slice(start, start + batchSize)
    const vectors = embedder
      ? await embedder.embed(
          batch.map((chunk) => chunk.text),
          'document',
        )
      : null
    await store.upsert(
      batch.map((chunk, index) => ({
        chunk,
        embedding: vectors ? vectors[index] : null,
        embeddingModel: vectors ? embedder!.model : null,
      })),
    )
  }
  if (plan.remove.length) await store.remove(plan.remove)

  return {
    written: plan.write.length,
    removed: plan.remove.length,
    unchanged: plan.unchanged,
    embedded: embedder ? plan.write.length : 0,
    ms: Date.now() - started,
  }
}
