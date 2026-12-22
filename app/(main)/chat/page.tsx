import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { caller } from "@/src/lib/trpc/server";
import { ChatLanding } from "@/src/features/chat/components/chat-landing";

export default async function ChatPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const [projects, chatPage] = await Promise.all([
    caller.project.getAll(),
    caller.chat.getAll({ limit: 20 }),
  ]);

  return (
    <ChatLanding
      projects={projects.map((p) => ({
        id: p.id,
        name: p.projectName,
        embeddingStatus: p.embeddingStatus ?? "pending",
      }))}
      chats={chatPage.items.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        projectId: c.projectId,
        projectName: c.projectName,
        messageCount: c.messageCount,
        lastMessagePreview: c.lastMessagePreview,
        lastMessageRole: c.lastMessageRole,
        updatedAt: c.updatedAt,
      }))}
      nextCursor={chatPage.nextCursor}
      nextCursorId={chatPage.nextCursorId}
    />
  );
}
