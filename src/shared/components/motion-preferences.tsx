"use client";

import { MotionConfig, useReducedMotion } from "framer-motion";

export function MotionPreferences({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();

  return (
    <MotionConfig
      reducedMotion="user"
      transition={reduced ? { duration: 0, delay: 0 } : undefined}
    >
      {children}
    </MotionConfig>
  );
}
