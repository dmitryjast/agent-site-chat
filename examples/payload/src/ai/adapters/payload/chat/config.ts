import path from 'node:path'
import {
  createApiEmbedder,
  createLocalEmbedder,
  type Embedder,
  EMBEDDINGS_PROVIDERS,
  type EmbeddingsProvider,
  LOCAL_MODELS,
  type LocalModelName,
} from 'agent-site-chat'

// How this site's chat searches, from the environment (the core never reads process.env).
//
//   CHAT_RETRIEVAL    keyword (default) | vector
//   CHAT_EMBEDDINGS   only for vector:
//                       local:<preset>    on this server via transformers.js, no API
//                                         (multilingual-minilm | multilingual-e5-small | multilingual-e5-base;
//                                         ~750 MB RAM per process — not for shared hosting)
//                       openai:<model>    hosted API, e.g. openai:text-embedding-3-small   (OPENAI_API_KEY)
//                       cohere:<model>    hosted API, e.g. cohere:embed-multilingual-v3.0  (COHERE_API_KEY)
//                       voyage:<model>    hosted API, e.g. voyage:voyage-3.5               (VOYAGE_API_KEY)
//   CHAT_EMBEDDING_DIMENSIONS   vector size, only for a hosted model not in KNOWN_DIMENSIONS
//   CHAT_MODELS_DIR   folder of downloaded local models (default .models in the project)
//
// Changing CHAT_EMBEDDINGS means a full re-index: the next sync re-embeds every chunk.
//
// This site runs keyword (decision 2026-12-17: the local model needs too much RAM for the
// account's 2 GB, and keyword search with Claude-written queries measured best anyway).

export type ChatRetrievalKind = 'keyword' | 'vector'

export type ChatSearchConfig = { retrieval: ChatRetrievalKind; embeddings: string | null }

/** process.env or a plain object in tests */
type Env = Record<string, string | undefined>

const API_KEY_ENV: Record<EmbeddingsProvider, string> = {
  openai: 'OPENAI_API_KEY',
  cohere: 'COHERE_API_KEY',
  voyage: 'VOYAGE_API_KEY',
}

export function readChatSearchConfig(env: Env = process.env): ChatSearchConfig {
  const retrieval = env.CHAT_RETRIEVAL === 'vector' ? 'vector' : 'keyword'
  if (env.CHAT_RETRIEVAL && env.CHAT_RETRIEVAL !== retrieval) {
    throw new Error(`CHAT_RETRIEVAL must be keyword or vector, got "${env.CHAT_RETRIEVAL}"`)
  }
  const embeddings = env.CHAT_EMBEDDINGS?.trim() || null
  if (retrieval === 'vector' && !embeddings) {
    throw new Error(
      'CHAT_RETRIEVAL=vector needs CHAT_EMBEDDINGS, e.g. local:multilingual-minilm or voyage:voyage-3.5',
    )
  }
  return { retrieval, embeddings }
}

let cached: { key: string; embedder: Promise<Embedder> } | null = null

/** The embedder of the vector retriever (loaded once per process), or null for keyword search */
export function getChatEmbedder(env: Env = process.env): Promise<Embedder> | null {
  const { retrieval, embeddings } = readChatSearchConfig(env)
  if (retrieval !== 'vector' || !embeddings) return null
  if (cached?.key === embeddings) return cached.embedder

  const [kind, name] = embeddings.split(':', 2)
  let embedder: Promise<Embedder>
  if (kind === 'local') {
    if (!(name in LOCAL_MODELS))
      throw new Error(`Unknown local model "${name}": ${Object.keys(LOCAL_MODELS).join(', ')}`)
    embedder = createLocalEmbedder(name as LocalModelName, {
      cacheDir: env.CHAT_MODELS_DIR || path.resolve(process.cwd(), '.models'),
    })
  } else if (EMBEDDINGS_PROVIDERS.includes(kind as EmbeddingsProvider)) {
    const provider = kind as EmbeddingsProvider
    const apiKey = env[API_KEY_ENV[provider]]
    if (!apiKey) throw new Error(`CHAT_EMBEDDINGS=${provider}:… needs ${API_KEY_ENV[provider]}`)
    const dimensions = env.CHAT_EMBEDDING_DIMENSIONS
      ? Number(env.CHAT_EMBEDDING_DIMENSIONS)
      : undefined
    embedder = Promise.resolve(createApiEmbedder({ provider, model: name, apiKey, dimensions }))
  } else {
    throw new Error(
      `CHAT_EMBEDDINGS must start with local:, ${EMBEDDINGS_PROVIDERS.join(':, ')}:, got "${embeddings}"`,
    )
  }
  cached = { key: embeddings, embedder }
  return embedder
}
