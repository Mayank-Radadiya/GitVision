import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { ChatLanding } from "@/src/features/chat/components/chat-landing";
import { ChatMessage } from "@/src/features/chat/components/chat-message";
import { ChatRoom } from "@/src/features/chat/components/chat-room";
import { ChatInput } from "@/src/features/chat/components/chat-input";
import {
  consumePendingChatPrompt,
  stashPendingChatPrompt,
} from "@/src/features/chat/lib/pending-prompt";
import { invalidateEmbeddingStatus } from "@/src/features/chat/lib/embedding-cache";

const getSources = vi.hoisted(() => vi.fn());
const push = vi.fn();
const create = vi.fn();
const invalidate = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/src/features/chat/components/chat-actions-menu", () => ({
  ChatActionsMenu: () => null,
}));
vi.mock("@/src/features/chat/components/chat-history-list", () => ({
  ChatHistoryList: () => <span>Saved conversations</span>,
}));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      project: { getCredits: { invalidate } },
      chat: { getAll: { invalidate } },
    }),
    chat: {
      getSources: { useQuery: getSources },
      create: {
        useMutation: (options: {
          onSuccess: (data: { id: string }) => void;
        }) => ({
          mutate: (input: unknown) => {
            create(input);
            options.onSuccess({ id: "test-chat" });
          },
        }),
      },
    },
    project: { getChatOptions: { useQuery: () => ({ data: [] }) } },
  },
}));

const request = vi.fn<typeof fetch>();
const room = {
  chatId: "test-chat",
  title: "Tracing requests",
  type: "project",
  projectId: "repo",
  projectName: "GitVision",
} as const;
const input = () => screen.getByRole("textbox", { name: "Message input" });
const send = () => screen.getByRole("button", { name: "Send message" });
const enter = () => fireEvent.keyDown(input(), { key: "Enter" });

beforeEach(() => {
  request.mockReset();
  vi.stubGlobal("fetch", request);
  HTMLElement.prototype.scrollTo = vi.fn();
  invalidateEmbeddingStatus("repo");
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Chat workspace", () => {
  it("opens only one chat and transfers the entire question when tab storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Quota exceeded");
    });
    render(<ChatLanding projects={[]} chats={[]} />);
    const prompt = "Why does this fail?\n" + "a".repeat(4200);
    fireEvent.change(input(), { target: { value: prompt } });
    enter();
    enter();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "general",
        title: prompt.replace(/\s+/g, " ").slice(0, 80),
      }),
    );
    expect(push).toHaveBeenCalledWith("/chat/test-chat");
    expect(consumePendingChatPrompt("different-chat")).toBeNull();
    expect(consumePendingChatPrompt("test-chat")).toBe(prompt);
    expect(consumePendingChatPrompt("test-chat")).toBeNull();
  });

  it("adds a suggestion to a draft without submitting or replacing the draft", () => {
    render(<ChatLanding projects={[]} chats={[]} />);
    fireEvent.change(input(), { target: { value: "My app is slow." } });
    fireEvent.click(
      screen.getByRole("button", { name: /Add to draft: How do I debug/ }),
    );
    expect(input()).toHaveValue(
      "My app is slow.\nHow do I debug a slow React render?",
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("shows paths for duplicate filenames, including sources hidden until expanded", () => {
    const files = [
      "app/page.tsx",
      "src/api.ts",
      "b.ts",
      "c.ts",
      "d.ts",
      "e.ts",
      "app/chat/page.tsx",
      "app/page.tsx",
    ];
    render(
      <ChatMessage
        role="assistant"
        content="Check both pages."
        relatedFiles={files}
        projectId="repo"
      />,
    );
    expect(screen.getByText("app/page.tsx")).toBeVisible();
    expect(screen.getByText("api.ts")).toBeVisible();
    expect(screen.queryByText("app/chat/page.tsx")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /1 more/ }));
    expect(
      screen.getByRole("link", {
        name: "View app/chat/page.tsx in code viewer",
      }),
    ).toHaveAttribute("href", "/code-viewer/repo?file=app%2Fchat%2Fpage.tsx");
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("searches older and recent citations on demand without duplicating paths", async () => {
    getSources.mockReturnValue({
      data: ["/src/auth.ts", "packages/auth module.ts"],
    });
    request.mockResolvedValueOnce(Response.json({ status: "completed" }));
    render(
      <ChatRoom
        {...room}
        hasMoreMessages
        projectEmbeddingStatus="completed"
        initialMessages={[
          {
            id: "m",
            role: "assistant",
            content: "See the auth helper.",
            relatedFiles: ["src/auth.ts"],
            createdAt: new Date(),
          },
        ]}
      />,
    );
    expect(getSources).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Conversation sources" }),
    );
    expect(getSources).toHaveBeenCalledWith(
      { chatId: room.chatId },
      expect.objectContaining({ enabled: true }),
    );
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByRole("link")).toHaveLength(2);
    const search = screen.getByRole("searchbox", { name: "Search files" });
    fireEvent.change(search, { target: { value: "PACKAGES/" } });
    expect(dialog.getByRole("link")).toHaveAttribute(
      "href",
      "/code-viewer/repo?file=packages%2Fauth%20module.ts",
    );
    fireEvent.change(search, { target: { value: "missing.js" } });
    expect(screen.getByText(/No matching files/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("keeps conversation history in a drawer below the wide desktop breakpoint", () => {
    vi.stubGlobal("innerWidth", 1152);
    render(<ChatLanding projects={[]} chats={[]} />);
    expect(
      screen.queryByRole("complementary", { name: "Conversation history" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Open conversation history" }),
    );
    expect(screen.getByText("Saved conversations")).toBeVisible();
  });

  it("allows collapsing history on a wide desktop", () => {
    vi.stubGlobal("innerWidth", 1440);
    render(<ChatLanding projects={[]} chats={[]} />);
    expect(
      screen.getByRole("complementary", { name: "Conversation history" }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Collapse history sidebar" }),
    );
    expect(screen.queryByText("Saved conversations")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Expand history sidebar" }),
    );
    expect(screen.getByText("Saved conversations")).toBeVisible();
  });

  it("opens and dismisses mobile history without replacing the draft", () => {
    vi.stubGlobal("innerWidth", 375);
    render(<ChatLanding projects={[]} chats={[]} />);
    fireEvent.change(input(), { target: { value: "A follow-up" } });
    expect(screen.queryByText("Saved conversations")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Open conversation history" }),
    );
    expect(screen.getByRole("dialog", { name: "Conversations" })).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Close conversation history" }),
    );
    expect(input()).toHaveValue("A follow-up");
  });

  it("keeps Stop available while composing, and Enter cannot interrupt the reply", () => {
    const onSubmit = vi.fn();
    const onStop = vi.fn();
    const props = { value: "A follow-up", onChange: vi.fn(), onSubmit, onStop };
    const { rerender } = render(<ChatInput {...props} isLoading />);
    enter();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Stop generating response" }),
    );
    expect(onStop).toHaveBeenCalledOnce();
    rerender(<ChatInput {...props} isLoading={false} />);
    expect(input()).toHaveValue("A follow-up");
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    enter();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("keeps the first prompt editable when the index is no longer ready", async () => {
    request.mockResolvedValueOnce(Response.json({ status: "pending" }));
    stashPendingChatPrompt("test-chat", "Locate the router");
    render(<ChatRoom {...room} projectEmbeddingStatus="pending" />);
    await waitFor(() => expect(input()).toHaveValue("Locate the router"));
    expect(send()).toBeDisabled();
    enter();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe("/api/embeddings?projectId=repo");
  });

  it("rechecks a disconnected indexing stream and enables sending on partial coverage", async () => {
    const close = vi.fn();
    let disconnect: () => void;
    vi.stubGlobal(
      "EventSource",
      class {
        close = close;
        set onerror(fn: () => void) {
          disconnect = fn;
        }
      },
    );
    request
      .mockResolvedValueOnce(Response.json({ status: "processing" }))
      .mockResolvedValueOnce(Response.json({ status: "partial" }));
    render(
      <ChatRoom
        {...room}
        projectEmbeddingStatus="processing"
        initialQuestion="Where is auth?"
      />,
    );
    await waitFor(() => expect(disconnect).toBeDefined());
    expect(send()).toBeDisabled();
    vi.useFakeTimers();
    try {
      await act(async () => {
        disconnect();
        await vi.advanceTimersByTimeAsync(3000);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(close).toHaveBeenCalled();
    expect(send()).toBeEnabled();
    expect(input()).toHaveValue("Where is auth?");
  });

  it("passes the focused file with the first message, then retries a rejected turn as a regeneration", async () => {
    request
      .mockResolvedValueOnce(Response.json({ status: "completed" }))
      .mockResolvedValueOnce(
        Response.json({ code: "rate_limited" }, { status: 429 }),
      )
      .mockResolvedValueOnce(
        Response.json({ code: "rate_limited" }, { status: 429 }),
      );
    render(
      <ChatRoom
        {...room}
        projectEmbeddingStatus="completed"
        initialFilePath="src/api.ts"
      />,
    );
    expect(input()).toHaveValue(
      'Explain the role and key functions in "src/api.ts".',
    );
    enter();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(JSON.parse(String(request.mock.calls[1][1]?.body)).messages).toEqual(
      [
        {
          role: "user",
          content: 'Explain the role and key functions in "src/api.ts".',
        },
      ],
    );
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({
      chatId: room.chatId,
      mode: "project",
      projectId: "repo",
      filePath: "src/api.ts",
      trigger: "submit-message",
    });
    fireEvent.click(retry);
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toMatchObject({
      trigger: "regenerate-message",
      filePath: "src/api.ts",
    });
    await screen.findByRole("alert");
  });
});
