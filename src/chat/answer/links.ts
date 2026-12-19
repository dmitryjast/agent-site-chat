// Links in the model's answer. The model may only link pages its searches returned (and the
// contact link); the code enforces it: on the server after the answer (logged), and in the
// widget, which renders a link only if its URL is in the list of found pages.

export type ChatSource = { url: string; title: string }

export const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g

/**
 * Where a link in the answer may point: the URL itself if it is allowed, or null.
 * One repair: a path that matches exactly one allowed page once the language prefix is
 * ignored ("/process" in a Spanish answer when "/es/process" was found) is a slip of the
 * model, so it points to that page. Used on the server and in the widget, so both agree.
 */
export function resolveLink(url: string, allowed: ReadonlySet<string>): string | null {
  if (allowed.has(url)) return url
  if (!url.startsWith('/')) return null
  const twins = [...allowed].filter((known) => withoutLocale(known) === withoutLocale(url))
  return twins.length === 1 ? twins[0] : null
}

// "/es/process" → "/process", "/es" → "/", "/es/#contact" → "/#contact"
function withoutLocale(path: string): string {
  return path.replace(/^\/(?:en|es)(?=[/#?]|$)/, '') || '/'
}

/** Keeps Markdown links that resolve (see resolveLink); any other link becomes its plain text */
export function keepKnownLinks(
  text: string,
  allowed: ReadonlySet<string>,
): { text: string; removed: string[]; repaired: string[] } {
  const removed: string[] = []
  const repaired: string[] = []
  const cleaned = text.replace(LINK, (match, label: string, url: string) => {
    const target = resolveLink(url, allowed)
    if (target === url) return match
    if (target) {
      repaired.push(`${url} → ${target}`)
      return `[${label}](${target})`
    }
    removed.push(url)
    return label
  })
  return { text: cleaned, removed, repaired }
}

/** The found pages the text links to, in order of first mention */
export function linkedSources(text: string, found: Map<string, string>): ChatSource[] {
  const urls = new Set([...text.matchAll(LINK)].map((match) => match[2]))
  return [...urls].filter((url) => found.has(url)).map((url) => ({ url, title: found.get(url)! }))
}
