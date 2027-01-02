---
date: 2027-01-01
status: active
---

# Session RPE

## Context

ERG holds the planned watts, so almost every finished **Workout** has `lastHard.work.averageWatts` at or above `plannedWatts`. The progression rule read that as "add a repeat", whether the session was comfortable or barely survived. Heart rate helps only with a strap, and heat and poor sleep move it.

## Decision

- An **Activity** has an optional `rpe`: a whole number from 1 to 10 for the whole ride, or null.
- The rider taps it on the Ride tab once the **Activity** is saved, or later in History or on the **Training Calendar**. It is optional, and can be changed or cleared.
- It is set by its own request (`PUT /api/activities/:id/rpe`) after the save, so the ride is on disk before the rider is asked anything. Activities saved before this have no `rpe` and need no backfill.
- An optional note (`rpeNote`, free text up to 500 characters) sits next to the number, for what the number cannot say: "legs were the limiter, not heart". Number and note are set through the same request and do not depend on each other. A number saves on tap; the note has a Save button, and a tap on a number takes an unsaved note with it. *(Added 2027-01-02.)*
- `get_training_summary` returns `rpe` and `rpeNote` on each ride and on `rollup.lastHard`. Null means not given; nothing fills it in.
- The coaching rules are in `skills/opentrainer-prescription` (version 3): watts held at RPE 8 or less adds work, at 9–10 repeats the session. An easy ride at 5 or more is a reason to look at the next ride, not to change the plan. Since version 4 the note explains the number but does not replace the watts and RPE rules.

## Alternatives considered

- **RPE per interval** — a distraction during the effort. One number covers most of the value.
- **RPE × minutes as a load score** — a second load number beside TSS.
- **RPE as a Workout target** — ERG needs watts.
- **An MCP tool that writes `rpe`** — the rating should be the rider's own tap, not a model's reading of the chat. Can be added if rides often stay unrated.
- **Fixed choices for the limiter (legs / breathing / heat)** — quicker to tap, but the reader is an AI that handles free text, and a list misses the unusual case.
- **Strava and FIT export** — left out for now.

## Consequences

- `opentrainer-prescription` and `opentrainer-review` are version 3, and version 4 with the note. Installed copies are offered the update.
- An interrupted ride that is saved on the next Start or load is not offered for rating on the Ride tab; it can be rated in History.
- The note is personal text. It stays in the **Local Store** and goes out only through the MCP reads.
