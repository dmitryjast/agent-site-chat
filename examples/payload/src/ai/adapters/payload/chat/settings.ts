import type { Payload } from 'payload'
import { DEFAULT_MODEL } from 'agent-site-chat'
import { DEFAULT_BLOCKED_COUNTRIES } from '@/lib/geoip/countries'
import type { ChatSetting } from '@/payload-types'

// AI → Chat settings (src/globals/ChatSettings.ts). Pure functions over the saved values, so
// the site layout can check the switch on every page without loading the chat itself.
// Defaults match the field defaults.

export type ChatSettings = {
  enabled: boolean
  model: string
  dailyLimitPerVisitor: number
  keepDays: number
  monthlyBudgetUsd: number
  blockedCountries: string[]
}

export function readChatSettings(saved: Partial<ChatSetting> | null | undefined): ChatSettings {
  const monthlyBudgetUsd = saved?.monthlyBudgetUsd ?? 5
  return {
    // Off by default, and off while the monthly budget is 0
    enabled: Boolean(saved?.enabled) && monthlyBudgetUsd > 0,
    model: saved?.model ?? DEFAULT_MODEL,
    dailyLimitPerVisitor: saved?.dailyLimitPerVisitor ?? 30,
    keepDays: saved?.keepDays ?? 90,
    monthlyBudgetUsd,
    // An emptied list stays empty: the owner decided so
    blockedCountries: saved?.blockedCountries ?? [...DEFAULT_BLOCKED_COUNTRIES],
  }
}

/** The settings, read fresh (every chat request, the cron, the layout) */
export async function loadChatSettings(payload: Payload): Promise<ChatSettings> {
  return readChatSettings(await payload.findGlobal({ slug: 'chat-settings', depth: 0 }))
}
