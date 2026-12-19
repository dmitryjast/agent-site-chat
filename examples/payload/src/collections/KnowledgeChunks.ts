import type { CollectionConfig } from 'payload'

// What the site chat knows: the site's published content cut into chunks (src/ai/core/chat).
// Written only by the index sync (src/ai/adapters/payload/chat/syncSiteIndex.ts) after content
// is saved, from the nightly cron or by hand — never edited here: change the content itself.
// Visible in the admin so the owner can always see exactly what the chat may answer from.

const readOnly = { readOnly: true }

export const KnowledgeChunks: CollectionConfig = {
  slug: 'knowledge-chunks',
  admin: {
    group: 'AI',
    useAsTitle: 'title',
    defaultColumns: ['title', 'url', 'locale', 'updatedAt'],
    description:
      'What the site chat answers from: published content cut into pieces. Updated automatically when content is saved; edit the content, not these rows.',
  },
  access: {
    create: () => false,
    read: ({ req: { user } }) => Boolean(user),
    update: () => false,
    delete: () => false,
  },
  fields: [
    // Stable id from the core: <collection>:<record id>:<locale>:<n>
    { name: 'chunkId', type: 'text', required: true, unique: true, index: true, admin: readOnly },
    {
      name: 'locale',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'English', value: 'en' },
        { label: 'Español', value: 'es' },
      ],
      admin: readOnly,
    },
    { name: 'title', type: 'text', required: true, admin: readOnly },
    { name: 'url', type: 'text', required: true, admin: readOnly },
    {
      type: 'row',
      fields: [
        { name: 'sourceCollection', type: 'text', required: true, admin: readOnly },
        { name: 'sourceId', type: 'text', required: true, admin: readOnly },
      ],
    },
    { name: 'text', type: 'textarea', required: true, admin: readOnly },
    // Content hash: the sync rewrites a row only when it changes
    { name: 'hash', type: 'text', required: true, admin: readOnly },
    // Only with the vector retriever: the chunk's vector and the model that made it
    // (vectors of different models are never mixed; a new model means a full re-index)
    { name: 'embedding', type: 'json', admin: { hidden: true } },
    { name: 'embeddingModel', type: 'text', admin: readOnly },
  ],
}
