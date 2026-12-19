import { createHmac } from 'node:crypto'

// The visitor's address, for abuse limits only (chat questions per visitor per day).
// Never stored as is: only an HMAC with PAYLOAD_SECRET. Equal hashes = the same IP;
// the address itself cannot be read back from the hash.

/** Behind the hosting proxy the visitor's address comes in X-Forwarded-For (first entry) */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || headers.get('x-real-ip') || null
}

export function hashIp(ip: string | null): string | null {
  const secret = process.env.PAYLOAD_SECRET
  if (!ip || !secret) return null
  return createHmac('sha256', secret).update(ip).digest('hex')
}
