/**
 * Copy the MCP server shows to models. Facts about how the tools and the
 * trainer behave only. Coaching rules live in the repo's `skills/` folder.
 */

/** Server-wide guidance. ChatGPT reads this at startup; the first 512 characters stand alone. */
export const serverInstructions = [
  'OpenTrainer stores and reads training data; it applies no coaching rules.',
  'For planning, reviewing, or designing workouts, use the opentrainer-* skills if they are installed (opentrainer-prescription holds the coaching rules).',
  'Facts: ERG cannot hold zone 6-7 or 150% FTP or more.',
  'A zone number resolves to the middle of its Coggan band.',
  'list_activities carries 1 Hz samples; use get_training_summary to plan or review.',
  'check_training_week reports structural problems and a per-day digest; it does not judge the week.',
].join(' ')

export const createWorkoutToolDescription =
  'Create a Workout. Steps are warmup, steady, recovery, cooldown, or open, each with durationSec and one target: percentFtp, zone, or targetWatts (absolute). percentFtp and zone resolve to watts from FTP when the ride starts. A zone number resolves to the middle of its Coggan band (zone 3 is ~82% FTP, zone 5 ~112%). ERG cannot hold zone 6-7 or 150% FTP or more. An open step ({type:"open", durationSec}, no target) leaves ERG for flat simulation, and the next prescribed step returns to ERG. A repeat item ({type:"repeat", count, steps}) plays its inner steps count times; repeats do not nest. After create, call create_scheduled_ride to put it on the calendar.'

export const getMmpToolDescription =
  'Get cached Mean Maximal Power (lifetime best averages for fixed durations), Estimated FTP (20 min MMP × 0.95) vs set FTP, and a stale flag. The cache refreshes when an Activity is saved; the Profile tab Recompute is a manual override. Empty when never computed. Estimated FTP is computed from whatever ride holds the 20 min best, which may be an interval session rather than a paced test.'

export const getTrainingSummaryToolDescription =
  'Read recent Activities without 1 Hz Power Profiles. Each ride has kind (easy/moderate/hard from the planned Workout, or from Z4–Z7 time on a Free Ride), Session Load, adherence, and compact Workout steps. rollup has tssSum, easySec (zones 1+2), moderateSec (zone 3), thresholdSec (zone 4), aboveSec (zones 5–7), hardSessionCount, missedCount, and lastHard.work: plannedWatts and averageWatts held on the main hard efforts (warmup bursts excluded). adherence.intensityPercent appears when the rider changed Ride Intensity mid-ride (80 = asked for 80% of planned watts); targetAdherence is then scored against those lower targets, while lastHard.work still compares with the original plan. Use this instead of list_activities to plan or review.'

export const workoutStepPercentFtpDescription = 'Percent of FTP.'

export const workoutStepZoneDescription =
  'Coggan zone 1-7. Resolves to the middle of the band. ERG cannot hold 6 or 7.'
