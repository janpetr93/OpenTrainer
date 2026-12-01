---
name: opentrainer-design-workout
description: Design one OpenTrainer Workout — warmup, main set, cooldown, repeats, or an FTP test with an open step — and optionally put it on the calendar. Use when the rider asks for a single session rather than a whole week.
version: 1
---

# Design one Workout

Skill version 1. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

Load the `opentrainer-prescription` skill and follow its Workout prescription, warmup, and HIT-shape rules.

1. `get_rider_profile`. FTP must be set before `percentFtp` targets resolve; ask and call `set_ftp` if it is null.
2. If the session's intensity should follow recent work, `get_training_summary` (pastDays 14) and apply the progression rules to `rollup.lastHard.work`.
3. If it will be scheduled, `list_scheduled_rides` and `list_blockers` around that date, so it does not break the week rules (hard-day cap, easy day between, no hard ride on a run/gym/swim day).
4. `create_workout`. Warmup → main set → cooldown. Use a repeat for repeated work. For an FTP test, the self-paced block is an open step between the prescribed warmup and cooldown.
5. If the rider wants it on the calendar: `create_scheduled_ride` with a one-sentence Session Purpose, then `check_training_week` for that week and judge it as the prescription skill describes.
6. Describe the session: steps, `percentFtp`, total time, and a fan reminder for work above tempo.
