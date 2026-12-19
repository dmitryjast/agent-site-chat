import type { CollectionConfig } from 'payload'

// Questions to the site chat and the answers it gave: one row per question.
// Hidden in the admin: the owner reads them grouped, in AI → Conversations (the Transcript
// field fetches them). Written only by the chat (src/ai/adapters/payload/chat/chatLog.ts).
//
// Rows rather than a list inside the conversation, because the server counts them:
// the chat's share of the monthly AI budget is summed from `costUsd`, and questions per
// visitor per day are counted by `ipHash`. Deleted with their conversation, or after
// AI → Chat settings → "Keep conversations (days)" by the nightly cron.

const readOnly = { readOnly: true }

export const ChatMessages: CollectionConfig = {
  slug: 'chat-messages',
  labels: { singular: 'Chat question', plural: 'Chat questions' },
  admin: { group: 'AI', useAsTitle: 'question', hidden: true },
  access: {
    create: () => false,
    read: ({ req: { user } }) => Boolean(user),
    update: () => false,
    delete: ({ req: { user } }) => Boolean(user),
  },
  fields: [
    { name: 'question', type: 'textarea', required: true, admin: readOnly },
    { name: 'answer', type: 'textarea', admin: readOnly },
    {
      name: 'sources',
      label: 'Pages linked in the answer',
      type: 'json',
      admin: readOnly,
    },
    {
      name: 'searches',
      label: 'What the chat searched for',
      type: 'json',
      admin: readOnly,
    },

    // --- sidebar ---
    {
      name: 'outcome',
      type: 'select',
      required: true,
      index: true, // the review filters by it
      options: [
        { label: 'Answered with links', value: 'answered' },
        { label: 'No page found', value: 'no-page' },
        { label: 'No search needed', value: 'no-search' },
        { label: 'Failed', value: 'failed' },
      ],
      admin: {
        position: 'sidebar',
        ...readOnly,
        description:
          '"No search needed": greetings, thanks, questions the chat declined. "Failed": the visitor saw an error.',
      },
    },
    {
      name: 'locale',
      type: 'select',
      required: true,
      options: [
        { label: 'English', value: 'en' },
        { label: 'Español', value: 'es' },
      ],
      admin: { position: 'sidebar', ...readOnly },
    },
    {
      name: 'conversation',
      type: 'relationship',
      relationTo: 'chat-conversations',
      required: true,
      index: true,
      admin: { position: 'sidebar', ...readOnly },
    },
    {
      // A keyed hash (HMAC): counts questions per visitor, the IP cannot be read back
      name: 'ipHash',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
    {
      name: 'error',
      type: 'textarea',
      admin: { position: 'sidebar', ...readOnly, condition: (data) => Boolean(data?.error) },
    },
    {
      type: 'collapsible',
      label: 'AI usage',
      admin: { position: 'sidebar', initCollapsed: true },
      fields: [
        { name: 'costUsd', label: 'Cost, USD', type: 'number', admin: readOnly },
        { name: 'model', type: 'text', admin: readOnly },
        { name: 'inputTokens', type: 'number', admin: readOnly },
        { name: 'outputTokens', type: 'number', admin: readOnly },
        { name: 'durationMs', label: 'Duration, ms', type: 'number', admin: readOnly },
        {
          name: 'removedLinks',
          label: 'Invented links removed',
          type: 'json',
          admin: readOnly,
        },
      ],
    },
  ],
}
