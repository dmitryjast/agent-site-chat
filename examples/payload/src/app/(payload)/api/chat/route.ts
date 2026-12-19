import config from '@payload-config'
import { createUIMessageStreamResponse } from 'ai'
import { getPayload } from 'payload'
import { z } from 'zod'
import { isChatEnabled, streamSiteChat } from '@/ai/adapters/payload/chat/siteChat'
import type { ChatMessage } from 'agent-site-chat'
import { clientIp, hashIp } from '@/lib/clientIp'
import { countryOf } from '@/lib/geoip'

// The site chat: POST from the widget (AI SDK `useChat`), answers as a stream.
//
// The browser sends the whole conversation with every question. Only the text of each
// message is kept: anything else in it (tool parts, data, metadata) could be forged, and the
// model must never see a "search result" that did not come from our own search.
// Questions per visitor per day and the monthly budget are checked in streamSiteChat.

export const dynamic = 'force-dynamic'

const MAX_QUESTION_CHARS = 1000 // the widget's input has the same limit
const MAX_ANSWER_CHARS = 3000 // earlier answers, as context
const MAX_HISTORY = 10 // messages sent to the model: the last 5 questions and answers

const Body = z.object({
  // The conversation's id from `useChat`: groups the stored questions in the admin
  id: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
  locale: z.enum(['en', 'es']),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        parts: z.array(z.object({ type: z.string(), text: z.string().optional() }).loose()).max(50),
      }),
    )
    .min(1)
    .max(100),
})

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config })
  if (!(await isChatEnabled(payload))) {
    return Response.json({ error: 'The chat is off' }, { status: 404 })
  }

  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Bad request' }, { status: 400 })
  const { locale, id: conversation } = parsed.data

  const messages: ChatMessage[] = parsed.data.messages
    .map(({ role, parts }) => ({
      role,
      content: parts
        .filter((part) => part.type === 'text' && part.text)
        .map((part) => part.text)
        .join('\n')
        .trim(),
    }))
    .filter((message) => message.content)
    .slice(-MAX_HISTORY)
    .map((message) =>
      message.role === 'assistant'
        ? { ...message, content: message.content.slice(0, MAX_ANSWER_CHARS) }
        : message,
    )

  const question = messages.at(-1)
  if (!question || question.role !== 'user') {
    return Response.json({ error: 'Bad request' }, { status: 400 })
  }
  if (question.content.length > MAX_QUESTION_CHARS) {
    return Response.json({ error: 'The question is too long' }, { status: 413 })
  }
  // The history must start with a question
  while (messages[0].role !== 'user') messages.shift()

  const ip = clientIp(request.headers)
  const result = await streamSiteChat(payload, {
    messages,
    locale,
    conversation,
    ipHash: hashIp(ip),
    country: await countryOf(ip),
  })
  if (result.status === 'off') return Response.json({ error: 'The chat is off' }, { status: 404 })
  return createUIMessageStreamResponse({ stream: result.stream })
}
