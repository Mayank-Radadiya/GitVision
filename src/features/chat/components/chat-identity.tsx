import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

// The two paths split at the left commit and merge again at the right.
export function ChatMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 72 56"
      fill="none"
      strokeWidth="5"
      strokeLinecap="round"
      className={cn("text-[#5148d7] dark:text-indigo-400", className)}
    >
      <path d="M5 28C14 28 17 8 36 8S58 28 67 28" stroke="currentColor" />
      <path
        d="M5 28C14 28 17 48 36 48S58 28 67 28"
        className="stroke-[#168477] dark:stroke-teal-400"
      />
      <circle cx="36" cy="28" r="8" stroke="currentColor" />
      <circle cx="5" cy="28" r="4" fill="currentColor" />
      <circle
        cx="67"
        cy="28"
        r="4"
        className="fill-[#168477] dark:fill-teal-400"
      />
    </svg>
  );
}

export function ChatIntro({
  children,
  description,
  landing = false,
}: {
  children: ReactNode;
  description?: string;
  landing?: boolean;
}) {
  const Heading = landing ? "h1" : "h2";
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 flex w-full max-w-80 items-center justify-center">
        {[false, true].map((right) => (
          <svg
            key={String(right)}
            aria-hidden="true"
            viewBox="0 0 128 56"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className={cn(
              "w-[36%]",
              right
                ? "order-3 rotate-180 text-teal-600 dark:text-teal-400"
                : "text-indigo-500 dark:text-indigo-400",
            )}
          >
            <path d="M1 28H123" strokeDasharray="2 5" opacity=".38" />
            <path d="M22 28H128M46 11H64C81 11 77 28 95 28" opacity=".48" />
            <path d="M61 28C78 28 77 45 94 45H109" opacity=".3" />
            <g className="fill-background">
              <circle cx="22" cy="28" r="2.5" opacity=".45" />
              <circle cx="46" cy="11" r="3" opacity=".65" />
              <circle cx="61" cy="28" r="3" />
              <circle cx="108" cy="45" r="2.5" opacity=".45" />
              <circle cx="95" cy="28" r="3" />
            </g>
          </svg>
        ))}
        <ChatMark className="w-[22%]" />
      </div>
      <Heading className="font-gv-display text-[clamp(2rem,4vw,3rem)] leading-[1.1] font-semibold tracking-[-0.045em] [overflow-wrap:anywhere]">
        {children}
      </Heading>
      {description && (
        <p className="text-muted-foreground mx-auto mt-3 max-w-lg text-sm leading-6 sm:text-[15px]">
          {description}
        </p>
      )}
    </div>
  );
}
