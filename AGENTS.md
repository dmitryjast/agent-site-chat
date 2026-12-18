# AGENTS.md

Instructions for AI coding agents working in this repository. Humans: see [README.md](README.md).

## Project

`agent-name` is a TypeScript library: an AI agent that <does what, for whom>. It is a library,
not a service: no HTTP server, no database, no queue. Those live in the host application
(see `examples/`).

## Commands

```bash
npm install          # also builds dist/ (prepare)
npm run typecheck    # tsc --noEmit
npm test             # unit tests (Vitest): no network, no API keys
npm run build        # tsup → dist/ (ESM + .d.ts)
npm run check        # all three above: run before every commit

npm run try -- <input>                       # one real run — PAID, needs .env
npm run eval                                 # evals — PAID, needs .env
npm run eval:regrade -- evals/results/<file> # re-grade saved results — free
```

**Never run `npm run try` or `npm run eval` without the user's explicit approval**: they call
paid APIs. State the expected cost first.

## Layout

The rules are in [STRUCTURE.md](STRUCTURE.md): folders by stage of the job from the first file,
shared `providers/` and `net/`, one public entry `src/index.ts`, tests next to the part they check.

```
src/
  index.ts            public API
  feature/            the agent (rename to its job); one folder per stage
  providers/          model factory (AI SDK providers) and the pricing table
  net/                safeFetch: SSRF-safe HTTP for every URL that comes from outside
  **/__tests__/       unit tests next to the code they cover
evals/                cases, graders, runner (not part of the package)
examples/cli/         run the agent once from the terminal
examples/<host>/      reference integration; excluded from tsc
```

## Architecture rules

- **The core never reads `process.env`** and imports no framework (no Next, no Payload, no
  database client). Keys, limits and settings are passed in by the caller; storage is an
  interface the host implements.
- Facts are collected by code, judgements by the model. Numbers the model needs (lengths,
  counts, dates, the current time) are computed in code and passed in; never ask the model to count.
- The model writes text only. Links, URLs, prices from data, dates and markup are added or
  checked by code (e.g. drop any link the model invented).
- Public API changes go through `src/index.ts`, with README updated.

## Security invariants (do not weaken; add tests when touching them)

- Every outgoing request to an address from outside goes through `safeFetch` (`src/net/`).
  Do not call `fetch` directly on such URLs.
- Tools are bound to their context. Where the model chooses a target, it picks from a list
  (`z.enum`), never a free string.
- User input, fetched pages and tool results are untrusted data: they are wrapped in tags and
  the prompt tells the model to ignore instructions found there.
- Every string written by the model is escaped before it becomes HTML.
- Prompts are cached where the provider supports it; nothing secret goes into a prompt.

## Agent-specific rules

<!-- Replace with the rules of this agent: what it must never do, which facts come from where. -->

## Tests and evals

- Unit tests must not touch the network: mock models with `ai/test`, replace `undici` /
  `node:dns` with `vi.mock`, use fixtures. Pattern: `src/net/__tests__/safeFetch.test.ts`.
- When adding a protection, break it on purpose once and check that a test fails.
- Every test file is listed in the README section "What the automated tests check", in plain words.
- Prompt, schema or model changes: run the evals before and after (with approval) and report
  both scores. Change one thing at a time.
- A failing eval check is not automatically a model error: read the saved result first.
- Fixtures contain public data only. Never add a client's data.

## Style

- TypeScript strict, ESM, 2-space indent, single quotes, no semicolons.
- Comments and docs in English. Comments explain *why*, not what the code does.
- No personal contact data, client names or secrets anywhere in the repository (including
  fixtures, examples and commit messages). Commits use the GitHub noreply email.
- Commit messages: short, plain language, what changed for the user of the agent.
- Keep `README.md`, `CHANGELOG.md` and this file in sync with behaviour changes.

## Releases

Semantic versioning with git tags (`v1.2.0`). Hosts install a tag, not a branch:
update `version` in `package.json`, add a `CHANGELOG.md` entry, tag, push the tag.
