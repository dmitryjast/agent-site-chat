import { timingSafeEqual } from 'node:crypto'
import config from '@payload-config'
import { after } from 'next/server'
import { getPayload } from 'payload'
import { deleteOldChats } from '@/ai/adapters/payload/chat/chatLog'
import { loadChatSettings } from '@/ai/adapters/payload/chat/settings'
import { syncSiteIndex } from '@/ai/adapters/payload/chat/syncSiteIndex'
import { updateGeoDb } from '@/lib/geoip'

// Cron trigger for the chat's knowledge: POST with "Authorization: Bearer <CRON_SECRET>".
//
// The save hooks keep knowledge-chunks up to date; this route is for the first fill in
// production (the server has only the standalone build, no scripts) and a nightly repair
// in case a save's sync was lost (e.g. the process restarted within the hook's delay).
// The same nightly run deletes chat questions older than AI → Chat settings →
// "Keep conversations (days)", and once a month it refreshes the IP → country database.
// Answers at once; the sync runs after the response (`after()`).

export const dynamic = 'force-dynamic'

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: 'Cron is not configured' }, { status: 503 })
  if (!isAuthorized(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const payload = await getPayload({ config })
  after(async () => {
    try {
      const result = await syncSiteIndex(payload)
      payload.logger.info({ result }, 'Chat index sync')
    } catch (error) {
      payload.logger.error({ err: error }, 'Chat index sync failed')
    }
    try {
      const { keepDays } = await loadChatSettings(payload)
      const deleted = await deleteOldChats(payload, keepDays)
      payload.logger.info({ deleted, keepDays }, 'Chat: old conversations deleted')
    } catch (error) {
      payload.logger.error({ err: error }, 'Chat: deleting old questions failed')
    }
    try {
      const geo = await updateGeoDb({ maxAgeDays: 30 })
      if (geo === 'updated') payload.logger.info('Chat: IP → country database updated')
    } catch (error) {
      payload.logger.error({ err: error }, 'Chat: IP → country database update failed')
    }
  })
  return Response.json({ started: true }, { status: 202 })
}

// Constant-time comparison, so the secret cannot be guessed from response timing
function isAuthorized(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
