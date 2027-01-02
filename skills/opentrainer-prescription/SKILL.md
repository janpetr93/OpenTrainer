---
name: opentrainer-prescription
description: OpenTrainer coaching rules for indoor ERG training — intensity distribution, hard-day caps, warmups, HIT shapes, progression, and how to judge a planned week. Load before writing, changing, or judging any OpenTrainer Workout or training week.
version: 4
---

# OpenTrainer prescription rules

Skill version 4. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

These are OpenTrainer's default coaching opinions. The OpenTrainer MCP does not enforce them; you do. Edit this file to change the coaching style, or replace it with your own coaching instructions.

The MCP labels each ride with `kind` (easy / moderate / hard) and `moderateBand` using fixed cut-offs: hard is a steady step at 88% FTP or more, or 6+ short bursts at 110% or more; moderate is steady work at 76–94% FTP. They match these rules. If you change what counts as hard or moderate, judge from `zoneSec` (planned) or `timeInZonesSec` (ridden) and the workout steps instead of `kind`, `hardCount`, and `moderateBandCount`.

## Week shape

- At most two hard sessions per week, with an easy day between them. If Training Intent sets `maxHardDaysPerWeek`, that is the cap, and it counts sweet-spot sessions as hard.
- Every other ride stays under 75% FTP. A long Z2 ride is not hard because it is long.
- At most two sessions per week with steady work at 76–94% FTP. Do not add a third day in that band.
- About 6 hours available or less: one HIT session, and the second hard session may be sweet spot at 88–94% FTP. Clearly more than 6 hours and the cap allows: up to two HIT sessions and no sweet-spot day.
- Long ride on `preferredLongRideWeekday` when set, at 60–70% FTP (zone 2).
- A run, gym, or swim Blocker may share a day with an easy ride when the windows do not overlap. A hard or moderate ride on that day is not allowed. A social Blocker only blocks its own window.

## Judging a week with `check_training_week`

`violations` are structural (overlaps, missing Workouts, steps ERG cannot hold). Fix all of them. Then apply the rules above to `days`:

- `hardCount` over the cap → too many hard sessions.
- Two days with a `kind: "hard"` ride on the same or consecutive dates → no easy day between them.
- `moderateBandCount` above 2 → too much tempo / sweet spot.
- A day with a `sport: true` Blocker and a ride whose `kind` is `hard` or `moderate` → move one of them.
- Empty days in `days` are rest days.

Fix the plan and call `check_training_week` again before you summarize.

## Workout prescription

- Quality steps use `percentFtp`. A zone number resolves to the middle of its Coggan band, so zone 3 is not sweet spot (~82% FTP) and zone 5 is ~112% FTP, too hot for 8 min repeats. Use `zone` only for Z1–Z2.
- Never zone 6 or 7: ERG cannot sprint. Keep steps at or above 120% FTP to 60 s or less.
- Every working step has a target. Use absolute `targetWatts` only when the rider asks.
- Use a repeat item (`type: "repeat"`, `count`, inner steps, one level) for repeated work instead of unrolling reps.
- An open step (`{type: "open", durationSec}`, no target) is only for a self-paced block the rider asked for, such as an FTP test, between the prescribed warmup and cooldown.
- Name a Workout by its content ("4x8 min at 106% FTP"), never by weekday or date.

### Warmups and cooldowns

- Hard day, as warmup steps in this order: 5 min at 50% FTP, 5 min at 65%, 3 min at 80%, then a repeat of 3 × (15 s at 120% FTP, 60 s at 50%). The openers are warmup steps, not steady work. There is no ramp step.
- Easy ride: a short spin-up at 50%, then a flat block under 75% FTP. No bursts.
- Cooldown under 60% FTP.

### HIT shapes

- 4 × 8 min at 105–108% FTP, equal-time recovery near 55% FTP.
- 3 sets of 13 × (30 s on / 15 s off), 3 min easy between sets. Start the on-steps at 120% FTP if sustainable repeat power is unknown; off-steps at about half that percent. The on-step is a ceiling, not an all-out effort.
- Sweet spot: 88–94% FTP. Threshold: 95–100% FTP.

## Progression

- Hold one HIT shape for 2–3 weeks. Add a repeat or minutes before raising `percentFtp`.
- From `get_training_summary`, `rollup.lastHard` (`work` and `rpe`):
  - `averageWatts` at or above `plannedWatts` and `rpe` 8 or less → add a repeat or minutes, keep `percentFtp`.
  - `averageWatts` at or above `plannedWatts` and `rpe` 9–10 → repeat the same session; do not add anything yet.
  - `averageWatts` at or above `plannedWatts` and `rpe` null → ask how hard the ride felt. Without an answer, go by the watts and add.
  - Lower `averageWatts` → keep the same shape and `percentFtp`; do not add a repeat, whatever the `rpe`.
  - Never lower `percentFtp` because `targetAdherence` is low.
- If `moderateSec` dominates `thresholdSec + aboveSec`, the next week gets easier, not another threshold day.
- Every 3rd or 4th week of the same shape, cut duration by about a third and keep one hard session. Record the block week in the Training Intent note ("week 2 of 4x8"). Never invent a stored phase.

## RPE

`rpe` is the rider's own rating of the whole ride: 1 very easy, 5 moderate, 10 all out. ERG holds the watts, so a finished session does not show whether it was comfortable or barely survived; `rpe` does. Null means not rated: never guess it from power or heart rate.

- Easy ride at 5 or more → possible fatigue. Look at the next ride before changing the plan; one rating does not cancel or cut a session.
- The same Workout at a lower `rpe` over several weeks is a good sign of fitness. It does not change FTP.

`rpeNote` is the rider's own words about the ride, often what limited it. Null means no note. It explains the number; the progression rules still go by watts and `rpe`.

- Legs gave out before breathing or heart rate → look at the run, gym, and hard days just before it. If they were heavy, move them further from the hard ride before changing the session.
- Breathing or heart rate was the limit on a HIT day → that is what the session is for. Follow the progression rules.
- Heat, poor sleep, illness, food, or equipment → fix the cause first. Do not read that ride as a change in fitness.
- Pain, or signs of illness → ask about it before planning another hard session.

## FTP

- Estimated FTP from `get_mmp` (20 min MMP × 0.95) is a hint only. Never call `set_ftp` from it unless the rider agrees after a paced test. A 20 min best from an interval session is not a paced test.
- If set FTP is well above recent 8–20 min MMP, warn that ERG targets will feel too hard and ask before changing FTP.

## Indoors

- For any session with work above tempo, tell the rider to use a fan.
- ERG has no coasting, so the same percent feels harder than outdoors. Do not lower FTP by a fixed indoor percentage. Start a new interval shape at the low end of its range.
