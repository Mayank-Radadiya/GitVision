"use client";

import { useState, useEffect, useCallback, memo } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  GitBranch,
  MenuIcon,
  XIcon,
  ArrowRightIcon,
  ZapIcon,
} from "lucide-react";
import ModeToggle from "@/shared/components/theme/mode-toggle";
import { useUser } from "@clerk/nextjs";
import {
  motion,
  AnimatePresence,
  LazyMotion,
  domAnimation,
} from "framer-motion";

import { NAVIGATION, SCROLL_SPY_OFFSET, MOBILE_BREAKPOINT } from "./constants";
import { useScrollSpy, useScrolled } from "./hooks";
import { headerVariants, childVariants } from "./variants";
import { GitHubStarBadge } from "./github-star-badge";
import { NavLink } from "./nav-link";
import { MobileMenu } from "./mobile-menu";

function LandingHeader() {
  const { user } = useUser();
  const isScrolled = useScrolled();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const activeSection = useScrollSpy(
    NAVIGATION.map((n) => n.sectionId),
    SCROLL_SPY_OFFSET,
  );

  const closeMobileMenu = useCallback(() => setIsMobileMenuOpen(false), []);
  const toggleMobileMenu = useCallback(
    () => setIsMobileMenuOpen((prev) => !prev),
    [],
  );

  useEffect(() => {
    document.body.style.overflow = isMobileMenuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= MOBILE_BREAKPOINT) setIsMobileMenuOpen(false);
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <LazyMotion features={domAnimation}>
      <motion.header
        variants={headerVariants}
        initial="hidden"
        animate="visible"
        className="fixed top-0 z-50 w-full"
      >
        <div
          className={cn(
            "transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]",
            isScrolled || isMobileMenuOpen
              ? "bg-background/70 border-border/15 border-b shadow-[0_0_15px_rgba(0,0,0,0.04)] backdrop-blur-2xl"
              : "bg-transparent",
          )}
        >
          {/* Gradient accent — visible on scroll */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 h-px transition-opacity duration-700",
              isScrolled ? "opacity-100" : "opacity-0",
            )}
          >
            <div className="via-primary/25 h-full bg-linear-to-r from-transparent to-transparent" />
          </div>

          <nav className="mx-auto flex max-w-[76rem] items-center justify-between px-5 py-4 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
            {/* Logo */}
            <motion.div
              variants={childVariants}
              className="shrink-0 lg:justify-self-start"
            >
              <Link href="/" className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 items-center justify-center rounded-xl border border-violet-300/40 bg-linear-to-b from-violet-600 to-violet-800 text-white shadow-[inset_0_1px_0_#ffffff40,0_5px_16px_-6px_#7c3aedaa]"
                >
                  <GitBranch className="size-[18px]" />
                </span>
                <span className="font-gv-display text-foreground text-xl font-bold tracking-tight">
                  GitVision
                </span>
              </Link>
            </motion.div>

            {/* Desktop navigation */}
            <motion.div
              variants={childVariants}
              className="hidden items-center gap-1 md:flex lg:gap-3"
            >
              {NAVIGATION.map((item) => (
                <NavLink
                  key={item.name}
                  item={item}
                  isActive={activeSection === item.sectionId}
                />
              ))}
            </motion.div>

            {/* Right section — desktop */}
            <div className="hidden items-center gap-2 md:flex lg:justify-self-end">
              <motion.div variants={childVariants}>
                <GitHubStarBadge />
              </motion.div>

              <motion.div variants={childVariants}>
                <ModeToggle />
              </motion.div>

              <motion.div
                variants={childVariants}
                className="ml-0.5 flex items-center gap-2"
              >
                {user ? (
                  <Button
                    asChild
                    size="sm"
                    className="h-9 rounded-full bg-violet-700 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-violet-800 dark:text-white"
                  >
                    <Link href="/dashboard">
                      <ZapIcon className="mr-1.5 h-3.5 w-3.5" />
                      Dashboard
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-foreground h-9 rounded-full px-3.5 text-sm font-medium transition-colors"
                    >
                      <Link href="/sign-in">Log in</Link>
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      className="group relative h-9 overflow-hidden rounded-full border border-violet-300/25 bg-violet-700 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-violet-800 dark:text-white"
                    >
                      <Link href="/sign-up">
                        {/* Shimmer effect */}
                        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                        <span className="relative flex items-center gap-1">
                          Get Started
                          <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    </Button>
                  </>
                )}
              </motion.div>
            </div>

            {/* Mobile controls */}
            <motion.div
              variants={childVariants}
              className="flex items-center gap-1.5 md:hidden"
            >
              <ModeToggle />
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 cursor-pointer rounded-xl"
                onClick={toggleMobileMenu}
                aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
                aria-expanded={isMobileMenuOpen}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isMobileMenuOpen ? (
                    <motion.div
                      key="x"
                      initial={{ rotate: -90, opacity: 0 }}
                      animate={{ rotate: 0, opacity: 1 }}
                      exit={{ rotate: 90, opacity: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      <XIcon className="h-5 w-5" />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="menu"
                      initial={{ rotate: 90, opacity: 0 }}
                      animate={{ rotate: 0, opacity: 1 }}
                      exit={{ rotate: -90, opacity: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      <MenuIcon className="h-5 w-5" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </Button>
            </motion.div>
          </nav>

          <MobileMenu
            isOpen={isMobileMenuOpen}
            navigation={NAVIGATION}
            activeSection={activeSection}
            isAuthenticated={!!user}
            onClose={closeMobileMenu}
          />
        </div>
      </motion.header>
    </LazyMotion>
  );
}

export default memo(LandingHeader);
