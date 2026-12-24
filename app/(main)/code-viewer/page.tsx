/**
 * Code Viewer — Project Selection Page (Server Component)
 * Prefetches lightweight repository rows via tRPC and hydrates the hub.
 */

import { prefetch, trpc, HydrateClient } from "@/src/lib/trpc/server";
import CodeViewerProjectGrid from "@/features/projects/components/code-viewer-project-grid";

export const dynamic = "force-dynamic";

export default async function CodeViewerPage() {
  await prefetch(trpc.project.getCodeViewerRepos.queryOptions());

  return (
    <HydrateClient>
      <CodeViewerProjectGrid />
    </HydrateClient>
  );
}
