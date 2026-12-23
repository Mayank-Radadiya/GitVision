import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { caller } from "@/src/lib/trpc/server";
import { ChatLanding } from "@/src/features/chat/components/chat-landing";

export default async function ChatPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const [projects, chatPage] = await Promise.all([
    caller.project.getChatOptions(),
    caller.chat.getAll({ type: "all", limit: 20 }),
  ]);

  return (
    <ChatLanding
      projects={projects.map((p) => ({
        id: p.id,
        name: p.name,
        embeddingStatus: p.embeddingStatus ?? "pending",
        totalFiles: p.totalFiles,
      }))}
      chats={chatPage.items.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        projectId: c.projectId,
        projectName: c.projectName,
        messageCount: c.messageCount,
        previewSnippet: c.previewSnippet,
        lastMessageRole: c.lastMessageRole,
        updatedAt: c.updatedAt,
      }))}
      nextCursor={chatPage.nextCursor}
      nextCursorId={chatPage.nextCursorId}
    />
  );
}
