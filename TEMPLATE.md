# Starting a new agent from this template

This file is for the template only: delete it in the new repository.

1. **Copy** without installed or built files:
   ```bash
   cd ~/Documents/Projects/Resources/agents
   rsync -a --exclude node_modules --exclude dist agent-template/ agent-<task>/
   ```
2. **Name it.** Replace the template's `README.md` with the agent's: `mv README.agent.md README.md`.
   Replace `agent-name` everywhere (`grep -rn "agent-name" .`), the description in
   `package.json`, and the `<…>` placeholders and `<!-- -->` notes in `README.md` and `AGENTS.md`.
3. **Shape the folders** by [STRUCTURE.md](STRUCTURE.md): rename `src/feature/` to the agent's
   job and `part/` to its first stage; add a folder per stage as it appears.
4. **Drop what is not used**: `src/net/` if the agent never fetches an address from outside
   (and `undici` from `package.json`); `@ai-sdk/openai` if only Anthropic models are used.
5. **Git**: `git init -b main`, then set the author to the GitHub noreply address
   (`git config user.email <id>+<login>@users.noreply.github.com`) before the first commit.
6. **Check**: `npm install && npm run check`.
7. **Before publishing**: README sections filled (tests and integration choices included),
   `LICENSE` unchanged, no personal email, phone, client names or keys anywhere
   (`grep -rniE "@gmail|password|sk-ant" .`), repository topics `ai-agent`, `llm`, `typescript`.

Keeping the template current: when a rule changes in a real agent, update the template's
`STRUCTURE.md` / `AGENTS.md` too, and the shared code (`providers/`, `net/`) when it is fixed.
