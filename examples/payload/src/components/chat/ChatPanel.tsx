'use client'

import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { ChatSource, ChatUIMessage } from 'agent-site-chat'
import { Link } from '@/i18n/navigation'
import { ChatText } from './ChatText'
import styles from './Chat.module.scss'

// The chat window: greeting, the conversation, a way to a person, the input.
// Rules from our chatbot article shown here: the visitor is told it is an AI, can reach a
// person at any time, sees that answers are for information only and what happens to the text.

export const MAX_QUESTION_CHARS = 1000 // the route refuses longer questions

type Props = {
  open: boolean
  onClose: () => void
  whatsappUrl?: string
}

function textOf(message: ChatUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('')
}

function sourcesOf(message: ChatUIMessage): ChatSource[] {
  // The server sends one "sources" part per answer and updates it after each search
  for (const part of message.parts) if (part.type === 'data-sources') return part.data
  return []
}

export function ChatPanel({ open, onClose, whatsappUrl }: Props) {
  const t = useTranslations('Chat')
  const locale = useLocale()
  const contactPath = locale === 'en' ? '/#contact' : `/${locale}/#contact`

  const transport = useMemo(
    () => new DefaultChatTransport<ChatUIMessage>({ api: '/api/chat', body: { locale } }),
    [locale],
  )
  const { messages, sendMessage, status, stop, error, regenerate } = useChat<ChatUIMessage>({
    transport,
  })
  const [input, setInput] = useState('')
  const busy = status === 'submitted' || status === 'streaming'

  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // Keep the latest text in view while it is written
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, status])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  function ask(text: string) {
    const question = text.trim()
    if (!question || busy || question.length > MAX_QUESTION_CHARS) return
    void sendMessage({ text: question })
    setInput('')
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    ask(input)
  }

  // Enter sends, Shift+Enter starts a new line
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      ask(input)
    }
  }

  // On a phone the window covers the page: close it when a link in an answer is followed
  function onLinkClick() {
    if (window.matchMedia('(max-width: 767px)').matches) onClose()
  }

  const last = messages.at(-1)
  const waiting = status === 'submitted' || (status === 'streaming' && last && !textOf(last))
  const tooLong = input.length > MAX_QUESTION_CHARS

  return (
    <section
      id="site-chat"
      className={styles.panel}
      hidden={!open}
      aria-label={t('windowTitle')}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <header className={styles.titleBar}>
        <p className={styles.windowTitle}>
          <span className={styles.windowIcon} aria-hidden="true" />
          {t('windowTitle')}
        </p>
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('close')}>
          ×
        </button>
      </header>

      <div className={styles.messages} ref={listRef} aria-live="polite">
        <div className={styles.assistant}>
          <p>{t('greeting')}</p>
        </div>

        <div className={styles.person}>
          <span>{t('person')}:</span>
          {whatsappUrl && (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
              {t('whatsapp')}
            </a>
          )}
          <Link href="/#contact" onClick={onClose}>
            {t('contactForm')}
          </Link>
        </div>

        {messages.length === 0 && (
          <div className={styles.suggestions}>
            {(t.raw('suggestions') as string[]).map((question) => (
              <button key={question} type="button" onClick={() => ask(question)}>
                {question}
              </button>
            ))}
          </div>
        )}

        {messages.map((message) => {
          const text = textOf(message)
          if (message.role === 'user') {
            return (
              <div key={message.id} className={styles.user}>
                <p>{text}</p>
              </div>
            )
          }
          if (!text) return null
          const streaming = status === 'streaming' && message.id === last?.id
          return (
            <div key={message.id} className={styles.assistant}>
              <ChatText
                text={text}
                allowed={new Set([...sourcesOf(message).map((source) => source.url), contactPath])}
                streaming={streaming}
                onLinkClick={onLinkClick}
              />
            </div>
          )
        })}

        {waiting && (
          <p className={styles.thinking} role="status">
            {t('thinking')}
          </p>
        )}

        {error && (
          <div className={styles.error} role="alert">
            <p>{t('error')}</p>
            <button type="button" onClick={() => void regenerate()}>
              {t('retry')}
            </button>
          </div>
        )}
      </div>

      <form className={styles.form} onSubmit={onSubmit}>
        <textarea
          ref={inputRef}
          className={styles.input}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('placeholder')}
          aria-label={t('placeholder')}
          aria-invalid={tooLong || undefined}
          rows={2}
        />
        {busy ? (
          <button type="button" className={styles.send} onClick={() => void stop()}>
            {t('stop')}
          </button>
        ) : (
          <button type="submit" className={styles.send} disabled={!input.trim() || tooLong}>
            {t('send')}
          </button>
        )}
      </form>
      {tooLong && <p className={styles.tooLong}>{t('tooLong', { max: MAX_QUESTION_CHARS })}</p>}

      <footer className={styles.notes}>
        <p>{t('disclaimer')}</p>
        <p>
          {t.rich('privacy', {
            link: (chunks) => <Link href="/privacy">{chunks}</Link>,
          })}
        </p>
      </footer>
    </section>
  )
}
