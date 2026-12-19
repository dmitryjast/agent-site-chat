import { escapeHtml, notifyOwner } from '@/lib/telegram'
import type { ChatMessage as ChatMessageRow } from '@/payload-types'

// Owner notifications about the site chat, sent to Telegram: one per new conversation, and
// the moments that need attention (a failed answer, a limit reached).
//
// PRIVACY: the visitor's questions and the answers are never sent: Telegram would be one more
// recipient of whatever the visitor typed. Only language, country, how the first answer
// went and a link to the conversation in the admin (behind the login).

type ConversationRef = { id: number; locale: string; country: string | null }

/** The site's public address, for links to the admin (Payload's serverURL) */
const SITE_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? ''

/** An error text can quote an address (e.g. from a provider's message): never send one on */
export function withoutEmails(text: string): string {
  return text.replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, '[email]')
}

const OUTCOME: Record<NonNullable<ChatMessageRow['outcome']>, string> = {
  answered: 'answered with a link to the site',
  'no-page': '⚠️ not found on the site',
  'no-search': 'answered without a search (greeting or off-topic)',
  failed: '❌ failed',
}

export function notifyNewConversation(
  conversation: ConversationRef,
  outcome: ChatMessageRow['outcome'],
) {
  return notifyOwner(
    `💬 <b>New chat conversation</b> #${conversation.id}\n${line(conversation)}` +
      `${outcome ? `\nFirst answer: ${OUTCOME[outcome]}` : ''}\n${adminLink(conversation.id)}`,
  )
}

export function notifyChatFailed(conversation: ConversationRef, error: unknown) {
  const text = error instanceof Error ? error.message : String(error)
  return notifyOwner(
    `❌ <b>Chat answer failed</b> #${conversation.id}\n${line(conversation)}\n` +
      `<code>${escapeHtml(withoutEmails(text).slice(0, 300))}</code>\n${adminLink(conversation.id)}`,
  )
}

export function notifyBudgetReached(budgetUsd: number) {
  return notifyOwner(
    `💸 <b>Chat: monthly AI budget reached</b> ($${budgetUsd})\n` +
      `Until the 1st, the chat answers with "write to the team". Raise it in AI → Chat settings if needed.`,
  )
}

export function notifyDailyLimit(visitor: { country: string | null; limit: number }) {
  return notifyOwner(
    `🚧 <b>Chat: a visitor reached the daily limit</b> (${visitor.limit} questions)\n` +
      `Country: ${visitor.country ?? 'unknown'}. Many questions in a row can be a bot: if so, ` +
      `tick "Block this visitor" in the conversation.\n` +
      `<a href="${SITE_URL}/admin/collections/chat-conversations">Open conversations</a>`,
  )
}

function line({ locale, country }: ConversationRef): string {
  return `Language ${locale.toUpperCase()} · country ${country ?? 'unknown'}`
}

function adminLink(id: number): string {
  return `<a href="${SITE_URL}/admin/collections/chat-conversations/${id}">Open in admin</a>`
}

// Repeated warnings are sent once: per visitor per day, the budget once per month. Kept in
// memory: after a restart a warning may come once more, which is harmless.
const sent = new Map<string, number>()
const ONCE_KEEP_MS = 32 * 24 * 60 * 60 * 1000

export function once(key: string): boolean {
  const now = Date.now()
  for (const [old, at] of sent) if (now - at > ONCE_KEEP_MS) sent.delete(old)
  if (sent.has(key)) return false
  sent.set(key, now)
  return true
}
