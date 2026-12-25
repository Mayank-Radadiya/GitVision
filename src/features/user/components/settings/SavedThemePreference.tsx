"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import { useTheme } from "next-themes";
import { trpc } from "@/src/lib/trpc/client";

/** Initialize once per signed-in account, everywhere in the app. */
export default function SavedThemePreference() {
  const { isLoaded, user } = useUser();
  const { theme, setTheme } = useTheme();
  const initializedUser = useRef<string | null>(null);
  const { refetch } = trpc.user.getPreferences.useQuery(undefined, {
    // Fetch explicitly per account, so cached data from a previous session
    // cannot initialize a different account's theme on this device.
    enabled: false,
    staleTime: 60_000,
  });
  const userId = user?.id;
  const hydrated = !!theme;

  useEffect(() => {
    if (!userId) {
      initializedUser.current = null;
      return;
    }
    if (!isLoaded || !hydrated || initializedUser.current === userId) return;
    let cancelled = false;
    void refetch()
      .then(({ data, isError }) => {
        if (cancelled || isError || !data) return;
        initializedUser.current = userId;
        setTheme(data.themePreference);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, isLoaded, hydrated, refetch, setTheme]);

  return null;
}
