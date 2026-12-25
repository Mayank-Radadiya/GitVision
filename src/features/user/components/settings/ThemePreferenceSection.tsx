"use client";

/**
 * Preferences & Theme.
 *
 * Two copies of one setting, deliberately:
 *  - next-themes owns localStorage, so the current browser repaints instantly
 *    and works before any network round-trip;
 *  - `users.themePreference` owns the cross-device copy, so a second browser
 *    starts on the right theme.
 *
 * SavedThemePreference initializes the account preference in the app provider.
 * This control owns subsequent user selections and never reapplies stale query
 * data while a mutation is in flight.
 */

import { useTheme } from "next-themes";
import toast from "react-hot-toast";

import { trpc } from "@/src/lib/trpc/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Button } from "@/shared/components/ui/button";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

type ThemeOption = (typeof THEME_OPTIONS)[number]["value"];

/** Radix reports the picked string untyped; only the three options are real. */
function isThemeOption(value: string): value is ThemeOption {
  return THEME_OPTIONS.some((option) => option.value === value);
}

export default function ThemePreferenceSection() {
  const { theme, setTheme } = useTheme();
  const utils = trpc.useUtils();

  const preferences = trpc.user.getPreferences.useQuery(undefined, {
    staleTime: 60_000,
  });

  const save = trpc.user.setThemePreference.useMutation({
    onSuccess: ({ theme: saved }) => {
      utils.user.getPreferences.setData(undefined, { themePreference: saved });
      toast.success(`Theme saved as ${saved}.`);
    },
    onError: () =>
      toast.error(
        "Your theme changed on this device, but could not be saved to your account. Please try again.",
      ),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preferences &amp; Theme</CardTitle>
        <CardDescription>
          Saved to your account, so it follows you to another browser.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {preferences.isError ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Unable to load your saved theme.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void preferences.refetch()}
            >
              Retry theme
            </Button>
          </div>
        ) : preferences.isPending || !theme ? (
          <Skeleton aria-label="Loading saved theme" className="h-9 w-40" />
        ) : (
          <Select
            value={theme}
            disabled={save.isPending || preferences.isFetching}
            onValueChange={(value) => {
              if (!isThemeOption(value)) return;
              setTheme(value);
              save.mutate({ theme: value });
            }}
          >
            <SelectTrigger aria-label="Theme preference" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {THEME_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {save.isPending && (
          <p role="status" className="text-muted-foreground mt-2 text-sm">
            Saving theme…
          </p>
        )}
        {save.isError && (
          <div role="alert" className="text-destructive mt-2 space-y-2 text-sm">
            <p>Theme is only saved on this device.</p>
            <Button
              variant="outline"
              size="sm"
              disabled={save.isPending || !theme || !isThemeOption(theme)}
              onClick={() => {
                if (theme && isThemeOption(theme)) save.mutate({ theme });
              }}
            >
              Retry saving theme
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
