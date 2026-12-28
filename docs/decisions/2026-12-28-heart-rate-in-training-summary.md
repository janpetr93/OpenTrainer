---
date: 2026-12-28
status: active
---

# Heart rate in the Training Summary

## Context

Heart rate is stored on every achieved **Power Profile** sample, but the **Training Summary** left it out. A review that needed average HR, HR per rep, or drift had to call `list_activities` and work through 1 Hz samples, and each review could pick a different definition of drift.

## Decision

Each ride in `get_training_summary` gets `heartRate`: `averageBpm`, `maxBpm`, `recordedSec`, `reps`, and `drift`. It is null when no strap was recorded.

- **Reps** are the same main hard efforts as `lastHard.work`. Without hard efforts they are the steady work that takes the most time, and without steady work the **Open Step** (an FTP test). Efforts of 45 s or less with gaps of 45 s or less are read as one set, because heart rate does not follow 30 s / 15 s.
- **Drift** compares the first and last rep that were ridden at least 90%. A single steady block is split into halves after its first 5 minutes, and only when 20 minutes remain. On stored Z2 rides heart rate needed about that long to settle, so counting it would show drift that is not there.
- Drift is given in bpm and as decoupling (percent fewer watts per heartbeat). Bpm alone hides drift when the rider eases off.
- 0 bpm samples are ignored. A rep or half with heart rate for less than 80% of its seconds has no average, so a dropout cannot pass as a low heart rate.
- It is computed when the summary is read. The samples are already loaded there, older rides get it without a backfill, and the rules can change without a revision number.

## Alternatives considered

- **Store it on the Activity, like Session Load** — needs a backfill and a revision for each change of rule. Nothing outside the summary reads it yet.
- **Drift on a Free Ride** — power is not steady and there is no plan to pick a block from.
- **A verdict such as "drift above 5% is too much"** — a coaching rule. The MCP states what it measured; skills judge it.

## Consequences

- The numbers assume the ride followed the **Workout** second by second, as `lastHard.work` does.
- An over-under set reports only the watts that take the most time, also as `lastHard.work` does.
- `opentrainer-review` is version 2 and reads these fields instead of samples. Installed copies are offered the update.
