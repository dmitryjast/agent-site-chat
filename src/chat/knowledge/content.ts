import { createHash } from 'node:crypto'

// Site content for the chat, independent of where it comes from (Payload, files, another CMS).
// The adapter turns its records into ContentDocs; everything here is plain functions.

export type ChatLocale = 'en' | 'es'

/** One page or one record of the site, already as plain text */
export type ContentDoc = {
  locale: ChatLocale
  /** Path on the site, with the locale prefix: /capabilities#web, /es/blog/slug */
  url: string
  title: string
  /** Where it came from, to find it again (and to re-index only what changed) */
  source: { collection: string; id: string }
  text: string
}

/** A piece of a ContentDoc small enough to retrieve on its own */
export type Chunk = {
  /** Stable while the document exists: collection:id:locale:index */
  id: string
  locale: ChatLocale
  url: string
  title: string
  source: ContentDoc['source']
  /** The text the model and the embeddings see: the title first, then the piece */
  text: string
  /** sha256 of the text (shortened): a changed hash means the chunk must be re-indexed */
  hash: string
}

// ~1000 characters ≈ 250 tokens: long enough to keep a thought together, short enough that a
// long service description or post splits into focused pieces. Chosen with the retrieval evals
// (2026-12-17): with one result per page, 1000 beat 1600 for every search method.
export const DEFAULT_MAX_CHARS = 1000

export function chunkDocument(doc: ContentDoc, maxChars = DEFAULT_MAX_CHARS): Chunk[] {
  return splitText(doc.text, maxChars).map((piece, index) => {
    const text = `${doc.title}\n\n${piece}`
    return {
      id: `${doc.source.collection}:${doc.source.id}:${doc.locale}:${index}`,
      locale: doc.locale,
      url: doc.url,
      title: doc.title,
      source: doc.source,
      text,
      hash: hashText(text),
    }
  })
}

// Paragraphs are kept whole and packed together up to maxChars.
// A paragraph longer than that is split by sentences, and a sentence longer than that by force.
export function splitText(text: string, maxChars = DEFAULT_MAX_CHARS): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) =>
      paragraph.length <= maxChars ? [paragraph] : splitLong(paragraph, maxChars),
    )

  const pieces: string[] = []
  let current = ''
  for (const paragraph of paragraphs) {
    if (current && current.length + 2 + paragraph.length > maxChars) {
      pieces.push(current)
      current = paragraph
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph
    }
  }
  if (current) pieces.push(current)
  return pieces
}

function splitLong(paragraph: string, maxChars: number): string[] {
  const sentences = paragraph.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [paragraph]
  const pieces: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) pieces.push(current.trim())
      current = ''
      for (let start = 0; start < sentence.length; start += maxChars) {
        pieces.push(sentence.slice(start, start + maxChars).trim())
      }
    } else if (current.length + sentence.length > maxChars) {
      pieces.push(current.trim())
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current.trim()) pieces.push(current.trim())
  return pieces
}

export function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

// A rough count without calling any API: ~4 characters per token for English,
// a little fewer for Spanish. Good enough to compare "fits in a prompt" against "needs search".
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// Translation files (messages/en.json) → readable lines.
// Rich-text tags are dropped with their content kept (<mark>rebuilt</mark> → rebuilt),
// <br></br> becomes a space, and short UI strings ("All", "{n} min") are skipped:
// they are buttons and labels, not content.
export function flattenMessages(messages: unknown, minWords = 3): string[] {
  if (typeof messages === 'string') {
    const text = messages
      .replace(/<br\s*\/?>(<\/br>)?/g, ' ')
      .replace(/<\/?[a-z]+>/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
    return text.split(' ').length >= minWords ? [text] : []
  }
  if (messages && typeof messages === 'object') {
    return Object.values(messages).flatMap((value) => flattenMessages(value, minWords))
  }
  return []
}

/** Path on the site for a locale: English has no prefix (localePrefix: 'as-needed') */
export function localePath(locale: ChatLocale, path: string): string {
  if (locale === 'en') return path
  return path === '/' ? '/es' : `/es${path}`
}
