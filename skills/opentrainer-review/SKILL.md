---
name: opentrainer-review
description: Review recent OpenTrainer rides — load, time in zone, heart rate, RPE, adherence, missed and skipped sessions, FTP vs MMP — and suggest what to change next week. Use when the rider asks how training went, to analyse an activity or week, or whether FTP is right.
version: 3
---

# Review recent training

Skill version 3. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

Load the `opentrainer-prescription` skill for the progression and FTP rules. Do not invent Activities.

1. `get_rider_profile` (FTP, zones, Training Intent).
2. `get_mmp`. Compare Estimated FTP with set FTP; never call `set_ftp` unless the rider agrees after a paced test.
3. `get_training_summary` (pastDays 14). Do not call `list_activities` unless the rider asks about one ride in detail; it carries 1 Hz samples. For each ride note Session Purpose, kind, Session Load (NP / IF / TSS, `timeInZonesSec`), adherence, `heartRate`, and `rpe`. Distinguish Free Rides (no Workout) from planned rides.
4. Read `heartRate` from the summary; do not work it out from samples. It is null when no strap was recorded: say so, do not guess.
   - `reps`: watts held next to HR for each main effort. Compare with an earlier ride that had the same watts and rep length.
   - `drift`: `changeBpm` and `decouplingPercent` from the first to the last rep, or between the halves of a steady ride. Null means it could not be measured, not that there was none.
   - Heat, poor sleep, caffeine, and a loose strap also move HR. Do not change the plan on one ride's HR alone.
5. Read `rpe`, the rider's 1–10 rating of the whole ride, next to the load. Null means not rated: say so, do not guess. If the latest ride is not rated, ask how hard it felt; the rider can save the rating in History. Judge it with the RPE rules in the prescription skill.
6. The summary includes Scheduled Rides in the window. Also `list_scheduled_rides` and `list_blockers` for a few days ahead. A past planned ride without an Activity is missed. A past Blocker is not missed.
7. Use the rollup (`tssSum`, `easySec`, `moderateSec`, `thresholdSec`, `aboveSec`, `hardSessionCount`, `missedCount`) instead of summing by hand. Apply the progression rules to `lastHard`, both `work` and `rpe`.
8. Propose an Intent note (block week or recovery week) and what to change next week. Ask before `set_training_intent`. Do not create Workouts or Scheduled Rides unless the rider asks; hand over to `opentrainer-plan-week` if they do.
