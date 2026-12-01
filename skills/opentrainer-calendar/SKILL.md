---
name: opentrainer-calendar
description: Change the OpenTrainer Training Calendar without replanning — move, skip, or delete Scheduled Rides and add, edit, or remove Blockers (social, run, gym, swim). Use when the rider's schedule changes ("I can't ride Thursday", "add a run on Saturday").
version: 1
---

# Edit the Training Calendar

Skill version 1. If the OpenTrainer MCP ships a higher version, compare the two and let the rider choose (see the MCP instructions).

Load the `opentrainer-prescription` skill when an edit could change the week's training shape (moving a hard ride, adding a sport Blocker).

- Read first: `list_scheduled_rides` and `list_blockers` for the affected days.
- Not riding: prefer `skip_scheduled_ride` (with a short reason) over `delete_scheduled_ride`, so the miss stays visible in review. Delete only rides the rider never meant to keep.
- Moving a ride: `reschedule_scheduled_ride`. It clears a skip back to planned. Completed rides cannot be moved or skipped.
- Other sports and social time are Blockers: `create_blocker` (kind, startsAt, `durationMin` or `allDay`, optional label), `update_blocker` (omitted fields keep their values), `delete_blocker`.
- A one-ride edit never calls `clear_blockers` or `clear_scheduled_rides`; those are for replacing a whole range.
- After any edit that moves a ride or adds a run, gym, or swim Blocker: `check_training_week` for that week. Fix violations, then judge `days` against the prescription rules. If a hard ride now sits beside another hard day or on a sport day, propose a swap before writing it.
- Confirm what changed: date, time, ride or Blocker.
