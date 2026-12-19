'use client'

import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import styles from './Chat.module.scss'

// The site chat's button and window. Rendered by the layout only when the chat is on
// (AI → Chat settings). The button appears once /api/chat/status says this visitor may
// use it: pages are cached for everyone, so a blocked country or visitor is checked per request. The window's code (useChat, the stream reader) loads on the
// first click, so pages that never open the chat do not download it.

const ChatPanel = dynamic(() => import('./ChatPanel').then((module) => module.ChatPanel), {
  ssr: false,
})

type Props = {
  /** Optional second way to reach a person (e.g. a WhatsApp or Calendly link) */
  whatsappUrl?: string
}

export function ChatWidget({ whatsappUrl }: Props) {
  const t = useTranslations('Chat')
  const [open, setOpen] = useState(false)
  // Mounted once opened, then only hidden: the conversation survives closing the window
  const [started, setStarted] = useState(false)
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/api/chat/status', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : { available: false }))
      .then((status: { available?: boolean }) => active && setAvailable(status.available === true))
      .catch(() => {}) // no answer = no button: the chat would not work either
    return () => {
      active = false
    }
  }, [])

  if (!available) return null

  function toggle() {
    setStarted(true)
    setOpen((value) => !value)
  }

  return (
    <>
      {started && (
        <ChatPanel open={open} onClose={() => setOpen(false)} whatsappUrl={whatsappUrl} />
      )}
      <button
        type="button"
        className={styles.launcher}
        onClick={toggle}
        aria-expanded={open}
        aria-controls="site-chat"
        data-open={open || undefined}
      >
        <span className={styles.launcherIcon} aria-hidden="true" />
        <span className={styles.launcherLong}>{open ? t('close') : t('launcher')}</span>
        <span className={styles.launcherShort}>{open ? '×' : t('launcherShort')}</span>
      </button>
    </>
  )
}
