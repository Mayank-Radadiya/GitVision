import { auth } from "@clerk/nextjs/server";
import { redirect, notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";
import { caller } from "@/src/lib/trpc/server";
import { ChatRoom } from "@/src/features/chat/components/chat-room";
import { MAX_CHAT_MESSAGE_CHARS } from "@/src/lib/validation/schemas";

interface ChatPageProps {
  params: Promise<{ chatId: string }>;
  searchParams: Promise<{ file?: string | string[]; q?: string | string[] }>;
}

export default async function ChatDetailPage({
  params,
  searchParams,
}: ChatPageProps) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const { chatId } = await params;
  // F-09: the code viewer's "Ask About This File" lands here (?file=), and
  // the dashboard "Ask your codebase" box lands here (?q=). Read on the
  // server so no client component consumes search params (no Suspense needed).
  const { file, q } = await searchParams;
  const initialFilePath = Array.isArray(file) ? file[0] : file;
  const rawQuestion = Array.isArray(q) ? q[0] : q;
  const initialQuestion = rawQuestion
    ? rawQuestion.slice(0, MAX_CHAT_MESSAGE_CHARS)
    : undefined;

  let chatData;
  try {
    chatData = await caller.chat.getById({ chatId });
  } catch (error) {
    if (
      error instanceof TRPCError &&
      (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")
    ) {
      notFound();
    }
    throw error;
  }

  return (
    <ChatRoom
      key={chatData.id}
      chatId={chatData.id}
      projectId={chatData.projectId}
      projectName={chatData.projectName ?? undefined}
      projectEmbeddingStatus={chatData.embeddingStatus ?? null}
      projectEmbeddingError={chatData.embeddingError ?? null}
      projectLanguages={chatData.languages}
      projectDependencies={chatData.dependencies}
      initialFilePath={initialFilePath}
      initialQuestion={initialQuestion}
      type={chatData.type as "project" | "general"}
      title={chatData.title}
      hasMoreMessages={chatData.hasMoreMessages}
      messageLimit={chatData.messageLimit}
      oldestCursor={chatData.oldestCursor}
      initialMessages={chatData.messages.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant" | "system",
        content: m.content,
        relatedFiles: m.relatedFiles as string[] | undefined,
        createdAt: m.createdAt,
      }))}
    />
  );
}
