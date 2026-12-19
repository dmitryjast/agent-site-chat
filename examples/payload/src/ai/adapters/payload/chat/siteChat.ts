import type { Payload } from 'payload'
import {
  answerChat,
  type ChatAnswer,
  type ChatAnswerInput,
  type ChatConfig,
  type ChatLocale,
  type ChatMessage,
  type ChatSite,
  createKeywordRetriever,
  createVectorRetriever,
  localePath,
  streamChat,
  streamFixedReply,
  type Retriever,
  findModel,
} from 'agent-site-chat'
import { monthSpendUsd } from './budget'
import {
  answerOutcome,
  isBlocked,
  logAnswer,
  logFailure,
  questionsToday,
  type ChatLogContext,
} from './chatLog'
import {
  notifyBudgetReached,
  notifyChatFailed,
  notifyDailyLimit,
  notifyNewConversation,
  once,
} from './notify'
import { createPayloadChunkStore } from './chunkStore'
import { getChatEmbedder, readChatSearchConfig } from './config'
import { loadChatSettings, type ChatSettings } from './settings'

// The chat on this site: knowledge from knowledge-chunks, search kind from the env, company
// facts below; on/off, model and limits from AI → Chat settings. Every question the site
// answers is stored in chat-messages (chatLog.ts).

/**
 * EDIT FOR YOUR SITE: who the assistant speaks for. `contactDetails` is how and when a person
 * is reachable, exactly as the site states it (the assistant repeats it and, outside these
 * hours, says that a person replies on the next working day).
 */
const COMPANY: Record<ChatLocale, Omit<ChatSite, 'pageTitles' | 'contactPath'>> = {
  en: {
    name: 'Acme Studio',
    assistantName: 'Ava',
    about: 'Websites and online stores for small businesses.',
    contactDetails: 'contact form or email · Mon–Fri 9:00–18:00',
  },
  es: {
    name: 'Acme Studio',
    assistantName: 'Ava',
    about: 'Webs y tiendas online para pequeños negocios.',
    contactDetails: 'formulario de contacto o email · lunes a viernes 9:00–18:00',
  },
}
/** The team's time zone: the assistant gets the current day and time there with every question */
const TIME_ZONE = 'Europe/Madrid'

// Chunks are read from the database at most once a minute per locale: the sync may have
// changed them, and re-reading a few hundred rows on every question is wasted work.
const CACHE_MS = 60_000
const retrievers = new Map<ChatLocale, { at: number; retriever: Retriever; site: ChatSite }>()

async function loadLocale(payload: Payload, locale: ChatLocale) {
  const cached = retrievers.get(locale)
  if (cached && Date.now() - cached.at < CACHE_MS) return cached

  const records = await createPayloadChunkStore(payload).load(locale)
  const chunks = records.map((record) => record.chunk)
  const { retrieval } = readChatSearchConfig()

  let retriever: Retriever
  if (retrieval === 'vector') {
    const embedder = await getChatEmbedder()!
    const vectors = records
      .filter((record) => record.embedding && record.embeddingModel === embedder.model)
      .map((record) => ({ chunk: record.chunk, vector: record.embedding! }))
    if (vectors.length < records.length) {
      payload.logger.warn(
        `Chat: ${records.length - vectors.length} chunks have no ${embedder.model} vector — run the index sync`,
      )
    }
    retriever = createVectorRetriever({ locale, embedder, vectors })
  } else {
    // No query writer here: in the chat the model writes the queries itself through the search tool
    retriever = createKeywordRetriever({ chunks, locale })
  }

  const site: ChatSite = {
    ...COMPANY[locale],
    contactPath: localePath(locale, '/#contact'),
    pageTitles: [...new Set(chunks.map((chunk) => chunk.title))],
  }
  const entry = { at: Date.now(), retriever, site }
  retrievers.set(locale, entry)
  return entry
}

/** AI → Chat settings, read fresh (the route and scripts) */
export async function isChatEnabled(payload: Payload): Promise<boolean> {
  return (await loadChatSettings(payload)).enabled
}

/** Model, key, knowledge and company facts for one answer in this locale */
async function prepareSiteChat(
  payload: Payload,
  messages: ChatMessage[],
  locale: ChatLocale,
  settings: ChatSettings,
) {
  const model = findModel(settings.model)
  const apiKey =
    model.provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error(`No API key for ${model.provider}`)

  const { retriever, site } = await loadLocale(payload, locale)
  const now = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())
  const input: ChatAnswerInput = { messages, locale, retriever, site, now: `${now} (${TIME_ZONE})` }
  const config: ChatConfig = { provider: model.provider, model: model.id, apiKey }
  return { input, config }
}

export type SiteChatResult =
  (ChatAnswer & { status: 'answered'; model: string }) | { status: 'disabled' }

/** The whole answer at once: terminal scripts and evals */
export async function askSiteChat(
  payload: Payload,
  {
    messages,
    locale,
    ignoreSwitch = false,
  }: { messages: ChatMessage[]; locale: ChatLocale; ignoreSwitch?: boolean },
): Promise<SiteChatResult> {
  // ignoreSwitch: terminal scripts and evals only, never the site. Not stored in chat-messages.
  const settings = await loadChatSettings(payload)
  if (!ignoreSwitch && !settings.enabled) return { status: 'disabled' }
  const { input, config } = await prepareSiteChat(payload, messages, locale, settings)
  const answer = await answerChat(input, config)
  return { ...answer, status: 'answered', model: config.model }
}

const ERROR_TEXT: Record<ChatLocale, string> = {
  en: 'Sorry, I could not answer just now. Please try again, or write to the team.',
  es: 'Lo siento, ahora no he podido responder. Inténtalo de nuevo o escribe al equipo.',
}

// Replies written by the site when a limit is reached: no model call, nothing paid
const LIMIT_TEXT: Record<ChatLocale, (contactPath: string) => string> = {
  en: (contact) =>
    `That's all the questions I can take from you today. The team is happy to continue: write to them through the [contact form](${contact}).`,
  es: (contact) =>
    `Por hoy ya no puedo responder más preguntas tuyas. El equipo puede seguir contigo: escríbele por el [formulario de contacto](${contact}).`,
}
// Blocked by the owner: the same polite wording, no reason given
const BLOCKED_TEXT: Record<ChatLocale, (contactPath: string) => string> = {
  en: (contact) =>
    `I can't answer here. Please write to the team through the [contact form](${contact}).`,
  es: (contact) =>
    `No puedo responder aquí. Escribe al equipo por el [formulario de contacto](${contact}).`,
}
// From a blocked country (AI → Chat settings): the widget is hidden there, this
// answers requests sent around it
const REGION_TEXT: Record<ChatLocale, (contactPath: string) => string> = {
  en: (contact) =>
    `The chat is not available in your region. You can write to the team through the [contact form](${contact}).`,
  es: (contact) =>
    `El chat no está disponible en tu región. Puedes escribir al equipo por el [formulario de contacto](${contact}).`,
}
const BUDGET_TEXT: Record<ChatLocale, (contactPath: string) => string> = {
  en: (contact) =>
    `I can't answer right now. Please write to the team through the [contact form](${contact}) — a person will reply.`,
  es: (contact) =>
    `Ahora mismo no puedo responder. Escribe al equipo por el [formulario de contacto](${contact}): te responderá una persona.`,
}

// The month's spend is summed from the rows: at most once a minute, not on every question
// (a minute of answers past the budget costs fractions of a cent)
const SPEND_CACHE_MS = 60_000
let spendCache: { at: number; usd: number } | null = null

async function spentThisMonth(payload: Payload): Promise<number> {
  if (spendCache && Date.now() - spendCache.at < SPEND_CACHE_MS) return spendCache.usd
  spendCache = { at: Date.now(), usd: await monthSpendUsd(payload) }
  return spendCache.usd
}

export type SiteChatRequest = {
  messages: ChatMessage[]
  locale: ChatLocale
  /** The widget's id of this conversation */
  conversation?: string
  /** See src/lib/clientIp.ts; null when the address is unknown (no per-visitor limit then) */
  ipHash: string | null
  /** Two-letter code from the IP (src/lib/geoip); null when unknown, which is let in */
  country: string | null
}

type Visitor = Pick<SiteChatRequest, 'ipHash' | 'country'>

/** Why this visitor gets no answers: a blocked country, or blocked by the owner */
async function refusal(
  payload: Payload,
  settings: ChatSettings,
  { ipHash, country }: Visitor,
): Promise<'region' | 'blocked' | null> {
  if (country && settings.blockedCountries.includes(country)) return 'region'
  if (ipHash && (await isBlocked(payload, ipHash))) return 'blocked'
  return null
}

/** For the widget (GET /api/chat/status): show the button to this visitor? */
export async function isChatAvailable(payload: Payload, visitor: Visitor): Promise<boolean> {
  const settings = await loadChatSettings(payload)
  return settings.enabled && !(await refusal(payload, settings, visitor))
}

/**
 * The answer as a stream, for the widget. `off` when the chat is switched off: the route
 * answers 404. Over a limit the stream is a fixed reply that points to the team.
 */
export async function streamSiteChat(
  payload: Payload,
  { messages, locale, conversation, ipHash, country }: SiteChatRequest,
): Promise<{ status: 'off' } | { status: 'ok'; stream: ReadableStream }> {
  const settings = await loadChatSettings(payload)
  if (!settings.enabled) return { status: 'off' }

  const contactPath = localePath(locale, '/#contact')
  const refused = await refusal(payload, settings, { ipHash, country })
  if (refused) {
    const text = refused === 'region' ? REGION_TEXT : BLOCKED_TEXT
    return { status: 'ok', stream: streamFixedReply(text[locale](contactPath)) }
  }
  if (ipHash && (await questionsToday(payload, ipHash)) >= settings.dailyLimitPerVisitor) {
    if (once(`limit:${ipHash}:${new Date().toISOString().slice(0, 10)}`)) {
      void notifyDailyLimit({ country, limit: settings.dailyLimitPerVisitor })
    }
    return { status: 'ok', stream: streamFixedReply(LIMIT_TEXT[locale](contactPath)) }
  }
  if ((await spentThisMonth(payload)) >= settings.monthlyBudgetUsd) {
    payload.logger.warn('Chat: the monthly AI budget is spent, answering with the contact reply')
    if (once(`budget:${new Date().toISOString().slice(0, 7)}`)) {
      void notifyBudgetReached(settings.monthlyBudgetUsd)
    }
    return { status: 'ok', stream: streamFixedReply(BUDGET_TEXT[locale](contactPath)) }
  }

  const { input, config } = await prepareSiteChat(payload, messages, locale, settings)
  const context: ChatLogContext = {
    question: messages.at(-1)?.content ?? '',
    locale,
    conversation,
    ipHash,
    country,
    model: config.model,
    startedAt: Date.now(),
  }

  // Storing must never break the answer the visitor is reading: errors are only logged
  const stream = streamChat(input, config, {
    errorText: ERROR_TEXT[locale],
    onError: (error) => {
      payload.logger.error({ err: error }, 'Chat answer failed')
      logFailure(payload, context, error)
        .then(({ conversation: id }) => notifyChatFailed({ id, locale, country }, error))
        .catch((logError) =>
          payload.logger.error({ err: logError }, 'Chat: could not store a failed answer'),
        )
    },
    onEnd: async (answer) => {
      if (answer.removedLinks.length) {
        payload.logger.warn({ removed: answer.removedLinks }, 'Chat: invented links removed')
      }
      try {
        const { conversation: id, created } = await logAnswer(payload, context, answer)
        // notifyOwner never throws and is not awaited: the visitor's stream does not wait
        if (created) void notifyNewConversation({ id, locale, country }, answerOutcome(answer))
      } catch (logError) {
        payload.logger.error({ err: logError }, 'Chat: could not store the answer')
      }
    },
  })
  return { status: 'ok', stream }
}
