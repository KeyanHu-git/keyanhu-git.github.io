/** Shared by the original particle field and the lazy closing-eye renderer. */
export const FINAL_EYE_ENTRANCE_SECONDS = 3.7
export const FINAL_EYE_ENTRANCE_MS = FINAL_EYE_ENTRANCE_SECONDS * 1000
export const FINAL_BUTTERFLY_DISSOLVE_MS = FINAL_EYE_ENTRANCE_MS * 2

/**
 * 03 -> 04 studio sequence. Eye formation keeps its original 1.5 s cue and
 * 3.7 s duration. The wind current is allowed to leave a faint, non-glyph
 * particulate tail after that cue without delaying the eye.
 */
export const WIND_DISSOLVE_MS = 2500
export const WIND_EYE_START_MS = 1500
export const WIND_ENTRY_TOTAL_MS = WIND_EYE_START_MS + FINAL_EYE_ENTRANCE_MS
export const WIND_EYE_START = WIND_EYE_START_MS / WIND_ENTRY_TOTAL_MS
export const WIND_DISSOLVE_END = WIND_DISSOLVE_MS / WIND_ENTRY_TOTAL_MS
