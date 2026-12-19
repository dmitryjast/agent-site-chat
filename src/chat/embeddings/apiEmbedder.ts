import { createCohere } from '@ai-sdk/cohere'
import { createOpenAI } from '@ai-sdk/openai'
import { createVoyage } from '@ai-sdk/voyage'
import { embedMany, type EmbeddingModel } from 'ai'
import type { EmbedKind, Embedder } from '../search/vectors'

// Embeddings from a hosted API through the AI SDK: no model on the server, ~0 RAM, but every
// question and every changed chunk is sent to the provider (a second external service next to
// the chat model, with its own key and bill). The local alternative is localEmbedder.ts.
//
// Three providers are wired; another AI SDK provider (Mistral, Google…) is one more entry below.
// Cohere and Voyage, like e5, want to know whether a text is a question or a document and
// embed them differently — that is passed on every call.

export type EmbeddingsProvider = 'openai' | 'cohere' | 'voyage'

export const EMBEDDINGS_PROVIDERS: EmbeddingsProvider[] = ['openai', 'cohere', 'voyage']

/** Vector sizes of models we know (provider defaults); any other model needs `dimensions` */
export const KNOWN_DIMENSIONS: Record<EmbeddingsProvider, Record<string, number>> = {
  openai: { 'text-embedding-3-small': 1536, 'text-embedding-3-large': 3072 },
  cohere: {
    'embed-multilingual-v3.0': 1024,
    'embed-multilingual-light-v3.0': 384,
    'embed-english-v3.0': 1024,
  },
  voyage: {
    'voyage-3.5': 1024,
    'voyage-3.5-lite': 1024,
    'voyage-3-large': 1024,
    'voyage-multilingual-2': 1024,
  },
}

export type ApiEmbedderConfig = {
  provider: EmbeddingsProvider
  model: string // e.g. 'text-embedding-3-small', 'embed-multilingual-v3.0', 'voyage-3.5'
  apiKey: string
  /** Vector length; defaults to KNOWN_DIMENSIONS. Checked against the first answer. */
  dimensions?: number
}

export function getEmbeddingModel({ provider, model, apiKey }: ApiEmbedderConfig): EmbeddingModel {
  switch (provider) {
    case 'openai':
      return createOpenAI({ apiKey }).embedding(model)
    case 'cohere':
      return createCohere({ apiKey }).embedding(model)
    case 'voyage':
      return createVoyage({ apiKey }).embedding(model)
  }
}

/** Question or document, in each provider's own words (OpenAI makes no difference) */
function providerOptions(
  provider: EmbeddingsProvider,
  kind: EmbedKind,
): Record<string, Record<string, string>> | undefined {
  switch (provider) {
    case 'cohere':
      return { cohere: { inputType: kind === 'query' ? 'search_query' : 'search_document' } }
    case 'voyage':
      return { voyage: { inputType: kind } }
    default:
      return undefined
  }
}

/** Scales a vector to length 1, so the cosine is a plain dot product (some APIs already do this) */
export function normalize(vector: number[]): number[] {
  const length = Math.hypot(...vector)
  return length ? vector.map((value) => value / length) : vector
}

export function createApiEmbedder(
  config: ApiEmbedderConfig,
  model: EmbeddingModel = getEmbeddingModel(config),
): Embedder {
  const dimensions = config.dimensions ?? KNOWN_DIMENSIONS[config.provider][config.model]
  if (!dimensions) {
    throw new Error(
      `Unknown vector size of ${config.provider}:${config.model}: pass dimensions (CHAT_EMBEDDING_DIMENSIONS)`,
    )
  }

  return {
    model: `${config.provider}:${config.model}`,
    dimensions,
    async embed(texts, kind) {
      if (texts.length === 0) return []
      // embedMany splits big batches into several requests on its own
      const { embeddings } = await embedMany({
        model,
        values: texts,
        providerOptions: providerOptions(config.provider, kind),
        maxRetries: 2,
      })
      if (embeddings[0]?.length !== dimensions) {
        throw new Error(
          `${config.provider}:${config.model} returned ${embeddings[0]?.length} numbers, expected ${dimensions}`,
        )
      }
      return embeddings.map(normalize)
    },
  }
}
