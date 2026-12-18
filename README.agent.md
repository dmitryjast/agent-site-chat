# agent-name

<!-- One paragraph: what the agent does, for whom, and the result it gives. -->

TypeScript · Vercel AI SDK 7 · <key techniques: tool calling, structured output, RAG…> · Vitest · evals

> **License:** source available for review only. Using, copying or modifying the code
> requires written permission — see [License](#license).

---

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Validation and safety](#validation-and-safety)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [API](#api)
- [Integration choices](#integration-choices)
- [Integrating into your application](#integrating-into-your-application)
- [What the automated tests check](#what-the-automated-tests-check)
- [Evals](#evals)
- [Cost](#cost)
- [Stack](#stack)
- [License](#license)

## What it does

<!-- The input, the output, an example. -->

## How it works

<!-- The stages of the job, in the order of the folders under src/<feature>/. A small diagram helps. -->

## Validation and safety

<!-- What the code checks instead of trusting the model: schemas, links, escaping, SSRF, limits. -->

## Project structure

Rules: [STRUCTURE.md](STRUCTURE.md).

```
agent-name/
├── src/
│   ├── index.ts                    public API
│   ├── feature/                    ← the agent
│   │   ├── part/                   one line per file
│   │   │   └── __tests__/          unit tests
│   │   └── __tests__/              tests that cross parts
│   ├── providers/                  ← models
│   │   ├── model.ts                model client by provider and key
│   │   └── pricing.ts              model list, prices, cost estimate
│   └── net/                        ← network
│       ├── safeFetch.ts            safe requests (SSRF protection)
│       └── __tests__/              unit tests
├── evals/                          ← quality of the model's answers (paid runs)
└── examples/                       ← CLI and host integrations
```

## Quick start

```bash
npm install
cp .env.example .env     # add ANTHROPIC_API_KEY
npm run check            # typecheck + unit tests + build (free)
npm run try -- <input>   # one real run (paid)
```

## API

<!-- The exports of src/index.ts with a short example each. -->

## Integration choices

<!-- Every stage that can be done more than one way: the options, measured results, memory,
     cost, and which to pick when. Example: keyword vs vector search; local vs hosted embeddings.
     Include the environment variables that switch between them. -->

| Option | When to choose | Measured | Cost / resources |
|---|---|---|---|
| | | | |

## Integrating into your application

<!-- What the host implements (storage interfaces, keys, triggers) and a reference to examples/<host>/. -->

## What the automated tests check

```bash
npm test
```

Vitest unit tests, with no network, no API keys and no database, run in CI on every push:

- **SSRF** (`src/net/__tests__/safeFetch.test.ts`): DNS and `fetch` are replaced; hosts that are
  not listed go to the **real** fetch with the real agent, so the real DNS check refuses them
  before any connection is made. Redirects to `127.0.0.1`, `169.254.169.254` and to a domain
  resolving to `10.0.0.5`; a private address on a later hop; a mixed public/private DNS answer
  (rebinding); redirect loops; encoded IPs; ports, schemes, credentials.
<!-- One bullet per test file of the agent: what it protects, in plain words. -->

Each protection was broken on purpose once, to confirm that its tests fail.

## Evals

Unit tests check the code; evals measure **the model** — how often the answer is right.

<!-- Cases, graders, how many runs, the latest scores, how to run and regrade. -->

## Cost

<!-- Tokens and dollars per run on the default model; what the prompt cache saves. -->

## Stack

<!-- Runtime, libraries, models. -->

## License

All rights reserved; source available for review only. See [LICENSE](LICENSE).
