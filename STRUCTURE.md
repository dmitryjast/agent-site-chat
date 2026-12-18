# Structure

How every agent repository is laid out, and why. The same rules apply when an agent lives
inside a host application (`src/ai/core/<feature>/` there instead of `src/<feature>/` here).

## The tree

```
src/
  index.ts                  public API: the host imports only from here
  <feature>/                the agent's job, one word: audit, chat, writer…
    <part>/                 one stage of the job: knowledge, search, embeddings, tools…
      <name>.ts             one main function or interface per file, named after it
      __tests__/            unit tests of this part
    <name>.ts               the step that ties the parts together (runAudit.ts, answer.ts)
    __tests__/              tests that cross parts
  providers/                shared: model factory and the model/price table
  net/                      shared: safeFetch for every URL that comes from outside
evals/                      quality of the model's answers (paid runs, not in CI)
  cases.ts                  what each case expects
  graders.ts                checks written in code
  run.ts                    run the cases N times, save reports and scores
  regrade.ts                re-check saved results for free
  fixtures/                 recorded inputs, public data only
  results/                  local run results (git-ignored)
examples/
  cli/                      run the agent once from the terminal
  <host>/                   reference integration, e.g. payload/ (Payload CMS + Next.js)
```

## Rules

1. **Folders by stage, from the first file.** Inside a feature, every stage of the job gets its
   own folder as soon as it exists, even with a single file in it. The folder names say what
   the agent does: `knowledge/ → search/ → answer`. Never group by file type: no `utils/`,
   `helpers/`, `types/`, `constants/`.
2. **Shared code sits next to the features, not inside one.** Models (`providers/`) and the
   safe network layer (`net/`) are used by every agent; a second feature in the same repository
   uses them as they are.
3. **One entry point.** `src/index.ts` lists the public API explicitly (no `export *`). The host
   application imports only from it. Evals, examples and scripts may import a part directly
   to measure it on its own.
4. **Core and host are separate.** Nothing in `src/` reads `process.env` or imports a framework
   or a database client. Keys, limits and storage are passed in as config or as small
   interfaces (`ChunkStore`, `VectorStore`); the host implements them in its adapter
   (`examples/<host>/` here, `src/ai/adapters/<host>/<feature>/` in the host application).
5. **Interfaces where there is a choice.** When a stage can be done in more than one way
   (keyword or vector search, local or hosted embeddings, Anthropic or OpenAI), the code has
   one interface and an implementation per way, and the README says how to choose.
6. **Tests live with the code they check.** A test of one part goes into that part's
   `__tests__/`; a test that crosses parts goes one level up. Unit tests never use the network,
   API keys or a database: models are mocked (`ai/test`), DNS and fetch are replaced.
7. **Tests check code, evals measure the model.** Evals are a separate folder with their own
   commands; they are never part of `npm test` or CI because they call paid APIs.
8. **Names.** Files in camelCase named after their main export (`syncIndex.ts` exports
   `syncIndex`); folders in lower case, one word where possible.
9. **Documentation follows the tree.** The README has the same tree with one line per file, a
   "What the automated tests check" section and the integration choices; `AGENTS.md` repeats
   the layout for coding agents.

## Adding something

- A new stage of the job → a new folder under the feature, with `__tests__/`.
- A new way to do an existing stage → a new implementation of that stage's interface, in the
  same folder, plus a line in the README's integration choices.
- A second feature in the same repository → a sibling of the first under `src/`, using the
  shared `providers/` and `net/`.
