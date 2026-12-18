# CLAUDE.md

@AGENTS.md
@STRUCTURE.md

## Claude Code specifics

- Read `AGENTS.md` and `STRUCTURE.md` (imported above) before changing code: the architecture
  rules, the folder rules and the security invariants apply to every change.
- New code goes into the folder of its stage from the first file; if no folder fits, propose
  one before writing.
- Never print `.env` or any file that may contain keys; check a key by its length or prefix only.
- Paid commands (`npm run try`, `npm run eval`): ask first, with the expected cost.
- Finish every change with `npm run check` and report the result (test count, failures).
