# ruleburn

Zero-dependency CLI that audits `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `.windsurfrules`, `.clinerules`, and `.github/copilot-instructions.md` for per-turn token bloat, dead file paths, missing `package.json` scripts, missing `Makefile` targets, oversized inline code blocks, duplicate directives, and conflicting rules across files.

```bash
npx -y ruleburn
```

Requires Node.js 18+. Zero runtime dependencies.

## What it catches

- **Per-turn token bloat**: estimates tokens (midpoint of `chars/4` and `words*1.33`) and monthly input cost at 100 turns/day (30 days, `$3/1M` uncached, `$0.30/1M` cached). Warns above 200 lines or 1,500 tokens per file, and above 4,000 total tokens.
- **Dead file paths**: checks backticked repo-relative paths like `` `src/old/handler.ts` `` against disk and skips URLs, placeholders (`<name>`, `path/to/`), and globs.
- **Missing scripts and targets**: checks `npm run`, `pnpm`, `yarn`, `bun run`, and `make` references against your root `package.json` and `Makefile`.
- **Duplicate directives**: flags identical bullet/rule lines pasted across multiple rule files.
- **Cross-file conflicts**: flags opposing imperative rules (for example, `use pnpm` vs `use npm`, `single quotes` vs `double quotes`, `use Tailwind` vs `avoid Tailwind`, `Vitest` vs `Jest`).
- **Oversized code blocks**: warns on fenced blocks of 25+ lines pasted directly into rule files.

## Real runs

Measured locally on Node.js with `node bin/ruleburn.mjs <dir>`:

| Target | Files | Lines | Est. tokens/turn | Errors | Warnings | Score | Runtime |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| `github-flow` (`AGENTS.md`) | 1 | 97 | 2,850 | 0 | 1 | 95/100 (A) | 6.02 ms |
| `hermes` (`HermesAgent/AGENTS.md`) | 1 | 93 | 1,339 | 7 | 0 | 30/100 (F) | 5.52 ms |
| `skills` (`Codex Router` + `linkedin-skills`) | 4 | 2,259 | 32,470 | 10 | 67 | 0/100 (F) | 43.15 ms |

The `skills` workspace had a single 1,989-line `AGENTS.md` costing ~29,693 tokens per turn (~$292/mo uncached or ~$29/mo cached at 100 turns/day).

## Sample output

```text
ruleburn 0.1.0  /Users/admin/Documents/GitHub/skills

Score: 0/100 (F)   Files: 4   Est. tokens/turn: 32,470   Errors: 10   Warnings: 67   43.15ms
Est. input cost at 100 turns/day (30d): $292.23 uncached / $29.22 cached ($3/$0.30 per 1M)

File                       Lines  Tokens  Issues
Codex Router/AGENTS.md      1989   29693       3
Codex Router/CLAUDE.md        11     118       0
linkedin-skills/AGENTS.md    130    1337       4
linkedin-skills/CLAUDE.md    129    1322       4
```

## Usage

```bash
# Scan current directory
npx -y ruleburn

# Scan another directory
npx -y ruleburn ./my-repo

# Fail CI on errors or score below threshold
npx -y ruleburn --ci --min-score 80

# Custom total token budget
npx -y ruleburn --max-tokens 2500

# Machine-readable JSON output
npx -y ruleburn --json
```

## Test

```bash
npm test
```

8/8 tests pass via `node --test` (110.8 ms on Apple M4).

## License

MIT
