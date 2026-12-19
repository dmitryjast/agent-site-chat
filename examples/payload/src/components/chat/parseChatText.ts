// The small part of Markdown the chat's answers use: paragraphs, "- " / "1. " lists,
// **bold** and [label](url). Pure data out, so the renderer never inserts HTML.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'link'; label: string; url: string }

export type Block = { type: 'paragraph'; parts: Inline[] } | { type: 'list'; items: Inline[][] }

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/
const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = []
  let last = 0
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) parts.push({ type: 'text', text: text.slice(last, match.index) })
    if (match[1] !== undefined) parts.push({ type: 'bold', children: parseInline(match[1]) })
    else parts.push({ type: 'link', label: match[2], url: match[3] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) })
  return parts
}

/**
 * While an answer is being written, its end may be half a link ("see [Process](/pro") or
 * half a bold ("**4,500"): that tail is hidden until the rest arrives, instead of flashing
 * raw Markdown.
 */
export function hideUnfinished(text: string): string {
  const open = text.lastIndexOf('[')
  if (open !== -1 && !/\]\([^)\s]*\)/.test(text.slice(open))) text = text.slice(0, open)
  if ((text.match(/\*\*/g)?.length ?? 0) % 2 === 1) text = text.slice(0, text.lastIndexOf('**'))
  return text
}

export function parseChatText(text: string, { streaming = false } = {}): Block[] {
  const source = streaming ? hideUnfinished(text) : text
  const blocks: Block[] = []
  for (const chunk of source.split(/\n\s*\n/)) {
    const lines = chunk.split('\n').filter((line) => line.trim())
    if (lines.length === 0) continue
    let paragraph: string[] = []
    let items: Inline[][] = []
    const flushParagraph = () => {
      if (paragraph.length)
        blocks.push({ type: 'paragraph', parts: parseInline(paragraph.join(' ')) })
      paragraph = []
    }
    const flushList = () => {
      if (items.length) blocks.push({ type: 'list', items })
      items = []
    }
    for (const line of lines) {
      if (LIST_ITEM.test(line)) {
        flushParagraph()
        items.push(parseInline(line.replace(LIST_ITEM, '').trim()))
      } else {
        flushList()
        paragraph.push(line.trim())
      }
    }
    flushParagraph()
    flushList()
  }
  return blocks
}
