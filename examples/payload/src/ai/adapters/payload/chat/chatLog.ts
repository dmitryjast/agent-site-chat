import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import type { ChatAnswer, ChatLocale } from 'agent-site-chat'
import { estimateCostUsd } from 'agent-site-chat'
import type { ChatMessage as ChatMessageRow } from '@/payload-types'

// The chat's log in the database: one chat-messages row per question, grouped into
// chat-conversations by the widget's conversation id. The owner reads conversations;
// the rows serve the monthly budget and the per-visitor limits.

const COLLECTION = 'chat-messages'
const CONVERSATIONS = 'chat-conversations'
const TITLE_CHARS = 120
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_STORED_CHARS = 5000 // the route already limits questions to 1000

export type ChatLogContext = {
  question: string
  locale: ChatLocale
  /** The widget's id of the conversation; without one the question starts its own */
  conversation?: string
  ipHash: string | null
  /** Two-letter code from the IP (src/lib/geoip), null when unknown */
  country: string | null
  model: string
  startedAt: number
}

/** "answered" when the reply links a page; "no-page" when it searched and linked nothing */
export function answerOutcome(
  answer: Pick<ChatAnswer, 'sources' | 'searches'>,
): ChatMessageRow['outcome'] {
  if (answer.sources.length) return 'answered'
  return answer.searches.length ? 'no-page' : 'no-search'
}

export async function logAnswer(
  payload: Payload,
  context: ChatLogContext,
  answer: ChatAnswer,
): Promise<Recorded> {
  return record(payload, context, {
    answer: answer.text.slice(0, MAX_STORED_CHARS),
    sources: answer.sources,
    searches: answer.searches,
    outcome: answerOutcome(answer),
    removedLinks: answer.removedLinks.length ? answer.removedLinks : null,
    inputTokens: answer.usage.inputTokens ?? 0,
    outputTokens: answer.usage.outputTokens ?? 0,
    costUsd: Number(estimateCostUsd(answer.usage, context.model).toFixed(6)),
  })
}

/** The visitor saw an error. The cost is unknown here: tokens of a failed call are not reported */
export async function logFailure(
  payload: Payload,
  context: ChatLogContext,
  error: unknown,
): Promise<Recorded> {
  const message = error instanceof Error ? error.message : String(error)
  return record(payload, context, { outcome: 'failed', error: message.slice(0, 2000) })
}

type TurnData = Omit<
  ChatMessageRow,
  | 'id'
  | 'question'
  | 'locale'
  | 'conversation'
  | 'ipHash'
  | 'model'
  | 'durationMs'
  | 'createdAt'
  | 'updatedAt'
>

/** The conversation a question was stored in; `created` = this question started it */
export type Recorded = { conversation: number; created: boolean }

/** Stores one question in its conversation and refreshes the conversation's totals */
async function record(
  payload: Payload,
  context: ChatLogContext,
  turn: TurnData,
): Promise<Recorded> {
  const { id: conversation, created } = await findOrCreateConversation(payload, context)
  await payload.create({
    collection: COLLECTION,
    data: {
      ...turn,
      question: context.question.slice(0, MAX_STORED_CHARS),
      locale: context.locale,
      conversation,
      ipHash: context.ipHash,
      model: context.model,
      durationMs: Date.now() - context.startedAt,
    },
    depth: 0,
  })

  // Totals are counted again from the rows, not added up: two answers finishing at the
  // same moment cannot overwrite each other's numbers
  const { docs } = await payload.find({
    collection: COLLECTION,
    where: { conversation: { equals: conversation } },
    select: { outcome: true, costUsd: true },
    pagination: false,
    depth: 0,
  })
  await payload.update({
    collection: CONVERSATIONS,
    id: conversation,
    data: {
      questions: docs.length,
      notFound: docs.filter((doc) => doc.outcome === 'no-page').length,
      failed: docs.filter((doc) => doc.outcome === 'failed').length,
      costUsd: Number(docs.reduce((sum, doc) => sum + (doc.costUsd ?? 0), 0).toFixed(6)),
      lastMessageAt: new Date().toISOString(),
    },
    depth: 0,
  })
  return { conversation, created }
}

async function findOrCreateConversation(
  payload: Payload,
  context: ChatLogContext,
): Promise<{ id: number; created: boolean }> {
  const widgetId = context.conversation ?? randomUUID()
  const find = async () => {
    const { docs } = await payload.find({
      collection: CONVERSATIONS,
      where: { widgetId: { equals: widgetId } },
      limit: 1,
      depth: 0,
    })
    return docs[0]?.id
  }
  const existing = await find()
  if (existing) return { id: existing, created: false }
  try {
    const created = await payload.create({
      collection: CONVERSATIONS,
      data: {
        widgetId,
        title: context.question.slice(0, TITLE_CHARS),
        ipHash: context.ipHash,
        country: context.country,
        locale: context.locale,
        lastMessageAt: new Date().toISOString(),
      },
      depth: 0,
    })
    return { id: created.id, created: true }
  } catch (error) {
    // Created by a parallel answer a moment ago (widgetId is unique)
    const raced = await find()
    if (raced) return { id: raced, created: false }
    throw error
  }
}

/** The owner ticked "Block this visitor" on a conversation from this IP */
export async function isBlocked(payload: Payload, ipHash: string): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: CONVERSATIONS,
    where: { and: [{ ipHash: { equals: ipHash } }, { blocked: { equals: true } }] },
  })
  return totalDocs > 0
}

/** Questions from this visitor over the last 24 hours */
export async function questionsToday(payload: Payload, ipHash: string): Promise<number> {
  const { totalDocs } = await payload.count({
    collection: COLLECTION,
    where: {
      and: [
        { ipHash: { equals: ipHash } },
        { createdAt: { greater_than: new Date(Date.now() - DAY_MS).toISOString() } },
      ],
    },
  })
  return totalDocs
}

/**
 * The nightly clean-up: questions older than `keepDays`, and conversations whose last
 * question is that old (their questions go with them, and are not counted in `questions`).
 */
export async function deleteOldChats(
  payload: Payload,
  keepDays: number,
): Promise<{ questions: number; conversations: number }> {
  const cutoff = new Date(Date.now() - keepDays * DAY_MS).toISOString()
  const conversations = await payload.delete({
    collection: CONVERSATIONS,
    where: { lastMessageAt: { less_than: cutoff } },
    depth: 0,
  })
  const questions = await payload.delete({
    collection: COLLECTION,
    where: { createdAt: { less_than: cutoff } },
    depth: 0,
  })
  return { questions: questions.docs.length, conversations: conversations.docs.length }
}
