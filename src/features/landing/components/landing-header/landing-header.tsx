"use client";

import { memo, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from "framer-motion";

import { NAVIGATION } from "./constants";
import { useLandingScroll } from "./hooks";
import { GitHubStarBadge } from "./github-star-badge";
import { NavActions } from "./nav-actions";
import { NavLink } from "./nav-link";
import { NavThemeToggle } from "./nav-theme-toggle";
import { MobileMenu } from "./mobile-menu";
import styles from "./landing-header.module.css";

const MOBILE_MENU_ID = "landing-mobile-menu";

function LandingHeader() {
  const { user } = useUser();
  const reduceMotion = useReducedMotion() === true;
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { isScrolled, activeSection } = useLandingScroll(headerRef);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [hoveredSection, setHoveredSection] = useState<string | null>(null);

  // Scroll-linked spring physics applied directly to `.bar` (never an ancestor)
  // so Chromium backdrop-filter always blurs the live page behind it.
  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });
  const scrollVelocity = useVelocity(scrollY);
  const smoothVelocity = useSpring(scrollVelocity, {
    stiffness: 240,
    damping: 28,
    mass: 0.5,
  });
  const floatOffset = useTransform(
    smoothVelocity,
    [-2200, 0, 2200],
    [-3, 0, 3],
  );
  const beamRotate = useTransform(smoothProgress, [0, 1], [0, 360]);

  useEffect(() => {
    if (!isMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const desktop = window.matchMedia("(min-width: 48rem)");
    const dismissOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !navRef.current?.contains(event.target)
      ) {
        setIsMenuOpen(false);
      }
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const dismissOnDesktop = () => {
      if (desktop.matches) setIsMenuOpen(false);
    };

    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    desktop.addEventListener("change", dismissOnDesktop);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
      desktop.removeEventListener("change", dismissOnDesktop);
    };
  }, [isMenuOpen]);

  return (
    <header
      ref={headerRef}
      className={styles.header}
      data-scrolled={isScrolled}
      data-menu-open={isMenuOpen}
    >
      <nav ref={navRef} aria-label="Primary" className={styles.nav}>
        <motion.div
          className={styles.bar}
          style={reduceMotion ? undefined : { y: floatOffset }}
        >
          {/* Scroll-driven 1px orbiting sapphire-cyan perimeter light beam */}
          <span aria-hidden="true" className={styles.borderBeam}>
            <motion.span
              className={styles.borderBeamRotor}
              style={reduceMotion ? undefined : { rotate: beamRotate }}
            />
          </span>

          <div className={styles.inner}>
            <Link
              href="/"
              onClick={() => setIsMenuOpen(false)}
              className={`${styles.brand} ${styles.enterBrand}`}
            >
              <span className={styles.logoTile} aria-hidden="true">
                <span className={styles.logoGlint} />
                <Image
                  src="/Github.svg"
                  alt=""
                  width={20}
                  height={20}
                  priority
                  className={styles.logoImage}
                />
              </span>
              <span className={`${styles.brandName} font-gv-display`}>
                Git<span className={styles.brandAccent}>Vision</span>
              </span>
            </Link>

            <ul
              onMouseLeave={() => setHoveredSection(null)}
              className={`${styles.linkList} ${styles.enterLinks}`}
            >
              {NAVIGATION.map((item) => (
                <NavLink
                  key={item.sectionId}
                  item={item}
                  isActive={activeSection === item.sectionId}
                  isHovered={hoveredSection === item.sectionId}
                  reduceMotion={reduceMotion}
                  onHoverStart={() => setHoveredSection(item.sectionId)}
                  onHoverEnd={() =>
                    setHoveredSection((current) =>
                      current === item.sectionId ? null : current,
                    )
                  }
                />
              ))}
            </ul>

            <div className={`${styles.rightCluster} ${styles.enterActions}`}>
              <div className={styles.utilityGroup}>
                <GitHubStarBadge />
                <span aria-hidden="true" className={styles.utilityDivider} />
                <NavThemeToggle reduceMotion={reduceMotion} />
              </div>
              <NavActions
                isAuthenticated={!!user}
                reduceMotion={reduceMotion}
              />
            </div>

            <div className={`${styles.mobileControls} ${styles.enterActions}`}>
              <NavThemeToggle reduceMotion={reduceMotion} standalone />
              <button
                ref={menuButtonRef}
                type="button"
                className={styles.menuButton}
                aria-label={isMenuOpen ? "Close menu" : "Open menu"}
                aria-expanded={isMenuOpen}
                aria-controls={MOBILE_MENU_ID}
                onClick={() => setIsMenuOpen((open) => !open)}
              >
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Single crisp spring-smoothed reading progress track */}
          <span aria-hidden="true" className={styles.progressTrack}>
            <motion.span
              className={styles.progressFill}
              style={{ scaleX: reduceMotion ? 0 : smoothProgress }}
            />
          </span>
        </motion.div>

        <MobileMenu
          id={MOBILE_MENU_ID}
          isOpen={isMenuOpen}
          activeSection={activeSection}
          isAuthenticated={!!user}
          reduceMotion={reduceMotion}
          onClose={() => setIsMenuOpen(false)}
        />
      </nav>
    </header>
  );
}

export default memo(LandingHeader);
