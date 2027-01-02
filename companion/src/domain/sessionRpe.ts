/** Session RPE: a whole number, 1 (very easy) to 10 (all out). */
export const SESSION_RPE_MIN = 1
export const SESSION_RPE_MAX = 10
export const SESSION_RPE_NOTE_MAX_LENGTH = 500

/** What the rider changed: the number, the note, or both. Null clears a field. */
export type SessionRating = {
  rpe?: number | null
  rpeNote?: string | null
}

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

/** Null or blank text clears the note. Throws on anything that is not a note. */
export function parseSessionRpeNote(value: unknown): string | null {
  if (value === null) return null
  const note = typeof value === 'string' ? value.trim() : null
  if (note === null || note.length > SESSION_RPE_NOTE_MAX_LENGTH) {
    throw new Error(
      `rpeNote must be text of at most ${SESSION_RPE_NOTE_MAX_LENGTH} characters, or null`,
    )
  }
  return note === '' ? null : note
}

/** A field left out of the body is not changed; at least one must be there. */
export function parseSessionRating(body: unknown): SessionRating {
  if (!body || typeof body !== 'object') {
    throw new Error('JSON body required')
  }
  const { rpe, rpeNote } = body as Record<string, unknown>
  if (rpe === undefined && rpeNote === undefined) {
    throw new Error('rpe or rpeNote is required')
  }
  return {
    ...(rpe === undefined ? {} : { rpe: parseSessionRpe(rpe) }),
    ...(rpeNote === undefined ? {} : { rpeNote: parseSessionRpeNote(rpeNote) }),
  }
}
