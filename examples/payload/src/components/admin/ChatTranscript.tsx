'use client'

import { useEffect, useState } from 'react'
import { useDocumentInfo } from '@payloadcms/ui'
import type { ChatMessage } from '@/payload-types'

// Admin view of one chat conversation: every question and answer in order, as a chat.
// The questions are rows of chat-messages (hidden in the admin), read through the REST API
// with the admin's own session.

const OUTCOME: Record<ChatMessage['outcome'], { label: string; color: string } | null> = {
  answered: null, // the normal case: no badge
  'no-page': { label: 'Not found on the site', color: 'var(--theme-warning-500)' },
  'no-search': null,
  failed: { label: 'Failed: the visitor saw an error', color: 'var(--theme-error-500)' },
}

type Source = { url: string; title: string }

export function ChatTranscript() {
  const { id } = useDocumentInfo()
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    const query = new URLSearchParams({
      'where[conversation][equals]': String(id),
      sort: 'createdAt',
      limit: '500',
      depth: '0',
    })
    fetch(`/api/chat-messages?${query}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((result: { docs: ChatMessage[] }) => setMessages(result.docs))
      .catch(() => setFailed(true))
  }, [id])

  if (failed) return <p style={muted}>The conversation could not be loaded.</p>
  if (!messages) return <p style={muted}>Loading the conversation…</p>
  if (!messages.length) return <p style={muted}>No questions stored.</p>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, margin: '8px 0 32px' }}>
      {messages.map((message) => {
        const badge = OUTCOME[message.outcome]
        const sources = (message.sources as Source[] | null) ?? []
        const searches = (message.searches as string[] | null) ?? []
        return (
          <div key={message.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div
              style={{ ...bubble, alignSelf: 'flex-end', background: 'var(--theme-elevation-100)' }}
            >
              {message.question}
            </div>
            <div
              style={{
                ...bubble,
                alignSelf: 'flex-start',
                border: '1px solid var(--theme-elevation-150)',
              }}
            >
              {badge && (
                <div style={{ color: badge.color, fontWeight: 600, marginBottom: 6 }}>
                  {badge.label}
                </div>
              )}
              {message.answer || message.error || '—'}
              {sources.length > 0 && (
                <div style={{ ...meta, marginTop: 8 }}>
                  Linked:{' '}
                  {sources.map((source, index) => (
                    <span key={source.url}>
                      {index > 0 && ' · '}
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.title}
                      </a>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div style={meta}>
              {new Date(message.createdAt).toLocaleString()}
              {searches.length > 0 && ` · searched: ${searches.map((q) => `"${q}"`).join(', ')}`}
              {message.costUsd ? ` · $${message.costUsd.toFixed(4)}` : ''}
              {message.durationMs ? ` · ${(message.durationMs / 1000).toFixed(1)} s` : ''}
            </div>
          </div>
        )
      })}
    </div>
  )
}

const muted = { color: 'var(--theme-elevation-500)' }
const meta = { fontSize: 12, color: 'var(--theme-elevation-500)' }
const bubble = {
  maxWidth: '80%',
  padding: '10px 14px',
  borderRadius: 12,
  whiteSpace: 'pre-wrap' as const,
  lineHeight: 1.5,
}
