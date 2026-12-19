import config from '@payload-config'
import { getPayload } from 'payload'
import { isChatAvailable } from '@/ai/adapters/payload/chat/siteChat'
import { clientIp, hashIp } from '@/lib/clientIp'
import { countryOf } from '@/lib/geoip'

// GET from the widget before it shows its button: pages are cached for everyone, so the
// per-visitor decision (blocked country, blocked by the owner) is made here, per request.
// Answers only yes or no: the visitor's country is not sent back.

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  const payload = await getPayload({ config })
  const ip = clientIp(request.headers)
  const available = await isChatAvailable(payload, {
    ipHash: hashIp(ip),
    country: await countryOf(ip),
  })
  return Response.json({ available }, { headers: { 'Cache-Control': 'no-store' } })
}
