"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Toggle } from "@/shared/components/ui/toggle";
import { useEffect, useState } from "react";

import { cn } from "@/shared/lib/utils";

interface ModeToggleProps {
  className?: string;
}

export default function CustomToggleButton({ className }: ModeToggleProps = {}) {
  const { theme, setTheme } = useTheme(); // useTheme is a hook from next-themes
  /* mounted is used to check if the component is mounted
   before rendering the toggle button to avoid hydration issues
   This is a common pattern when using next-themes */
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reserve button space before mount to prevent footer layout shift on hydration.
  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "bg-muted/30 ring-border/50 size-9 shrink-0 rounded-full ring-1",
          className,
        )}
      />
    );
  }

  return (
    <div>
      <Toggle
        variant="outline"
        className={cn(
          "group data-[state=on]:hover:bg-muted bg-muted/30 ring-border/50 relative size-9 rounded-full p-1 ring-1 backdrop-blur-sm data-[state=on]:bg-transparent",
          className,
        )}
        pressed={theme === "dark"}
        onPressedChange={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      >
        <div className="hidden dark:block">
          <MoonIcon size={16} aria-hidden="true" />
        </div>
        <div className="block dark:hidden">
          <SunIcon size={16} aria-hidden="true" />
        </div>
      </Toggle>
    </div>
  );
}
