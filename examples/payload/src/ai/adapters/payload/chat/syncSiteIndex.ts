import type { Payload } from 'payload'
import { type ChatLocale, chunkDocument, syncIndex, type SyncResult } from 'agent-site-chat'
import { createPayloadChunkStore } from './chunkStore'
import { collectSiteContent } from './collectSiteContent'
import { getChatEmbedder } from './config'

// One entry point for the three triggers: the save hook, the cron route and the script.
// Reads the whole site (≈ 55 records per locale, a few hundred ms) and lets the core write
// only what changed: simpler and safer than working out which chunks one save touched.

const LOCALES: ChatLocale[] = ['en', 'es']

let running: Promise<SyncResult> | null = null
let again = false

/** Runs the sync; a call while one is running makes it run once more afterwards (never two at once) */
export function syncSiteIndex(payload: Payload): Promise<SyncResult> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      let result: SyncResult
      do {
        again = false
        result = await runOnce(payload)
      } while (again)
      return result
    } finally {
      running = null
    }
  })()
  return running
}

async function runOnce(payload: Payload): Promise<SyncResult> {
  const docs = (
    await Promise.all(LOCALES.map((locale) => collectSiteContent(payload, locale)))
  ).flat()
  const embedder = getChatEmbedder()
  return syncIndex({
    fresh: docs.flatMap((doc) => chunkDocument(doc)),
    store: createPayloadChunkStore(payload),
    embedder: embedder ? await embedder : null,
  })
}
