---
date: 2026-12-01
status: active
---

# Coaching moves to installable skills; the MCP stays hollow

## Context

The coaching rules exist three times in `companion/src/mcp/trainingPrompts.ts`:

- `planTrainingWeekPrompt` and `reviewTrainingPrompt` (MCP prompts; ChatGPT does not load them)
- `serverInstructions` (squeezed into the first 512 characters that ChatGPT reads at startup)
- `createWorkoutToolDescription`

Each change has to be made in all three places, and every session pays for the rules even when it only checks FTP. `check_training_week` also enforces those rules in code (hard-day cap, an easy day between hard days, at most two sessions in the 76–94% FTP band, no hard or moderate ride on a run, gym or swim day). Changing coaching style means changing the server.

People install OpenTrainer by giving the repo to their AI of choice. The coaching should go with that AI, not with the repo checkout.

## Decision

**The MCP is hollow.** It stores and reads data, validates structure, and states facts about how its tools behave. It holds no coaching opinions.

**Coaching lives in `skills/`**, one folder per workflow, using the standard `SKILL.md` format (`name`, `description`, `version` frontmatter). Names carry an `opentrainer-` prefix so they do not collide in a user-level skill folder:

- `opentrainer-prescription`: the coaching rules, written once; the other skills load it
- `opentrainer-plan-week`: the week-planning flow
- `opentrainer-review`: activity analysis, adherence, FTP vs MMP
- `opentrainer-design-workout`: a single session (warmup, HIT shapes, open step for tests)
- `opentrainer-calendar`: Blockers, reschedule, skip, delete

The shared rules are a skill rather than a loose `prescription.md`, because a skill folder copied on its own cannot rely on files outside it.

**Install flow.** `INSTALL.md` is written for the installing AI, and AGENTS.md and the README point to it. Steps: install the MCP, ask the user whether to install the coaching skills, then copy or symlink `skills/*` into that client's skill location. Prefer symlinks; when a copy is unavoidable, the skill's frontmatter carries a version and "update" means re-running the install. Before writing paths for clients other than Claude Code (`~/.claude/skills/`) into `INSTALL.md`, check them against that client's current docs.

**What stays where:**

| Kind | Example | Home |
| --- | --- | --- |
| Coaching opinion | two hard days, warmup shape, HIT progression, ~6 h split, reading `lastHard` | skills |
| Fact about the system | ERG cannot hold zone 6–7 or ≥150% FTP, an open step leaves ERG, repeats do not nest, `zone` resolves to the band midpoint, `list_activities` carries 1 Hz samples | tool descriptions |
| Structure | schema, unknown ids, ride/Blocker and Blocker/Blocker overlaps, ride with no Workout | server validation |
| User preference | Training Intent incl. `maxHardDaysPerWeek` | data (the skill reads it) |

**`check_training_week` keeps only structural violations and adds a per-day digest.**

- Violations it keeps: overlaps (ride/Blocker, ride/ride, Blocker/Blocker), a missing Workout, and steps ERG cannot execute (zone 6–7, ≥150% FTP).
- Violations that move to the skill: hard-day cap, consecutive hard days, the 76–94% band count, hard or moderate ride on a sport-Blocker day, zone 3–5 used instead of `percentFtp`, and >60 s at ≥120% FTP.
- The digest, per local day in the range (empty days included): each ride with its session kind (easy/moderate/hard, from the existing `sessionKind` / `inModerateBand` bands), planned seconds per zone, total minutes, and that day's Blockers (kind, window, label). The AI applies the skill's rules to the digest, fixes the plan, and calls the check again.

`serverInstructions` shrinks to tool facts and a pointer to the `opentrainer-*` skills. The MCP prompts `plan_training_week` and `review_training` are removed; the skills replace them. Tool descriptions keep facts only (server version 0.5.0).

## Alternatives considered

- **Skills only for agents inside this repo (AGENTS.md index, no installer)** — rejected. Coaching happens in the user's own chats, outside the checkout.
- **`check_training_week` takes the rules as parameters** — rejected. Every new rule needs new server code and a new parameter, which grows a rules engine inside the "hollow" MCP.
- **Drop `check_training_week`** — rejected. The check exists because models are unreliable at classifying workouts from step lists and summing zone time; the digest keeps that arithmetic in code.
- **Keep the doctrine in the MCP as well** — rejected. That keeps the three-copies problem, and it is the reason for this change.

## Consequences

- A client without skills (for example ChatGPT chat) gets correct tool usage and the digest but no coaching rules. It plans by its own judgement. Such a client can paste the skills into its project instructions ([INSTALL.md](../../INSTALL.md)). Serving the skills as MCP prompts/resources stays an option if that proves too manual.
- Session-kind bands (what counts as hard or moderate) stay in code as default labels (`SESSION_LABELS` in `trainingSummary.ts`). The tool descriptions state the cut-offs from those constants, and the prescription skill says to judge from zone time when a rider's style defines hard or moderate differently.
- The MCP instructions put the rider's own coaching instructions first. The `opentrainer-*` skills are defaults: offered only when the rider has no coaching instructions, and not again once declined.
- A test checks that every tool name a skill mentions exists in `server.ts`. It replaces the copy checks in `trainingPrompts.test.ts`.
- Partly supersedes [2026-10-31-planning-read-repeat-and-week-check](./2026-10-31-planning-read-repeat-and-week-check.md) (which rules the check enforces) and [2026-10-31-planning-prompt-intensity-doctrine](./2026-10-31-planning-prompt-intensity-doctrine.md) (where the doctrine lives).
