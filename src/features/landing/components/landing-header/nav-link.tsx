import { motion } from "framer-motion";
import type { NavItem } from "./constants";
import styles from "./landing-header.module.css";

interface NavLinkProps {
  item: NavItem;
  isActive: boolean;
  isHovered: boolean;
  reduceMotion: boolean;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}

export function NavLink({
  item,
  isActive,
  isHovered,
  reduceMotion,
  onHoverStart,
  onHoverEnd,
}: NavLinkProps) {
  return (
    <li className="relative flex items-center">
      <a
        href={item.href}
        aria-current={isActive ? "location" : undefined}
        onMouseEnter={onHoverStart}
        onFocus={onHoverStart}
        onBlur={onHoverEnd}
        className={styles.navLink}
      >
        {isHovered && !isActive && (
          <motion.span
            aria-hidden="true"
            layoutId={reduceMotion ? undefined : "landing-nav-hover"}
            className={styles.hoverPill}
            transition={{
              type: "spring",
              stiffness: 460,
              damping: 34,
              mass: 0.65,
            }}
          />
        )}
        {isActive && (
          <motion.span
            aria-hidden="true"
            layoutId={reduceMotion ? undefined : "landing-nav-active"}
            className={styles.activePill}
            transition={{
              type: "spring",
              stiffness: 400,
              damping: 32,
              mass: 0.72,
            }}
          />
        )}
        <span className={styles.rollMask}>
          <span className={styles.rollText}>{item.name}</span>
          <span aria-hidden="true" className={styles.rollClone}>
            {item.name}
          </span>
        </span>
      </a>
    </li>
  );
}
