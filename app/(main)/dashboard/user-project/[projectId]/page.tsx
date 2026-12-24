import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { projectIdSchema } from "@/src/lib/validation/schemas";
import { prefetchProject } from "@/features/projects/server/prefetch";
import { HydrateClient } from "@/src/lib/trpc/server";
import ProjectPage from "@/features/projects/components/project-view/project-page";
import "@/features/projects/components/project-view/overview/overview.css";
import WorkspaceSkeleton from "@/features/projects/components/project-view/workspace-skeleton";
import { readWorkspaceLocation } from "@/features/projects/components/project-view/workspace-navigation";
import {
  getOverviewShell,
  getActivity,
  getBacklog,
  getSnapshot,
  getCoverage,
  sectionResult,
} from "@/features/projects/server/overview";

interface PageProps {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}
export default async function UserProjectPage({
  params,
  searchParams,
}: PageProps) {
  const [route, search, { userId }] = await Promise.all([
    params,
    searchParams,
    auth(),
  ]);
  if (!userId) redirect("/sign-in");
  const id = projectIdSchema.safeParse(route);
  if (!id.success) notFound();
  const { projectId } = id.data;
  const location = readWorkspaceLocation({
    get(key) {
      const v = search[key];
      return (Array.isArray(v) ? v[0] : v) ?? null;
    },
  });
  const shell = await getOverviewShell(projectId, userId);
  if (!shell) notFound();
  const streams =
    location.section === "overview"
      ? {
          activity: sectionResult(getActivity(shell, location.days, userId)),
          coverage: sectionResult(getCoverage(shell)),
          backlog: sectionResult(getBacklog(shell)),
          snapshot: sectionResult(getSnapshot(shell)),
        }
      : {};
  if (location.section !== "overview")
    await prefetchProject(projectId, location);
  return (
    <HydrateClient>
      <Suspense fallback={<WorkspaceSkeleton />}>
        <ProjectPage
          key={projectId}
          seed={{ shell, scope: userId, days: location.days, streams }}
        />
      </Suspense>
    </HydrateClient>
  );
}
