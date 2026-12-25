"use client";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";

export default function ProjectRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="project-workspace bg-background text-foreground min-h-(--app-viewport-height) px-6 py-24"
    >
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-xl font-semibold">Couldn’t load this project</h1>
        <p className="text-muted-foreground text-sm">
          Try again to reconnect to your project.
        </p>
        {error.digest && /^[\w-]{1,64}$/.test(error.digest) && (
          <p className="text-muted-foreground font-mono text-xs">
            Reference {error.digest}
          </p>
        )}
        <div className="flex gap-3">
          <Button onClick={reset}>Try again</Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
