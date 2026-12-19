// Public API of agent-site-chat: the host application imports only from here.
// The chat's parts (src/chat/):
//   knowledge/   site content → chunks, and keeping the stored chunks in sync
//   search/      finding the right chunks: BM25 keyword search, vectors, the Retriever both share
//   embeddings/  models that turn text into vectors: local (transformers.js) or a hosted API
//   answer/      the answer: a model with a search tool, the rules for a site chatbot, link checks, streaming
// Evals and examples may import a part's file directly to measure it on its own.

export { answerChat } from './chat/answer/answerChat'
export { buildChatInstructions, MAX_SEARCHES, type ChatSite } from './chat/answer/instructions'
export { keepKnownLinks, linkedSources, resolveLink, type ChatSource } from './chat/answer/links'
export {
  prepareChat,
  type ChatAnswer,
  type ChatAnswerInput,
  type ChatConfig,
  type ChatMessage,
} from './chat/answer/session'
export {
  streamChat,
  streamFixedReply,
  type ChatUIMessage,
  type StreamChatOptions,
} from './chat/answer/streamChat'

export {
  chunkDocument,
  DEFAULT_MAX_CHARS,
  estimateTokens,
  flattenMessages,
  hashText,
  localePath,
  type ChatLocale,
  type Chunk,
  type ContentDoc,
} from './chat/knowledge/content'
export {
  planSync,
  syncIndex,
  type ChunkRecord,
  type ChunkStore,
  type StoredChunkMeta,
  type SyncOptions,
  type SyncResult,
} from './chat/knowledge/syncIndex'

export type { SearchHit } from './chat/search/bm25'
export {
  createKeywordRetriever,
  createVectorRetriever,
  DEFAULT_TOP_K,
  type KeywordRetrieverOptions,
  type RetrievalResult,
  type Retriever,
  type VectorRetrieverOptions,
  type WriteQueries,
} from './chat/search/retriever'
export { writeSearchQueries, type SearchQueriesConfig } from './chat/search/searchQueries'
export type { SynonymGroups } from './chat/search/synonyms'
export {
  createMemoryVectorStore,
  type EmbedKind,
  type Embedder,
  type StoredVector,
  type VectorStore,
} from './chat/search/vectors'

export {
  createApiEmbedder,
  EMBEDDINGS_PROVIDERS,
  KNOWN_DIMENSIONS,
  type ApiEmbedderConfig,
  type EmbeddingsProvider,
} from './chat/embeddings/apiEmbedder'
export {
  createLocalEmbedder,
  LOCAL_MODELS,
  type LocalEmbedderOptions,
  type LocalModelName,
} from './chat/embeddings/localEmbedder'

// Models (shared)
export { getModel } from './providers/model'
export type { AiConfig, AiProvider } from './providers/model'
export { AI_MODELS, DEFAULT_MODEL, findModel, estimateCostUsd } from './providers/pricing'
export type { AiModel, AiModelId } from './providers/pricing'
