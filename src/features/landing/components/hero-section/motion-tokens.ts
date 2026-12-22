/** All hero motion measurements live here; durations are seconds. */
export const HERO_MOTION = {
  ease: [0.22, 1, 0.36, 1] as const,
  entrance: 0.38,
  entranceOpacity: 0.72,
  stagger: 0.055,
  offset: 8,
  headline: 0.16,
  feedback: 0.15,
  springs: {
    spotlight: { stiffness: 75, damping: 26 },
  },
  count: 0.6,
} as const;
