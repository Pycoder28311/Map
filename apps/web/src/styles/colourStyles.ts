// The app's named colours, in the one place to change them. In code: COLOUR_STYLES.brown_paper. In CSS and Tailwind (set at start by
// lib/theme.ts, named in colors.css): var(--brown-paper) / bg-brown-paper, var(--create-gold) / text-create-gold.

export const COLOUR_STYLES = {
  /** The Dashboard's "Take a note…" sheet */
  brown_paper: '#403c2cff',
  /** The face of the Dashboard's big Create buttons */
  create_gold: '#dfa83aff',
} as const
