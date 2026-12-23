import Link from "next/link";
import { ArrowUpRightIcon, GithubIcon, StarIcon } from "lucide-react";
import { GITHUB_REPO_URL } from "./constants";
import styles from "./landing-header.module.css";

export function GitHubStarBadge({ inMenu = false }: { inMenu?: boolean }) {
  if (inMenu) {
    return (
      <Link
        href={GITHUB_REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Star GitVision on GitHub"
        className={styles.mobileRepoLink}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <GithubIcon aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate font-medium">Star on GitHub</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <StarIcon
            aria-hidden="true"
            className={`${styles.starIcon} size-3.5`}
          />
          <ArrowUpRightIcon
            aria-hidden="true"
            className="size-3.5 opacity-60"
          />
        </span>
      </Link>
    );
  }

  return (
    <Link
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Star on GitHub"
      className={styles.utilityLink}
    >
      <GithubIcon aria-hidden="true" className="size-[15px] shrink-0" />
      <span className="hidden lg:inline">Star</span>
      <StarIcon
        aria-hidden="true"
        className={`${styles.starIcon} size-3 shrink-0`}
      />
    </Link>
  );
}
