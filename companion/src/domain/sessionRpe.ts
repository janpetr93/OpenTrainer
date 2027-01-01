/** Session RPE: a whole number, 1 (very easy) to 10 (all out). */
export const SESSION_RPE_MIN = 1
export const SESSION_RPE_MAX = 10

/** Null clears the rating. Throws on anything that is not a rating. */
export function parseSessionRpe(value: unknown): number | null {
  if (value === null) return null
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < SESSION_RPE_MIN ||
    value > SESSION_RPE_MAX
  ) {
    throw new Error(
      `rpe must be a whole number from ${SESSION_RPE_MIN} to ${SESSION_RPE_MAX}, or null`,
    )
  }
  return value
}
