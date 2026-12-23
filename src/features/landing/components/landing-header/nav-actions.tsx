"use client";

import type { PointerEvent } from "react";
import Link from "next/link";
import { ArrowRightIcon, LayoutDashboardIcon } from "lucide-react";
import styles from "./landing-header.module.css";

interface NavActionsProps {
  isAuthenticated: boolean;
  reduceMotion?: boolean;
  onNavigate?: () => void;
  inMenu?: boolean;
}

export function NavActions({
  isAuthenticated,
  reduceMotion = false,
  onNavigate,
  inMenu = false,
}: NavActionsProps) {
  function handlePointerMove(event: PointerEvent<HTMLAnchorElement>) {
    if (reduceMotion || event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--btn-x",
      `${event.clientX - rect.left}px`,
    );
    event.currentTarget.style.setProperty(
      "--btn-y",
      `${event.clientY - rect.top}px`,
    );
  }

  return (
    <div className={inMenu ? styles.mobileActions : styles.actions}>
      {isAuthenticated ? (
        <Link
          href="/dashboard"
          onClick={onNavigate}
          onPointerMove={handlePointerMove}
          className={styles.primary}
        >
          <span aria-hidden="true" className={styles.ctaFrame}>
            <span className={styles.ctaOrbit} />
            <span className={styles.ctaFace} />
            <span className={styles.ctaGlow} />
            <span className={styles.ctaSheen} />
          </span>
          <span className={styles.ctaContent}>
            <LayoutDashboardIcon aria-hidden="true" className="size-3.5" />
            <span className={styles.rollMask}>
              <span className={styles.rollText}>Dashboard</span>
              <span aria-hidden="true" className={styles.rollClone}>
                Dashboard
              </span>
            </span>
            <span aria-hidden="true" className={styles.arrowPortal}>
              <ArrowRightIcon className={styles.arrowPrimary} />
              <ArrowRightIcon className={styles.arrowSecondary} />
            </span>
          </span>
        </Link>
      ) : (
        <>
          <Link href="/sign-in" onClick={onNavigate} className={styles.login}>
            <span className={styles.rollMask}>
              <span className={styles.rollText}>Log in</span>
              <span aria-hidden="true" className={styles.rollClone}>
                Log in
              </span>
            </span>
          </Link>
          <Link
            href="/sign-up"
            onClick={onNavigate}
            onPointerMove={handlePointerMove}
            className={styles.primary}
          >
            <span aria-hidden="true" className={styles.ctaFrame}>
              <span className={styles.ctaOrbit} />
              <span className={styles.ctaFace} />
              <span className={styles.ctaGlow} />
              <span className={styles.ctaSheen} />
            </span>
            <span className={styles.ctaContent}>
              <span className={styles.rollMask}>
                <span className={styles.rollText}>Get started</span>
                <span aria-hidden="true" className={styles.rollClone}>
                  Get started
                </span>
              </span>
              <span aria-hidden="true" className={styles.arrowPortal}>
                <ArrowRightIcon className={styles.arrowPrimary} />
                <ArrowRightIcon className={styles.arrowSecondary} />
              </span>
            </span>
          </Link>
        </>
      )}
    </div>
  );
}
