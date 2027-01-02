import { HEART_RATE_RULES } from '../domain/heartRateSummary.js'
import { SESSION_LABELS, sessionLabelCutoffs } from '../domain/trainingSummary.js'

/**
 * Copy the MCP server shows to models. Facts about how the tools and the
 * trainer behave only. Coaching rules live in the repo's `skills/` folder.
 */

/**
 * Server-wide guidance. ChatGPT reads this at startup; the first 512 characters
 * stand alone, so the pointer to the skills comes first and paths come last.
 */
/** How the AI handles an installed skill that is older than the shipped one. */
export const SKILL_UPDATE_RULE = [
  'Updating skills: only for opentrainer-* skills the rider installed, and not if they asked you to stop offering updates. Each skill states "Skill version N" under its title.',
  'If an installed opentrainer-* skill has a lower version than the one shipped here, and is not marked "(kept local rules)" for that version, call get_coaching_skill for the new text and compare it with the installed text by meaning, not word for word.',
  'Tell the rider in coaching terms what changed, and any of their own edits the new text would drop.',
  'Offer three choices: keep theirs, take the new one, or merge (their edits plus the new rules). Never replace a skill without asking.',
  'Apply the choice where you can write the skill (Claude Code: ~/.claude/skills/<name>/SKILL.md); otherwise give the text to re-upload or re-paste.',
  'If they keep theirs and you can edit it, set its line to "Skill version N (kept local rules)" with the shipped N, so you do not ask again until the next version.',
].join(' ')

export function serverInstructions(
  skillsDir: string | null,
  skills: readonly { name: string; version: string | null }[] = [],
): string {
  const lines = [
    'OpenTrainer stores and reads training data; it applies no coaching rules.',
    "For planning, reviewing, or designing workouts, follow the rider's own coaching instructions (skills, project or custom instructions); they decide the training style.",
    'OpenTrainer ships default coaching skills, opentrainer-* (rules in opentrainer-prescription), which the rider may have edited.',
    'If the rider has no coaching instructions, read the defaults with get_coaching_skill and offer to install them. Once they decline or use their own, do not offer again.',
    'Facts: ERG cannot hold zone 6-7 or 150% FTP or more.',
    'A zone number resolves to the middle of its Coggan band.',
    'list_activities carries 1 Hz samples; use get_training_summary to plan or review.',
    'check_training_week reports structural problems and a per-day digest; it does not judge the week.',
  ]
  if (skillsDir && skills.length > 0) {
    const listed = skills
      .map((skill) => (skill.version ? `${skill.name} (version ${skill.version})` : skill.name))
      .join(', ')
    lines.push(
      `Skills shipped with this install: ${listed}.`,
      `To install, copy each folder from ${skillsDir} into the client's skills folder (Claude Code: ~/.claude/skills/).`,
      SKILL_UPDATE_RULE,
    )
  }
  return lines.join(' ')
}

export const getCoachingSkillToolDescription =
  'Read an OpenTrainer coaching skill (SKILL.md text) from the files that ship with this install. Omit name to list the skills with their description, version, and folder path. These are defaults: the rider\'s own coaching instructions come first. Use it when the rider has none (offer to install the defaults from that folder), or when an installed opentrainer-* skill has a lower version (compare by meaning and let the rider keep theirs, take the new one, or merge).'

export const createWorkoutToolDescription =
  'Create a Workout. Steps are warmup, steady, recovery, cooldown, or open, each with durationSec and one target: percentFtp, zone, or targetWatts (absolute). percentFtp and zone resolve to watts from FTP when the ride starts. A zone number resolves to the middle of its Coggan band (zone 3 is ~82% FTP, zone 5 ~112%). ERG cannot hold zone 6-7 or 150% FTP or more. An open step ({type:"open", durationSec}, no target) leaves ERG for flat simulation, and the next prescribed step returns to ERG. A repeat item ({type:"repeat", count, steps}) plays its inner steps count times; repeats do not nest. After create, call create_scheduled_ride to put it on the calendar.'

export const getMmpToolDescription =
  'Get cached Mean Maximal Power (lifetime best averages for fixed durations), Estimated FTP (20 min MMP × 0.95) vs set FTP, and a stale flag. The cache refreshes when an Activity is saved; the Profile tab Recompute is a manual override. Empty when never computed. Estimated FTP is computed from whatever ride holds the 20 min best, which may be an interval session rather than a paced test.'

export const getTrainingSummaryToolDescription =
  `Read recent Activities without 1 Hz Power Profiles. Each ride has kind (easy/moderate/hard from the planned Workout, or from Z4–Z7 time on a Free Ride), Session Load, adherence, and compact Workout steps. rollup has tssSum, easySec (zones 1+2), moderateSec (zone 3), thresholdSec (zone 4), aboveSec (zones 5–7), hardSessionCount, missedCount, and lastHard.work: plannedWatts and averageWatts held on the main hard efforts (steady steps at ${SESSION_LABELS.hardSteadyPercent}% FTP or more and longer than ${SESSION_LABELS.shortHard.maxSec} s, else the short bursts; warmup steps excluded). adherence.intensityPercent appears when the rider changed Ride Intensity mid-ride (80 = asked for 80% of planned watts); targetAdherence is then scored against those lower targets, while lastHard.work still compares with the original plan. rpe is the rider's own 1-10 rating of how hard the whole ride felt (1 very easy, 5 moderate, 10 all out), also on rollup.lastHard; null means the ride was not rated. rpeNote, next to rpe in both places, is the rider's own words about the ride, such as what limited it (legs, breathing, heat); null means no note. The rider sets both in the app; no tool writes them. heartRate is null without a strap, else averageBpm, maxBpm, recordedSec (seconds with HR), reps, and drift. reps are the main efforts that were ridden: the hard ones, else the longest steady work, else an open step; each has plannedWatts, averageWatts, averageBpm, and maxBpm, and bursts when short efforts are read as one set. averageBpm is null in a rep where HR dropped out. drift compares the first and last full rep (basis reps), or the halves of one steady block of ${(HEART_RATE_RULES.settleSec + HEART_RATE_RULES.minSteadySec) / 60}+ min after its first ${HEART_RATE_RULES.settleSec / 60} min (basis halves): changeBpm, and decouplingPercent = how many percent fewer watts per heartbeat at the end. A Free Ride has no reps or drift. Use this instead of list_activities to plan or review. ${sessionLabelCutoffs()}`

export const workoutStepPercentFtpDescription = 'Percent of FTP.'

export const workoutStepZoneDescription =
  'Coggan zone 1-7. Resolves to the middle of the band. ERG cannot hold 6 or 7.'

export const checkTrainingWeekToolDescription =
  'Check Scheduled Rides and Blockers in [since, until]. violations lists structural problems only: a Scheduled Ride with no Workout, a ride that overlaps a Blocker or another ride, two Blockers that overlap, and steps ERG cannot hold (zone 6-7, 150% FTP or more). days is a per-local-day digest for the whole range, including empty days: each ride with kind, moderateBand (steady work at ' +
  `${SESSION_LABELS.moderateBand[0]}-${SESSION_LABELS.moderateBand[1]}% FTP), durationMin, planned zoneSec, untargetedSec, and window; each Blocker with kind, sport (run/gym/swim), and window. hardCount and moderateBandCount total the range. ` +
  'This tool applies no coaching rules; judge the week against the rider\'s coaching instructions using days. ' +
  `${sessionLabelCutoffs()} Skipped rides are ignored. Call after writing a week, fix violations, and call again.`
