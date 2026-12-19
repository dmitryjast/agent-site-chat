# Changelog

Versions follow [semantic versioning](https://semver.org); each release is a git tag (`v1.0.0`).

## 1.0.0 — 2026-12-19

First public version, as it runs on a live bilingual website.

- Knowledge: site content → chunks of up to 1000 characters with the page title, stable ids and
  hashes; incremental sync through a `ChunkStore` the host implements; re-embedding on a model
  change.
- Search: one `Retriever` interface with two implementations — keyword (BM25, English/Spanish
  stemming, built-in and site synonym groups) and vector (local transformers.js models or
  OpenAI / Cohere / Voyage embeddings, in-memory cosine); one result per page; rank fusion.
- Answer: instructions for a company chatbot (site content only, no commitments, AI
  disclosure, no personal data, contact path, opening hours), a `search` tool the model drives,
  prompt caching, link checks (`keepKnownLinks`, `resolveLink`), streaming as AI SDK UI
  messages with an allow-list, fixed replies without a model call.
- Demo data: DemoCompany, a fictional renovation company (12 pages in English and Spanish).
- Evals: retrieval (48 questions, recall@k, MRR, several variants) and answers (31 cases, code
  checks + judge, free regrade).
- Reference integration for Payload CMS 3 + Next.js: knowledge collection and hooks, routes,
  conversations in the admin, daily and monthly limits, blocking by visitor and by country,
  retention, Telegram notices for the owner, the widget.
- `check:secrets`: refuses keys and filled-in env files in anything git would commit (also in CI).
