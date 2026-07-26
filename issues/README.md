# issues/ — lab notebook

Thin, repo-local bug/feature trail for **asciiWiring**. Not Jira.

## Workflow

1. Human posts a numbered scribble list (`1. … 2. …`) in chat.
2. Agent files each item as `open/NNN-slug.md` (next free `NNN`, zero-padded).
3. Work the issue; when done, move to `closed/NNN-slug.md`, fill **Fix** + **Verify**, set `Status: closed`.
4. Update `docs/STATUS.md` / `docs/ROADMAP.md` only when product behavior or public conventions change.

**Do not** delete closed issues — they hold root-cause lore (wrong fix vs right fix).

## Numbering

- Monotonic integers: `001`, `002`, …
- Next id = max existing id in `open/` + `closed/` + 1
- Filename: `NNN-short-kebab-slug.md`
- One concern per file when practical

## Template

Copy the block in each new file (keep it short):

```markdown
# NNN — short title

- **Status:** open | closed
- **Type:** bug | enhancement
- **Opened:** YYYY-MM-DD
- **Closed:** YYYY-MM-DD   # if closed
- **Refs:** paths, example names, chat batch id if any

## Repro
## Expected
## Actual
## Fix          # closed only: root cause + key files
## Verify       # closed only: smoke / manual check
```

## Where repros live (ephemera vs durable)

| Location | Git? | Use for |
|----------|------|---------|
| `ephemera/` | **No** (gitignored) | Fast local dumps from the browser, throwaway sketches |
| `issues/fixtures/` | **Yes** | Minimal art/SoT snippets an issue needs to stay meaningful after clone |
| `examples/` | **Yes** | Shipped demos / smoke inputs (promote when generally useful) |
| Inline in the issue `.md` | **Yes** | Short ASCII “before” snippets (preferred for closed bugs) |

**Policy:**

- Keep using `ephemera/` for day-to-day captures — do not stop.
- When filing or closing an issue that points at an `ephemera/` file, **promote** what matters:
  1. Prefer a short **inline** before/after in the issue body, and/or
  2. Copy into `issues/fixtures/NNN-…` if multi-file or large, and/or
  3. Graduate to `examples/` if it becomes a normal smoke/demo case.
- Issue **Refs** should prefer `issues/fixtures/…` or `examples/…` over bare `ephemera/…`.
- Optional: leave `ephemera/…` as a local-only hint (`(local scratch)`), never as the sole evidence.

This way clones and future sessions can re-traverse closed bugs without your VM’s scratch folder.

## Agents

See root `AGENTS.md` → **Issues notebook**. New sessions: skim `issues/open/` before layout/router UI work.
