export function CommitVisual() {
  return (
    <div className="border-border/30 bg-muted/30 text-muted-foreground mt-6 overflow-hidden rounded-lg border p-3 font-mono text-xs">
      <p className="text-muted-foreground mb-3 font-sans text-xs">
        Example commit summary
      </p>
      <div className="mb-2 flex items-center gap-2">
        <div className="h-2 w-2 rounded-full bg-green-500" />
        <span className="text-foreground">main</span>
        <span className="text-muted-foreground">←</span>
        <span className="text-blue-700 dark:text-blue-300">feature/auth</span>
      </div>
      <div className="space-y-1 text-[11px]">
        <div>
          <span className="text-green-700 dark:text-green-400">+ 47</span>{" "}
          <span className="text-red-700 dark:text-red-400">- 12</span>{" "}
          <span className="text-muted-foreground">auth.ts</span>
        </div>
        <div>
          <span className="text-green-700 dark:text-green-400">+ 8</span>{" "}
          <span className="text-red-700 dark:text-red-400">- 2</span>{" "}
          <span className="text-muted-foreground">middleware.ts</span>
        </div>
        <div className="text-foreground pt-1">
          AI: &quot;Adds JWT auth with refresh tokens&quot;
        </div>
      </div>
    </div>
  );
}
