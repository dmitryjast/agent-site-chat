import { mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import maxmind, { Reader, type CountryResponse } from 'maxmind'

// The visitor's country from the IP address, looked up in a local copy of DB-IP's free
// "IP to Country Lite" database (db-ip.com, CC BY 4.0: attributed in the Privacy policy).
// The address never leaves the server. The file (~8 MB) is not in git: it is downloaded on
// first use and refreshed monthly by the nightly cron. The deploy keeps data/ (rsync exclude).
// Unknown country (no file yet, private or new address) = null: callers let the visitor in.

// turbopackIgnore: a runtime data file, not a build input (otherwise the build traces the
// whole project into the standalone output)
const FILE =
  process.env.GEOIP_FILE ??
  path.join(/* turbopackIgnore: true */ process.cwd(), 'data', 'geoip', 'country.mmdb')
const SOURCE = 'https://download.db-ip.com/free/dbip-country-lite-'
const RECHECK_MS = 60 * 60 * 1000 // another process may have replaced the file
const RETRY_MS = 60 * 60 * 1000 // after a failed download

let reader: Reader<CountryResponse> | null = null
let readerMtime = 0
let checkedAt = 0
let downloading: Promise<unknown> | null = null
let failedAt = 0

/** Two-letter country code (e.g. "ES"), or null when unknown */
export async function countryOf(ip: string | null): Promise<string | null> {
  if (!ip || !maxmind.validate(ip)) return null
  const db = await openReader()
  return db?.get(ip)?.country?.iso_code ?? null
}

async function openReader(): Promise<Reader<CountryResponse> | null> {
  if (reader && Date.now() - checkedAt < RECHECK_MS) return reader
  checkedAt = Date.now()
  const mtime = await stat(FILE).then(
    (info) => info.mtimeMs,
    () => 0,
  )
  if (!mtime) {
    // First use on this server: fetch in the background, this request goes on without it
    if (!downloading && Date.now() - failedAt > RETRY_MS) {
      downloading = updateGeoDb()
        .catch((error) => {
          failedAt = Date.now()
          console.error('GeoIP download failed:', error instanceof Error ? error.message : error)
        })
        .finally(() => (downloading = null))
    }
    return null
  }
  if (!reader || mtime !== readerMtime) {
    reader = await maxmind.open<CountryResponse>(FILE)
    readerMtime = mtime
  }
  return reader
}

/**
 * Download this month's database (or last month's, early in the month) unless the copy is
 * newer than `maxAgeDays`. Checked before it replaces the old file.
 */
export async function updateGeoDb({ maxAgeDays = 0 } = {}): Promise<'updated' | 'fresh'> {
  const mtime = await stat(FILE).then(
    (info) => info.mtimeMs,
    () => 0,
  )
  if (mtime && Date.now() - mtime < maxAgeDays * 24 * 60 * 60 * 1000) return 'fresh'

  let lastError: unknown
  for (const month of recentMonths()) {
    try {
      const response = await fetch(`${SOURCE}${month}.mmdb.gz`, {
        signal: AbortSignal.timeout(60_000),
      })
      if (!response.ok) throw new Error(`${month}: HTTP ${response.status}`)
      const data = gunzipSync(Buffer.from(await response.arrayBuffer()))
      // A damaged file must not replace a working one
      if (new Reader<CountryResponse>(data).get('8.8.8.8')?.country?.iso_code !== 'US') {
        throw new Error(`${month}: the file does not look like a country database`)
      }
      await mkdir(path.dirname(FILE), { recursive: true })
      const temporary = `${FILE}.${process.pid}.tmp`
      await writeFile(temporary, data)
      await rename(temporary, FILE).catch(async (error) => {
        await unlink(temporary).catch(() => {})
        throw error
      })
      checkedAt = 0 // reopen on the next lookup
      return 'updated'
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

/** "2026-12" and "2026-11": the new month's file appears a few days into the month */
export function recentMonths(now = new Date()): string[] {
  const month = (date: Date) => date.toISOString().slice(0, 7)
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  return [month(now), month(previous)]
}
