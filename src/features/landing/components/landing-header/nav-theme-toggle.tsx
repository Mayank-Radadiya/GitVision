"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import styles from "./landing-header.module.css";

interface NavThemeToggleProps {
  reduceMotion: boolean;
  standalone?: boolean;
}

export function NavThemeToggle({
  reduceMotion,
  standalone = false,
}: NavThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const buttonClass = standalone ? styles.standaloneIcon : styles.utilityIcon;

  if (!mounted) {
    return (
      <span
        aria-hidden="true"
        className={`${buttonClass} pointer-events-none opacity-0`}
      />
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      className={buttonClass}
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      aria-pressed={isDark}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.span
            key="moon"
            className="inline-flex items-center justify-center"
            initial={
              reduceMotion ? false : { opacity: 0, rotate: -70, scale: 0.6 }
            }
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={
              reduceMotion ? undefined : { opacity: 0, rotate: 70, scale: 0.6 }
            }
            transition={{
              type: "spring",
              stiffness: 440,
              damping: 26,
              duration: reduceMotion ? 0 : undefined,
            }}
          >
            <MoonIcon aria-hidden="true" className="size-[15px]" />
          </motion.span>
        ) : (
          <motion.span
            key="sun"
            className="inline-flex items-center justify-center"
            initial={
              reduceMotion ? false : { opacity: 0, rotate: 70, scale: 0.6 }
            }
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={
              reduceMotion ? undefined : { opacity: 0, rotate: -70, scale: 0.6 }
            }
            transition={{
              type: "spring",
              stiffness: 440,
              damping: 26,
              duration: reduceMotion ? 0 : undefined,
            }}
          >
            <SunIcon aria-hidden="true" className="size-[15px]" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
