import type { Payload, PayloadRequest } from 'payload'

// After content is saved or deleted, bring the chat's knowledge (knowledge-chunks) up to date.
//
// Not inside the save itself: the hook runs inside the save's database transaction, so a read
// from here would still see the old content, and the editor would wait for the sync. Instead the
// sync starts a few seconds later, and several saves in a row (publishing a post, then fixing a
// typo) become one run. If the process stops before that, the nightly cron catches up.

const DELAY_MS = 3000

let timer: ReturnType<typeof setTimeout> | null = null

export function syncChatIndex({ req }: { req: PayloadRequest }) {
  // Tests and one-off scripts: no background work left behind; the sync has its own script
  if (process.env.NODE_ENV === 'test' || process.env.CHAT_INDEX_ON_SAVE === 'off') return
  schedule(req.payload)
}

function schedule(payload: Payload) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(async () => {
    timer = null
    try {
      // Imported here: the content collections load this file, and the sync imports them back
      const { syncSiteIndex } = await import('@/ai/adapters/payload/chat/syncSiteIndex')
      const result = await syncSiteIndex(payload)
      if (result.written || result.removed) payload.logger.info({ result }, 'Chat index updated')
    } catch (error) {
      payload.logger.error({ err: error }, 'Chat index update failed (the nightly cron will retry)')
    }
  }, DELAY_MS)
  timer.unref?.() // never keeps a script's process alive
}
