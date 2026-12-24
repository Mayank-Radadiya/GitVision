/**
 * Code Viewer Detail — /code-viewer/[projectId] (Server Component)
 *
 * Prefetches `getIndexedFiles` on the server so the explorer tree and header
 * metadata hydrate immediately without a duplicate `getDetails` mount query.
 */

import { prefetch, trpc, HydrateClient } from "@/src/lib/trpc/server";
import CodeViewerDetailShell from "@/features/projects/components/code-viewer-detail-shell";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CodeViewerDetailPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  if (UUID_PATTERN.test(projectId)) {
    await prefetch(trpc.project.getIndexedFiles.queryOptions({ projectId }));
  }

  return (
    <HydrateClient>
      <CodeViewerDetailShell projectId={projectId} />
    </HydrateClient>
  );
}
