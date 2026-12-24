"use client";

import { useTheme } from "next-themes";
import CharacterCursor from "@/src/components/originkit/ui/hero-43/character-cursor";
import { useHeroMotion } from "./hero-section/hero-motion";

export function LandingCursor() {
  const { canMove, visible } = useHeroMotion();
  const { resolvedTheme } = useTheme();

  if (!canMove || !visible) return null;

  const dark = resolvedTheme === "dark";

  // Section backdrops paint below this layer and content wrappers use z-20.
  return (
    <div
      aria-hidden="true"
      className="landing-cursor pointer-events-none fixed inset-0 z-10 opacity-60"
    >
      <CharacterCursor
        replaceCursor={false}
        boxColor={dark ? "#1e40af" : "#dbeafe"}
        textColor={dark ? "#f1f5f9" : "#1e40af"}
      />
    </div>
  );
}
