/**
 * =============================================================================
 * SIDEBAR MOBILE COMPONENTS
 * =============================================================================
 *
 * Mobile-specific sidebar components:
 * - Mobile menu trigger button
 * - Mobile overlay backdrop
 * - Mobile drawer container
 *
 * @module Sidebar/components/SidebarMobile
 */

"use client";

import { Menu, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/shared/components/ui/button";
import { SIDEBAR_SPRING_CONFIG } from "../sidebar.constants";

// =============================================================================
// MOBILE MENU BUTTON
// =============================================================================

interface MobileMenuButtonProps {
  /** Callback when menu button is clicked */
  onClick: () => void;
}

/**
 * Floating menu button for mobile viewport
 */
export function MobileMenuButton({ onClick }: MobileMenuButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      aria-label="Open navigation menu"
      className="bg-sidebar text-sidebar-foreground border-sidebar-border fixed top-2.5 left-2.5 z-50 h-11 w-11 rounded-lg border shadow-sm md:hidden"
    >
      <Menu className="h-4.5 w-4.5" aria-hidden="true" />
    </Button>
  );
}

// =============================================================================
// MOBILE OVERLAY
// =============================================================================

interface MobileOverlayProps {
  /** Whether overlay is visible */
  isOpen: boolean;
  /** Callback when overlay is clicked (to close) */
  onClose: () => void;
}

/**
 * Semi-transparent backdrop behind mobile sidebar
 */
export function MobileOverlay({ isOpen, onClose }: MobileOverlayProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          aria-hidden="true"
          className="bg-background/75 fixed inset-0 z-90 backdrop-blur-xs md:hidden"
        />
      )}
    </AnimatePresence>
  );
}

// =============================================================================
// MOBILE DRAWER
// =============================================================================

interface MobileDrawerProps {
  /** Whether drawer is visible */
  isOpen: boolean;
  /** Callback to close drawer */
  onClose: () => void;
  /** Drawer content (SidebarContent component) */
  children: React.ReactNode;
}

/**
 * Slide-in drawer container for mobile sidebar
 */
export function MobileDrawer({ isOpen, onClose, children }: MobileDrawerProps) {
  return (
    <DialogPrimitive.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AnimatePresence>
        {isOpen && (
          // forceMount keeps the drawer mounted through its exit animation,
          // which Radix would otherwise unmount as soon as `open` goes false.
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Content forceMount asChild>
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={SIDEBAR_SPRING_CONFIG}
                className="fixed inset-y-0 left-0 z-100 w-72 outline-none md:hidden"
              >
                <DialogPrimitive.Title className="sr-only">
                  Navigation menu
                </DialogPrimitive.Title>
                <div className="bg-sidebar text-sidebar-foreground border-sidebar-border relative h-full border-r shadow-2xl">
                  {/* Close Button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onClose}
                    aria-label="Close navigation menu"
                    className="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground absolute top-3.5 right-3 z-10 h-8 w-8 rounded-lg"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  {children}
                </div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
