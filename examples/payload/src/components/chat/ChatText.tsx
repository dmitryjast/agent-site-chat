import NextLink from 'next/link'
import type { ReactNode } from 'react'
// The file itself, not the chat core's index: the index would pull server code into the browser
import { resolveLink } from 'agent-site-chat'
import { parseChatText, type Inline } from './parseChatText'
import styles from './Chat.module.scss'

// An answer's text as React elements: paragraphs, lists, bold and links, nothing else.
// No HTML from the model is ever inserted. A link is rendered only if its URL is one of the
// pages the search found (or the contact link) and is a path on this site; any other link
// shows as plain text. `resolveLink` is the server's own rule, repair of a lost language
// prefix included, so the widget and the stored answer agree.

type Props = {
  text: string
  allowed: Set<string>
  streaming: boolean
  onLinkClick: () => void
}

export function ChatText({ text, allowed, streaming, onLinkClick }: Props) {
  const blocks = parseChatText(text, { streaming })

  function inline(parts: Inline[]): ReactNode[] {
    return parts.map((part, index) => {
      if (part.type === 'bold') return <strong key={index}>{inline(part.children)}</strong>
      if (part.type === 'link') {
        const href = resolveLink(part.url, allowed)
        if (!href || !href.startsWith('/')) return part.label
        return (
          <NextLink key={index} href={href} className={styles.link} onClick={onLinkClick}>
            {part.label}
          </NextLink>
        )
      }
      return part.text
    })
  }

  return (
    <>
      {blocks.map((block, index) =>
        block.type === 'list' ? (
          <ul key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{inline(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>{inline(block.parts)}</p>
        ),
      )}
    </>
  )
}
