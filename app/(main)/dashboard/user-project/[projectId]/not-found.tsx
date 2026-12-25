import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
export default function MissingProject() {
  return (
    <div className="project-workspace bg-background text-foreground min-h-(--app-viewport-height) px-6 py-24">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-xl font-semibold">Project unavailable</h1>
        <p className="text-muted-foreground text-sm">
          This project may have been deleted, or you may not have access to it.
        </p>
        <Button asChild>
          <Link href="/dashboard">Back to Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
