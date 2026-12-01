---
name: opentrainer-review
description: Review recent OpenTrainer rides — load, time in zone, adherence, missed and skipped sessions, FTP vs MMP — and suggest what to change next week. Use when the rider asks how training went, to analyse an activity or week, or whether FTP is right.
version: 1
---

# Review recent training

Skill version 1. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

Load the `opentrainer-prescription` skill for the progression and FTP rules. Do not invent Activities.

1. `get_rider_profile` (FTP, zones, Training Intent).
2. `get_mmp`. Compare Estimated FTP with set FTP; never call `set_ftp` unless the rider agrees after a paced test.
3. `get_training_summary` (pastDays 14). Do not call `list_activities` unless the rider asks about one ride in detail; it carries 1 Hz samples. For each ride note Session Purpose, kind, Session Load (NP / IF / TSS, `timeInZonesSec`), and adherence. Distinguish Free Rides (no Workout) from planned rides.
4. The summary includes Scheduled Rides in the window. Also `list_scheduled_rides` and `list_blockers` for a few days ahead. A past planned ride without an Activity is missed. A past Blocker is not missed.
5. Use the rollup (`tssSum`, `easySec`, `moderateSec`, `thresholdSec`, `aboveSec`, `hardSessionCount`, `missedCount`) instead of summing by hand. Apply the progression rules to `lastHard.work`.
6. Propose an Intent note (block week or recovery week) and what to change next week. Ask before `set_training_intent`. Do not create Workouts or Scheduled Rides unless the rider asks; hand over to `opentrainer-plan-week` if they do.
