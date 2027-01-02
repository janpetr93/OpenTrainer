/** Session RPE: 1 (very easy) to 10 (all out), for the whole ride. */
export const RPE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

/** The companion refuses a longer note. */
export const RPE_NOTE_MAX_LENGTH = 500

export function rpeWord(rpe: number): string {
  if (rpe <= 1) return 'Very easy'
  if (rpe <= 3) return 'Easy'
  if (rpe <= 5) return 'Moderate'
  if (rpe <= 7) return 'Hard'
  if (rpe <= 9) return 'Very hard'
  return 'All out'
}
