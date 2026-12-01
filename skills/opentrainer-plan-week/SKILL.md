---
name: opentrainer-plan-week
description: Plan a training week in OpenTrainer — read profile, history, and calendar, then write Workouts, Scheduled Rides, and Blockers through the OpenTrainer MCP and check the result. Use when the rider asks to plan, build, or redo a training week or block.
version: 1
---

# Plan a training week

Skill version 1. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

Load the `opentrainer-prescription` skill first and follow its rules for every Workout and for the week as a whole.

1. `get_rider_profile`. If FTP is null, ask for it and call `set_ftp`.
2. If Training Intent is null, ask once for a goal (optional horizon, note, `maxHardDaysPerWeek`, `preferredLongRideWeekday` 0=Sun…6=Sat, `constraintsNote`) and call `set_training_intent`, or continue without one if the rider declines. Never invent a goal.
3. `get_mmp`. Compare Estimated FTP with set FTP as the prescription skill describes.
4. `list_blockers` for the range you will write. A Blocker is stored time (social, run, gym, swim). Ask only about time that is not already a Blocker. Honor Intent constraints.
5. `get_training_summary` (pastDays 14). Do not use `list_activities` for planning; it carries 1 Hz samples. Use the rollup instead of summing by hand, and apply the progression rules. Read the Intent note for the block week. Then `list_scheduled_rides` for the week you will write.
6. Replacing a range: `clear_scheduled_rides` and `clear_blockers` for the same since/until, then write both back. A one-ride edit does not clear Blockers.
7. `create_workout` for each trainer day.
8. `create_scheduled_ride` for each (workoutId, startsAt ISO, purpose). Session Purpose is required here: one sentence on what the session is for, not the Training Intent. `create_blocker` for every run, gym, swim, and social mark in the plan. A planned run is a Blocker, not a Workout.
9. `check_training_week` for the week. Fix every violation, then judge `days` against the prescription rules. Fix and check again until both pass.
10. Summarize dates, Workout names, Session Purpose, `percentFtp`, and Blockers (kind, time, label). If the week advances a block, offer a one-line Intent note ("week 2 of 4x8") and ask before `set_training_intent`. Omitted fields keep their values.
