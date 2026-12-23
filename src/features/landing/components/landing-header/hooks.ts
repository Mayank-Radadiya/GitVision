"use client";

import { useEffect, useState, type RefObject } from "react";
import { NAVIGATION } from "./constants";

const SCROLL_SPY_TOLERANCE = 8;
const MORPH_DISTANCE = 100;

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

export function useLandingScroll(headerRef?: RefObject<HTMLElement | null>) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scrollPadding = 0;
    let frame = 0;
    let jumpedToFragment = false;

    const getSections = () =>
      NAVIGATION.map(({ sectionId }) =>
        document.getElementById(sectionId),
      ).reverse();

    const syncMotionVars = () => {
      frame = 0;
      const header = headerRef?.current;
      if (!header) return;

      const { scrollY, innerHeight } = window;
      const maxScroll = root.scrollHeight - innerHeight;
      const progress =
        maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
      const rawMorph = Math.min(1, Math.max(0, scrollY / MORPH_DISTANCE));
      const morph = reducedQuery.matches
        ? scrollY > 16
          ? 1
          : 0
        : easeOutCubic(rawMorph);

      header.style.setProperty("--nav-progress", progress.toFixed(4));
      header.style.setProperty("--nav-scroll", morph.toFixed(4));
    };

    const update = () => {
      const sections = getSections();

      // Handle hash targets streamed after the route loader resolves.
      if (!jumpedToFragment && window.location.hash) {
        const fragment = sections.find(
          (section) => section && `#${section.id}` === window.location.hash,
        );
        if (fragment) {
          const rect = fragment.getBoundingClientRect();
          if (rect.height > 0) {
            jumpedToFragment = true;
            if (!fragment.matches(":target") && window.scrollY === 0) {
              fragment.scrollIntoView();
            }
          }
        }
      }

      const { scrollY, innerHeight } = window;
      const maxScroll = root.scrollHeight - innerHeight;
      const atBottom =
        scrollY > 24 &&
        maxScroll > 24 &&
        scrollY + innerHeight >= root.scrollHeight - 2;

      let current: HTMLElement | null = null;
      if (atBottom) {
        current = sections.find((s): s is HTMLElement => Boolean(s)) ?? null;
      } else if (scrollY > 12) {
        current =
          sections.find((section) => {
            if (!section) return false;
            const rect = section.getBoundingClientRect();
            if (rect.height === 0 && rect.top === 0) return false;
            return rect.top <= scrollPadding + SCROLL_SPY_TOLERANCE;
          }) ?? null;
      }

      setIsScrolled(scrollY > 16);
      setActiveSection(current?.id ?? null);

      if (!frame && headerRef?.current) {
        frame = window.requestAnimationFrame(syncMotionVars);
      }
    };

    const measure = () => {
      scrollPadding =
        Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      update();
    };

    measure();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("hashchange", update);
    reducedQuery.addEventListener("change", update);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    resizeObserver?.observe(document.body);

    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", measure);
      window.removeEventListener("hashchange", update);
      reducedQuery.removeEventListener("change", update);
      resizeObserver?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [headerRef]);

  return { isScrolled, activeSection };
}
