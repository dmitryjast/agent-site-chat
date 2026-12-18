# agent-template

Starter template for TypeScript AI agents. Every agent in this account starts here, so they share
one layout, one set of rules and the same tested building blocks.

TypeScript · Vercel AI SDK 7 · Vitest · tsup · GitHub Actions

> **License:** source available for review only. Using, copying or modifying the code
> requires written permission — see [License](#license).

---

## What is inside

- **Folder rules** — [STRUCTURE.md](STRUCTURE.md): folders by stage of the agent's job from the
  first file, shared code next to the features, one public entry, core separate from the host
  application, tests next to the code they check.
- **Rules for coding agents** — [AGENTS.md](AGENTS.md) (any tool) and [CLAUDE.md](CLAUDE.md)
  (Claude Code, imports both rule files): commands, architecture, security invariants, tests
  and evals, style, releases; paid commands only with approval.
- **Working shared code, with tests**
  - `src/providers/` — a model client for Anthropic or OpenAI through the Vercel AI SDK, the model
    list with prices, and a cost estimate per run.
  - `src/net/` — `safeFetch`, SSRF protection for every address that comes from outside.
- **A README skeleton** for the new agent — [README.agent.md](README.agent.md), with the sections
  every agent documents: how it works, validation and safety, integration choices, what the
  automated tests check, evals, cost.
- **Tooling** — strict TypeScript, Vitest, tsup (ESM + types), CI on every push, a view-only
  license, `.gitignore` and `.env.example` that keep keys out of git.

## Layout

```
agent-template/
├── STRUCTURE.md            folder rules
├── AGENTS.md / CLAUDE.md   rules for coding agents
├── TEMPLATE.md             how to start a new agent from this template
├── README.agent.md         README skeleton for the new agent
├── src/
│   ├── index.ts            public API
│   ├── feature/part/       renamed to the agent's job and its first stage
│   ├── providers/          models and prices
│   └── net/                SSRF-safe fetch (+ tests)
├── evals/fixtures/         recorded inputs for evals
└── examples/               cli/ and host integrations
```

## Start a new agent

Follow [TEMPLATE.md](TEMPLATE.md): copy, name, shape the folders, drop what is not used, check,
publish.

```bash
npm install
npm run check    # typecheck + unit tests + build, no network and no API keys
```

## What the automated tests check

- **SSRF** (`src/net/__tests__/safeFetch.test.ts`): DNS and `fetch` are replaced; hosts that are
  not listed go to the **real** fetch with the real agent, so the real DNS check refuses them
  before any connection is made. Redirects to `127.0.0.1`, `169.254.169.254` and to a domain
  resolving to `10.0.0.5`; a private address on a later hop; a mixed public/private DNS answer
  (rebinding); redirect loops; encoded IPs; ports, schemes, credentials.

Each protection was broken on purpose once, to confirm that its tests fail.

## Agents built from it

- [agent-site-audit](https://github.com/dmitryjast/agent-site-audit) — audits a small-business website and writes a
  plain-language report.

## License

All rights reserved; source available for review only. See [LICENSE](LICENSE).
