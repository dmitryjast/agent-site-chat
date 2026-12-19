import type { CollectionConfig } from 'payload'

// Conversations with the site chat: what the owner reads. One row per conversation in the
// widget, with the whole exchange shown as a chat (the Transcript field). The questions
// themselves live in chat-messages (hidden), which also serve the limits and the budget.
// Written only by the chat (src/ai/adapters/payload/chat/chatLog.ts), never by hand.
//
// Why they are stored (the checklist from our article on website chatbots): the monthly
// review of what people ask, content gaps ("Not found" > 0: the chat searched the site
// and found nothing to link) and the costs. Deleted after AI → Chat settings →
// "Keep conversations (days)" by the nightly cron (promised in the Privacy policy).

const readOnly = { readOnly: true }

export const ChatConversations: CollectionConfig = {
  slug: 'chat-conversations',
  labels: { singular: 'Conversation', plural: 'Conversations' },
  admin: {
    group: 'AI',
    useAsTitle: 'title',
    defaultColumns: [
      'title',
      'questions',
      'notFound',
      'failed',
      'locale',
      'country',
      'lastMessageAt',
    ],
    description:
      'Conversations with the site chat. "Not found" = questions where the chat searched the site and found nothing to link: a hint for missing content. Deleted automatically after the days set in AI → Chat settings.',
  },
  defaultSort: '-lastMessageAt',
  access: {
    create: () => false,
    read: ({ req: { user } }) => Boolean(user),
    // Only the "Block this visitor" checkbox is editable; every other field is read-only
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => Boolean(user),
  },
  hooks: {
    // The conversation's questions go with it. Before, not after: a question must always
    // belong to a conversation, so the database refuses to delete one that still has some.
    beforeDelete: [
      async ({ id, req }) => {
        await req.payload.delete({
          collection: 'chat-messages',
          where: { conversation: { equals: id } },
          depth: 0,
          req,
        })
      },
    ],
  },
  fields: [
    // The first question, so the list reads like an inbox
    { name: 'title', type: 'text', required: true, admin: readOnly },
    {
      name: 'transcript',
      type: 'ui',
      admin: { components: { Field: '/components/admin/ChatTranscript#ChatTranscript' } },
    },

    // --- sidebar ---
    {
      name: 'blocked',
      label: 'Block this visitor',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        className: 'field-danger', // red in custom.scss: a block is a deliberate action
        description:
          "The chat stops answering this visitor's IP address (it says to write to the team instead). Untick to unblock. A changed IP or a VPN gets around it: the daily limit and the budget still apply.",
      },
    },
    {
      // HMAC of the IP of the conversation's first question (src/lib/clientIp.ts): what a block
      // matches. The address itself is never stored and cannot be read back.
      name: 'ipHash',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
    {
      // The widget's own id for this conversation (random, made in the browser)
      name: 'widgetId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { hidden: true },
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
      // From the IP of the first question (src/lib/geoip); the address itself is not stored
      name: 'country',
      type: 'text',
      admin: {
        position: 'sidebar',
        description: 'From the IP address. Empty = unknown.',
        ...readOnly,
      },
    },
    {
      name: 'lastMessageAt',
      label: 'Last question',
      type: 'date',
      required: true,
      index: true, // the list is sorted by it; old conversations are deleted by it
      admin: { position: 'sidebar', ...readOnly, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'questions',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', ...readOnly },
    },
    {
      name: 'notFound',
      label: 'Not found',
      type: 'number',
      defaultValue: 0,
      index: true, // filter "Not found > 0" for the content review
      admin: {
        position: 'sidebar',
        ...readOnly,
        description: 'Questions where the chat searched the site and found nothing to link.',
      },
    },
    {
      name: 'failed',
      type: 'number',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        ...readOnly,
        description: 'Answers where the visitor saw an error.',
      },
    },
    {
      name: 'costUsd',
      label: 'Cost, USD',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', ...readOnly },
    },
  ],
}
