"use client";

import { useRef } from "react";
import { useInView } from "framer-motion";
import { useTheme } from "next-themes";
import LightBloom from "@/src/components/originkit/ui/hero-43/light-bloom";
import { useHeroMotion } from "./hero-motion";

export function HeroBackground() {
  const backdrop = useRef<HTMLDivElement>(null);
  const inView = useInView(backdrop);
  const { reducedMotion, visible } = useHeroMotion();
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
            background={dark ? "#0a101c" : "#f8fafc"}
            baseColor={dark ? "#2563eb" : "#92beff"}
            accentColor={dark ? "#d9e8ff" : "#eef6ff"}
            finish={{ vignette: dark ? 25 : 0 }}
            style={{ minWidth: 0, minHeight: 0, background: "transparent" }}
          />
        </div>
      )}
      <div className="bg-noise hero-grain absolute inset-0" />
    </div>
  );
}
