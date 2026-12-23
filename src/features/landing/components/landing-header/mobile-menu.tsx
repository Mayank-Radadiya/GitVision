import { AnimatePresence, motion } from "framer-motion";
import { ChevronRightIcon } from "lucide-react";
import { NAVIGATION } from "./constants";
import { GitHubStarBadge } from "./github-star-badge";
import { NavActions } from "./nav-actions";
import styles from "./landing-header.module.css";

interface MobileMenuProps {
  id: string;
  isOpen: boolean;
  activeSection: string | null;
  isAuthenticated: boolean;
  reduceMotion: boolean;
  onClose: () => void;
}

export function MobileMenu({
  id,
  isOpen,
  activeSection,
  isAuthenticated,
  reduceMotion,
  onClose,
}: MobileMenuProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="scrim"
            aria-hidden="true"
            className={styles.scrim}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
            onClick={onClose}
          />
          <motion.div
            key="sheet"
            id={id}
            className={styles.menu}
            initial={reduceMotion ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{
              duration: reduceMotion ? 0 : 0.26,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <div className={styles.menuInner}>
              <ul className={styles.mobileList}>
                {NAVIGATION.map((item, index) => {
                  const isCurrent = activeSection === item.sectionId;
                  return (
                    <motion.li
                      key={item.sectionId}
                      initial={reduceMotion ? false : { opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: reduceMotion ? 0 : 0.26,
                        delay: reduceMotion ? 0 : 0.04 + index * 0.045,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    >
                      <a
                        href={item.href}
                        aria-current={isCurrent ? "location" : undefined}
                        className={styles.mobileLink}
                        onClick={onClose}
                      >
                        <span>{item.name}</span>
                        <ChevronRightIcon
                          aria-hidden="true"
                          className={styles.mobileArrow}
                        />
                      </a>
                    </motion.li>
                  );
                })}
              </ul>

              <motion.div
                className={styles.menuFooter}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduceMotion ? 0 : 0.28,
                  delay: reduceMotion ? 0 : 0.16,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <NavActions
                  isAuthenticated={isAuthenticated}
                  reduceMotion={reduceMotion}
                  onNavigate={onClose}
                  inMenu
                />
                <GitHubStarBadge inMenu />
              </motion.div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
