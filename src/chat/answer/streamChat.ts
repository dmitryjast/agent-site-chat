import { createUIMessageStream, streamText, type UIMessage } from 'ai'
import type { ChatSource } from './links'
import { prepareChat, type ChatAnswer, type ChatAnswerInput, type ChatConfig } from './session'

// The answer as a stream for the chat widget (AI SDK UI message stream: `useChat` reads it).
//
// What reaches the browser: the answer's text as it is written, and a `sources` data part with
// the pages found so far (the widget renders a link only if its URL is there).
// What does not: the search tool's calls and results (the site's passages), reasoning,
// provider metadata (message ids, token usage) and error details. The browser sends its messages back with the next question; the adapter keeps
// only their text, so a forged "search result" in the history cannot reach the model.

// An allow-list, so a new kind of chunk in a future SDK version stays on the server by default
const FORWARDED = new Set([
  'start',
  'start-step',
  'text-start',
  'text-delta',
  'text-end',
  'finish-step',
  'finish',
  'abort',
  'error',
])

export type ChatUIMessage = UIMessage<never, { sources: ChatSource[] }>

export type StreamChatOptions = {
  /** Called once the answer is complete: what was searched, linked, removed, and the usage */
  onEnd?: (answer: ChatAnswer) => void | Promise<void>
  /** Called with any error; the visitor sees `errorText` instead */
  onError?: (error: unknown) => void
  /** Shown in the widget when the answer fails */
  errorText?: string
}

export function streamChat(
  input: ChatAnswerInput,
  config: ChatConfig,
  { onEnd, onError, errorText = 'Something went wrong. Please try again.' }: StreamChatOptions = {},
): ReadableStream {
  return createUIMessageStream<ChatUIMessage>({
    execute: async ({ writer }) => {
      const { options, finish } = prepareChat(input, config, (pages) =>
        // The same id each time: the widget replaces the list instead of adding a new one
        writer.write({ type: 'data-sources', id: 'sources', data: pages }),
      )
      const result = streamText(options)
      for await (const chunk of result.toUIMessageStream<ChatUIMessage>({ sendReasoning: false })) {
        if (FORWARDED.has(chunk.type)) writer.write(chunk)
      }
      if (onEnd) {
        const [text, steps, usage] = await Promise.all([
          result.text,
          result.steps,
          result.totalUsage,
        ])
        await onEnd(finish(text, steps.length, usage))
      }
    },
    onError: (error) => {
      onError?.(error)
      return errorText
    },
  })
}

/**
 * A reply written by the site, not by the model, in the same stream format: the widget
 * shows it like any answer. For limits (too many questions, budget spent): no model call,
 * nothing is paid. Links in it must point to `allowedLinks`, the widget shows only those.
 */
export function streamFixedReply(text: string, allowedLinks: ChatSource[] = []): ReadableStream {
  return createUIMessageStream<ChatUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: 'start' })
      if (allowedLinks.length) {
        writer.write({ type: 'data-sources', id: 'sources', data: allowedLinks })
      }
      writer.write({ type: 'text-start', id: 'fixed' })
      writer.write({ type: 'text-delta', id: 'fixed', delta: text })
      writer.write({ type: 'text-end', id: 'fixed' })
      writer.write({ type: 'finish' })
    },
  })
}
