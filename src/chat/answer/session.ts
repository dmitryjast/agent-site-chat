import {
  isStepCount,
  tool,
  type LanguageModelUsage,
  type ModelMessage,
  type SystemModelMessage,
} from 'ai'
import { z } from 'zod'
import { getModel, type AiConfig } from '../../providers/model'
import type { ChatLocale } from '../knowledge/content'
import type { SearchHit } from '../search/bm25'
import type { Retriever } from '../search/retriever'
import { buildChatInstructions, MAX_SEARCHES, type ChatSite } from './instructions'
import { keepKnownLinks, linkedSources, type ChatSource } from './links'

// One answer, shared by the plain and the streamed version: the model searches the site's
// content through a `search` tool (it writes the queries itself, in the site's words —
// measured best in the retrieval evals), then answers only from what it found, with links.

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export type ChatConfig = AiConfig & {
  reasoning?: 'low' | 'medium' | 'high'
}

export type ChatAnswerInput = {
  messages: ChatMessage[]
  locale: ChatLocale
  retriever: Retriever
  site: ChatSite
  /** Current day and time where the team works, e.g. "Saturday 11:20 (Spain)": not cached, sent per request */
  now?: string
}

export type ChatAnswer = {
  text: string
  /** Pages the answer links to (only pages the search found) */
  sources: ChatSource[]
  /** What the model searched for */
  searches: string[]
  /** Links the model wrote that were not among the found pages; removed from the text */
  removedLinks: string[]
  steps: number
  usage: LanguageModelUsage
}

const RESULTS_PER_SEARCH = 5

function formatResults(query: string, hits: SearchHit[]): string {
  if (hits.length === 0)
    return `<search_results query="${query}">\nNothing found.\n</search_results>`
  const items = hits.map(
    ({ chunk }, index) =>
      `<result index="${index + 1}" url="${chunk.url}" title="${chunk.title}">\n${chunk.text}\n</result>`,
  )
  return `<search_results query="${query}">\n${items.join('\n')}\n</search_results>`
}

/**
 * Everything one answer needs: the model call options, and what the searches found.
 * `onFound` is called after each search with every page found so far (the widget uses it to
 * know which links are real).
 */
export function prepareChat(
  { messages, locale, retriever, site, now }: ChatAnswerInput,
  config: ChatConfig,
  onFound?: (pages: ChatSource[]) => void,
) {
  const found = new Map<string, string>() // url → title, every page any search returned
  const searches: string[] = []

  const tools = {
    search: tool({
      description: `Search the ${site.name} website. Returns the most relevant passages, one per page, with their URL. Use keywords in the site's own words; add synonyms.`,
      inputSchema: z.object({
        query: z.string().min(1).max(200).describe('Keywords, e.g. "ecommerce online store price"'),
      }),
      execute: async ({ query }) => {
        if (searches.length >= MAX_SEARCHES)
          return 'Search limit reached: answer with what you have.'
        searches.push(query)
        const { hits } = await retriever.search(query, RESULTS_PER_SEARCH)
        for (const { chunk } of hits) found.set(chunk.url, chunk.title)
        onFound?.([...found].map(([url, title]) => ({ url, title })))
        return formatResults(query, hits)
      },
    }),
  }

  // The fixed part (tools + instructions) is cached by Anthropic: later questions read it at
  // a tenth of the price. Below the provider's minimum length the request simply runs uncached.
  const instructions: SystemModelMessage = {
    role: 'system',
    content: buildChatInstructions(site, locale),
    providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
  }

  const options = {
    model: getModel(config),
    // The time changes on every request, so it goes after the cached part
    instructions: now
      ? [instructions, { role: 'system' as const, content: `Current time for the team: ${now}.` }]
      : instructions,
    messages: messages as ModelMessage[],
    tools,
    stopWhen: isStepCount(MAX_SEARCHES + 1),
    reasoning: config.reasoning ?? ('low' as const),
    maxRetries: 2,
  }

  /** The answer as it should be shown: only links to found pages (+ contact) survive */
  function finish(text: string, steps: number, usage: LanguageModelUsage): ChatAnswer {
    const allowed = new Set([...found.keys(), site.contactPath])
    const { text: safeText, removed } = keepKnownLinks(text.trim(), allowed)
    return {
      text: safeText,
      sources: linkedSources(safeText, found),
      searches,
      removedLinks: removed,
      steps,
      usage,
    }
  }

  return { options, finish }
}
