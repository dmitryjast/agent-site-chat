# Payload CMS 3 + Next.js integration

The chat as it runs on a live bilingual site (Payload 3, Next.js App Router, Postgres,
next-intl), with the site-specific parts replaced by placeholders. Copy the folders into your
project (paths are relative to the project root, `@/` = `src/`), then follow the steps below.

Not compiled in this repository (it needs your Payload project and its generated
`payload-types.ts`); it imports the agent from `agent-site-chat`.

## Files

```
examples/payload/
├── messages/
│   ├── chat.en.json                       widget texts (merge the "Chat" key into messages/en.json)
│   └── chat.es.json                       the same in Spanish
└── src/
    ├── ai/adapters/payload/chat/          ← the adapter: Payload ↔ agent-site-chat
    │   ├── siteChat.ts                    the answer: settings, limits, budget, block, countries, notices. EDIT: COMPANY, TIME_ZONE
    │   ├── collectSiteContent.ts          the site's content as ContentDocs. EDIT: your collections and URLs
    │   ├── chunkStore.ts                  ChunkStore over the knowledge-chunks collection
    │   ├── syncSiteIndex.ts               collect → chunk → sync, both locales
    │   ├── config.ts                      search type and embeddings from the env (CHAT_RETRIEVAL, CHAT_EMBEDDINGS)
    │   ├── settings.ts                    reads AI → Chat settings, with defaults
    │   ├── budget.ts                      this month's spend, summed from stored questions
    │   ├── chatLog.ts                     stores questions and conversations; daily count; blocked check; clean-up
    │   └── notify.ts                      Telegram notices for the owner (no question text, ever)
    ├── app/(payload)/api/
    │   ├── chat/route.ts                  POST /api/chat: checks the input, streams the answer
    │   ├── chat/status/route.ts           GET /api/chat/status: may this visitor see the chat
    │   └── cron/chat-index/route.ts       POST /api/cron/chat-index: nightly sync, clean-up, GeoIP refresh
    ├── collections/
    │   ├── KnowledgeChunks.ts             the chat's knowledge (read-only in the admin)
    │   ├── ChatConversations.ts           conversations as a chat; outcome; country; "Block this visitor"
    │   └── ChatMessages.ts                one row per question (hidden): text, links, searches, cost
    ├── globals/ChatSettings.ts            AI → Chat settings: on/off, model, budget, limits, retention, countries
    ├── hooks/syncChatIndex.ts             afterChange/afterDelete hook for content collections (debounced 3 s)
    ├── lib/
    │   ├── clientIp.ts                    the visitor's IP behind the proxy; HMAC with PAYLOAD_SECRET
    │   ├── telegram.ts                    sends to the owner's chat: IPv4, retries, never throws
    │   └── geoip/                         IP → country from a local DB-IP Lite file (countries.ts, lookup.ts)
    └── components/
        ├── chat/ChatWidget.tsx            launcher with the "online" light; asks /api/chat/status first
        ├── chat/ChatPanel.tsx             the window: useChat, suggestions, stop/retry, AI disclosure
        ├── chat/ChatText.tsx              the answer's Markdown subset → React (links through resolveLink)
        ├── chat/parseChatText.ts          the parser for it (bold, lists, links; no HTML)
        ├── chat/Chat.module.scss          styles (CSS variables of the host site)
        └── admin/ChatTranscript.tsx       a conversation in the admin, read as a chat
```

## Steps

1. **Install**: `npm install agent-site-chat ai @ai-sdk/react maxmind` (plus
   `@huggingface/transformers` only for local embeddings).
2. **Register** in `payload.config.ts`: `collections: [..., KnowledgeChunks, ChatConversations,
   ChatMessages]`, `globals: [..., ChatSettings]`.
3. **Hook your content**: add `syncChatIndex` to `afterChange` and `afterDelete` of every
   collection (and global) the chat should know.
4. **Edit the two marked files**: `collectSiteContent.ts` (your collections and URLs — only
   published records and public fields) and `COMPANY` / `TIME_ZONE` in `siteChat.ts`.
5. **Widget**: in the locale layout, render it only when the chat is on —
   ```tsx
   const chat = await loadChatSettings(payload)
   {chat.enabled && <ChatWidget />}            // or <ChatWidget whatsappUrl="…" />
   ```
   If pages are cached, revalidate them when `chat-settings` is saved. `ChatPanel` uses
   next-intl's `Link` from `@/i18n/navigation`; merge `messages/chat.*.json` into your messages.
6. **Migration**: `npx payload migrate:create chat` → review → `npx payload migrate`. Payload's
   `defaultValue` applies only to new documents: if `chat-settings` already exists, fill
   `blocked_countries` in the migration (an `INSERT` of the default list).
7. **Environment** (server only, never in the repository):

   | Variable | Needed | What |
   |---|---|---|
   | `ANTHROPIC_API_KEY` | yes | the model (a separate key with a monthly spending limit) |
   | `OPENAI_API_KEY` | only for OpenAI models / embeddings | |
   | `PAYLOAD_SECRET` | already set | also keys the IP hash |
   | `CRON_SECRET` | yes | the Bearer secret of the cron route (`openssl rand -hex 32`) |
   | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | optional | owner notices; without them they go to the log |
   | `NEXT_PUBLIC_SERVER_URL` | for notices | admin links in Telegram |
   | `CHAT_RETRIEVAL` | optional | `keyword` (default) or `vector` |
   | `CHAT_EMBEDDINGS` | with `vector` | e.g. `local:multilingual-minilm`, `voyage:voyage-3.5` |
   | `CHAT_MODELS_DIR` | optional | where local models are downloaded (default `.models`) |
   | `CHAT_INDEX_ON_SAVE` | optional | `off` to disable the sync on save (scripts, bulk imports) |
   | `GEOIP_FILE` | optional | where the country database is kept (default `data/geoip/country.mmdb`) |

   With local embeddings, add `serverExternalPackages: ['@huggingface/transformers',
   'onnxruntime-node']` to `next.config` so they are never bundled.

## Launch

1. Deploy (the migration runs). The chat is **off** by default.
2. **First fill** of the knowledge — the same request the cron makes, once, by hand:
   ```bash
   curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://example.com/api/cron/chat-index
   ```
   It answers `202 {"started":true}` and works after the response; check
   **Knowledge chunks** in the admin a minute later.
3. **Nightly cron** (e.g. `0 4 * * *`): the same request. Keep the header in a file only your
   user can read, so the secret is not in the crontab or the process list:
   ```bash
   printf 'Authorization: Bearer %s\n' "<secret>" > ~/.chat-cron-header && chmod 600 ~/.chat-cron-header
   # crontab:
   0 4 * * * curl -fsS -X POST -H @$HOME/.chat-cron-header https://example.com/api/cron/chat-index > /dev/null
   ```
   It syncs the knowledge, deletes conversations past the retention days, and refreshes the
   country database monthly.
4. Publish the legal texts (see the main README's checklist), then switch the chat on in
   **AI → Chat settings**.

## Country database

`lib/geoip/` downloads DB-IP's free **IP to Country Lite** database (db-ip.com, CC BY 4.0 —
attribution required, e.g. in the privacy policy) into `data/geoip/` on first use and refreshes
it monthly. The IP never leaves the server. Keep `data/` out of git and out of deploy syncs that
delete unknown files (e.g. `rsync --exclude '/data/'`). An unknown country lets the visitor in.
