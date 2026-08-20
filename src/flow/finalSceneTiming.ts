/** Shared by the original particle field and the lazy closing-eye renderer. */
export const FINAL_EYE_ENTRANCE_SECONDS = 4.2
export const FINAL_EYE_ENTRANCE_MS = FINAL_EYE_ENTRANCE_SECONDS * 1000
export const FINAL_BUTTERFLY_DISSOLVE_MS = FINAL_EYE_ENTRANCE_MS * 2

/**
 * 03 -> 04 studio sequence: the outgoing word is completely weathered by
 * wind before the original eye entrance clock is allowed to begin.
 */
export const WIND_DISSOLVE_MS = 2500
export const WIND_ENTRY_TOTAL_MS = WIND_DISSOLVE_MS + FINAL_EYE_ENTRANCE_MS
export const WIND_EYE_START = WIND_DISSOLVE_MS / WIND_ENTRY_TOTAL_MS
