import type { EmbedKind, Embedder } from '../search/vectors'

// Embeddings computed on this machine with transformers.js (ONNX Runtime): no API, no key,
// nothing leaves the server. The model files are downloaded once from Hugging Face into
// `cacheDir` and read from disk afterwards.
//
// All presets understand English and Spanish. dtype q8 = 8-bit weights: about 4× smaller
// and faster than the full model, with a small loss in quality.

export const LOCAL_MODELS = {
  'multilingual-e5-small': {
    id: 'Xenova/multilingual-e5-small',
    dimensions: 384,
    // e5 models were trained with these prefixes and expect them
    prefix: { query: 'query: ', document: 'passage: ' },
    note: '118M params, reads up to 512 tokens',
  },
  'multilingual-e5-base': {
    id: 'Xenova/multilingual-e5-base',
    dimensions: 768,
    prefix: { query: 'query: ', document: 'passage: ' },
    note: '278M params, reads up to 512 tokens',
  },
  'multilingual-minilm': {
    id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
    dimensions: 384,
    prefix: { query: '', document: '' },
    note: '118M params, reads only the first 128 tokens of a chunk',
  },
} as const

export type LocalModelName = keyof typeof LOCAL_MODELS

export type LocalEmbedderOptions = {
  /** Folder for the downloaded model files (kept out of git) */
  cacheDir: string
  /** Read only from cacheDir, never download (production) */
  offline?: boolean
  /** Texts per model call: bigger is faster, uses more memory */
  batchSize?: number
}

export async function createLocalEmbedder(
  name: LocalModelName,
  { cacheDir, offline = false, batchSize = 16 }: LocalEmbedderOptions,
): Promise<Embedder> {
  const preset = LOCAL_MODELS[name]
  // Loaded on demand: the ONNX runtime is heavy and only the chat needs it
  const { pipeline } = await import('@huggingface/transformers')
  const extractor = await pipeline('feature-extraction', preset.id, {
    dtype: 'q8',
    cache_dir: cacheDir,
    local_files_only: offline,
  })

  return {
    model: `${preset.id}@q8`,
    dimensions: preset.dimensions,
    async embed(texts: string[], kind: EmbedKind) {
      const vectors: number[][] = []
      for (let start = 0; start < texts.length; start += batchSize) {
        const batch = texts
          .slice(start, start + batchSize)
          .map((text) => preset.prefix[kind] + text)
        const output = await extractor(batch, { pooling: 'mean', normalize: true })
        vectors.push(...(output.tolist() as number[][]))
      }
      return vectors
    },
  }
}
