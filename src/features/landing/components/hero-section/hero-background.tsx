"use client";

import { useRef } from "react";
import { useInView } from "framer-motion";
import { useTheme } from "next-themes";
import CharacterCursor from "@/src/components/originkit/ui/hero-43/character-cursor";
import LightBloom from "@/src/components/originkit/ui/hero-43/light-bloom";
import { useHeroMotion } from "./hero-motion";

export function HeroBackground() {
  const backdrop = useRef<HTMLDivElement>(null);
  const inView = useInView(backdrop);
  const { canMove, reducedMotion, visible } = useHeroMotion();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const animate = inView && visible && !reducedMotion;

  return (
    <div
      ref={backdrop}
      aria-hidden="true"
      className="hero-backdrop pointer-events-none absolute inset-0"
    >
      <div className="hero-light-field absolute inset-x-0 top-0" />
      {animate && (
        <div className="hero-light-bloom absolute inset-x-0 top-0">
          <LightBloom
            pointerHost=".gitvision-hero"
            background={dark ? "#090611" : "#f8f5ff"}
            baseColor={dark ? "#6b2bf5" : "#b18aee"}
            accentColor={dark ? "#efe6ff" : "#fff8ff"}
            finish={{ vignette: dark ? 25 : 0 }}
            style={{ minWidth: 0, minHeight: 0, background: "transparent" }}
          />
        </div>
      )}
      <div className="bg-noise hero-grain absolute inset-0" />
      {animate && canMove && (
        <div className="hero-character-cursor absolute inset-0">
          <CharacterCursor
            replaceCursor={false}
            boxColor={dark ? "#6333bf" : "#d9c5f6"}
            textColor={dark ? "#f6f1ff" : "#4f279b"}
          />
        </div>
      )}
    </div>
  );
}
