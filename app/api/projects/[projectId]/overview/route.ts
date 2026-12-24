import { logger } from "@/src/lib/logger";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import {
  getOverviewShell,
  getOwnedActivity,
  getCoverage,
  getSnapshot,
  getBacklog,
} from "@/features/projects/server/overview";

const input = z.object({
  projectId: z.uuid(),
  section: z.enum(["shell", "activity", "coverage", "snapshot", "backlog"]),
  range: z.enum(["7d", "30d", "90d"]),
});
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const { userId } = await auth();
  if (!userId) return reply({ error: "Sign in required" }, 401);
  const params = new URL(request.url).searchParams;
  const parsed = input.safeParse({
    ...(await context.params),
    section: params.get("section"),
    range: params.get("range") ?? "30d",
  });
  if (!parsed.success) return reply({ error: "Invalid overview request" }, 400);
  const { projectId, section, range } = parsed.data;
  try {
    if (section === "activity") {
      const activity = await getOwnedActivity(
        projectId,
        userId,
        range === "7d" ? 7 : range === "90d" ? 90 : 30,
      );
      return activity
        ? reply(activity)
        : reply({ error: "Project not found" }, 404);
    }
    const shell = await getOverviewShell(projectId, userId);
    if (!shell) return reply({ error: "Project not found" }, 404);
    switch (section) {
      case "shell":
        return reply(shell);
      case "backlog":
        return reply(await getBacklog(shell));
      case "coverage":
        return reply(await getCoverage(shell));
      case "snapshot":
        return reply(await getSnapshot(shell));
    }
  } catch (error) {
    logger.error(
      "Overview read failed",
      error instanceof Error ? error.name : "Unknown error",
      {section},
    );
    return reply({ error: "Unable to load overview" }, 503);
  }
}
