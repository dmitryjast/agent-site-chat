import type { GlobalConfig } from 'payload'
import { AI_MODELS, DEFAULT_MODEL } from 'agent-site-chat'
import { COUNTRY_OPTIONS, DEFAULT_BLOCKED_COUNTRIES } from '@/lib/geoip/countries'

// Chat settings in the admin (AI → Chat settings): the owner switches the chat on and off,
// picks the model and the limits without a deploy. Read by src/ai/adapters/payload/chat/settings.ts.
//
// The model select is a Postgres enum: adding a model to AI_MODELS needs a migration.
// Payload's defaultValue only applies to new documents: when adding a field to an existing
// global, fill its value in the migration (see the README, "Launch").

export const ChatSettings: GlobalConfig = {
  slug: 'chat-settings',
  label: 'Chat settings',
  admin: { group: 'AI' },
  access: { read: ({ req: { user } }) => Boolean(user), update: ({ req: { user } }) => Boolean(user) },
  fields: [
    {
      name: 'enabled',
      label: 'Chat on: show it on the site and answer questions',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'Off: the chat disappears from the site and stops answering at once. Also off while the monthly budget is 0.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'model',
          type: 'select',
          required: true,
          defaultValue: DEFAULT_MODEL,
          options: AI_MODELS.map((model) => ({ label: model.label, value: model.id })),
        },
        {
          name: 'monthlyBudgetUsd',
          label: 'Monthly budget (USD)',
          type: 'number',
          required: true,
          defaultValue: 5,
          min: 0,
          admin: {
            description:
              'Sum of the answers’ cost in a calendar month (UTC). When reached, the chat suggests writing to the team. 0 = off.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'dailyLimitPerVisitor',
          label: 'Questions per visitor per day',
          type: 'number',
          required: true,
          defaultValue: 30,
          min: 1,
          admin: {
            description: 'Counted by IP (hashed) over the last 24 hours. Past it, the chat points to the team.',
          },
        },
        {
          name: 'keepDays',
          label: 'Keep conversations (days)',
          type: 'number',
          required: true,
          defaultValue: 90,
          min: 1,
          admin: {
            description:
              'Conversations older than this (since their last message) are deleted every night. State it in the privacy policy.',
          },
        },
      ],
    },
    {
      name: 'blockedCountries',
      label: 'Blocked countries',
      type: 'select',
      hasMany: true,
      options: COUNTRY_OPTIONS,
      defaultValue: DEFAULT_BLOCKED_COUNTRIES,
      admin: {
        description:
          'Visitors from these countries do not see the chat and get no answers (country from the IP address). Default = regions not supported by the AI provider and under sanctions. A VPN gets around it. Unknown country = allowed.',
      },
    },
  ],
}
