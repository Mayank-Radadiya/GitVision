import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AskOutlinePanel from "@/src/features/projects/components/project-view/code-viewer/ask-outline-panel";
import { ChatMessage } from "@/src/features/chat/components/chat-message";
import { ChatErrorCard } from "@/src/features/chat/components/chat-error";
import { CHAT_ERROR_META } from "@/src/shared/lib/chat-errors";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  refetch: vi.fn(),
  invalidate: vi.fn(),
  balance: 10,
}));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ chat: { getAll: { invalidate: mocks.invalidate } } }),
    chat: { create: { useMutation: () => ({ mutateAsync: mocks.create }) } },
    project: {
      getCredits: {
        useQuery: () => ({ data: mocks.balance, refetch: mocks.refetch }),
      },
    },
  },
}));

const request = vi.fn<typeof fetch>();
const props = {
  projectId: "repo",
  activeFilePath: "/src/auth.ts",
  activeFileContent: "export const auth = true;",
  activeFileLanguage: "typescript",
  selectedRange: { start: 2, end: 4 },
  onClearRange: vi.fn(),
  availablePaths: new Set(["/src/auth.ts"]),
  askDisabledReason: null,
  activeTab: "ask" as const,
  onTabChange: vi.fn(),
  onJumpToCitation: vi.fn(),
  onJumpToLine: vi.fn(),
  onClose: vi.fn(),
  pendingQuestion: null,
  onPendingQuestionHandled: vi.fn(),
};
const input = () => screen.getByRole("textbox");
function ask(text = "Explain authentication") {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: "Enter" });
}
function successStream() {
  const chunks = [
    { type: "start", messageId: "reply" },
    { type: "text-start", id: "text" },
    { type: "text-delta", id: "text", delta: "Use `src/auth.ts:2`." },
    { type: "text-end", id: "text" },
    { type: "finish", finishReason: "stop" },
  ];
  return new Response(
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") +
      "data: [DONE]\n\n",
    {
      headers: {
        "Content-Type": "text/event-stream",
        "x-vercel-ai-ui-message-stream": "v1",
      },
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  request.mockReset();
  mocks.balance = 10;
  mocks.create.mockReset().mockResolvedValue({ id: "durable-chat" });
  vi.stubGlobal("fetch", request);
  HTMLElement.prototype.scrollTo = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("inline Ask durable conversations", () => {
  it("creates exactly one durable chat before a paid turn and carries the question and file context", async () => {
    let resolveCreate!: (value: { id: string }) => void;
    mocks.create.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    request.mockResolvedValue(successStream());
    render(<AskOutlinePanel {...props} />);
    ask();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText("Opening conversation…")).toBeVisible();
    resolveCreate({ id: "durable-chat" });
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body).toMatchObject({
      chatId: "durable-chat",
      projectId: "repo",
      filePath: "/src/auth.ts",
      lineRange: { start: 2, end: 4 },
    });
    expect(body.messages[0].content).toBe(
      "Explain authentication\n\nContext: /src/auth.ts:2-4",
    );
    expect(
      await screen.findByRole("link", { name: "Continue in Chat" }),
    ).toHaveAttribute("href", "/chat/durable-chat");
    expect(screen.getByText("Conversation saved in Chat")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(
      screen.queryByRole("link", { name: "Continue in Chat" }),
    ).not.toBeInTheDocument();
  });
  it("retains the question if opening the durable chat fails and offers a retry before any paid request", async () => {
    mocks.create.mockRejectedValueOnce(
      new Error("Your account is still being set up. Try again."),
    );
    request.mockResolvedValue(successStream());
    render(<AskOutlinePanel {...props} />);
    ask();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "still being set up",
    );
    expect(input()).toHaveValue("Explain authentication");
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: "Continue in Chat" }),
    ).toHaveAttribute("href", "/chat/durable-chat");
    expect(request).toHaveBeenCalledOnce();
  });
  it("retries a failed turn with the original selection even after the active file changes", async () => {
    request.mockImplementation(async () =>
      Response.json({ code: "model_error" }, { status: 500 }),
    );
    const { rerender } = render(<AskOutlinePanel {...props} />);
    ask();
    await screen.findByRole("alert");
    rerender(
      <AskOutlinePanel
        {...props}
        activeFilePath="/other.ts"
        selectedRange={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({
      chatId: "durable-chat",
      trigger: "regenerate-message",
      filePath: "/src/auth.ts",
      lineRange: { start: 2, end: 4 },
    });
  });
  it("preserves Shift+Enter and composition and links directly to credit recovery", () => {
    const { rerender } = render(<AskOutlinePanel {...props} />);
    fireEvent.change(input(), { target: { value: "A question" } });
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.balance = 0;
    rerender(<AskOutlinePanel {...props} selectedRange={null} />);
    expect(screen.getByRole("link", { name: "View credits" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(input()).toBeDisabled();
  });
  it("starts a separate durable conversation when the panel changes projects", async () => {
    mocks.create
      .mockResolvedValueOnce({ id: "first-chat" })
      .mockResolvedValueOnce({ id: "second-chat" });
    request.mockImplementation(async () => successStream());
    const { rerender } = render(<AskOutlinePanel {...props} />);
    ask();
    await screen.findByRole("link", { name: "Continue in Chat" });
    rerender(<AskOutlinePanel {...props} projectId="other-project" />);
    expect(
      screen.queryByRole("link", { name: "Continue in Chat" }),
    ).not.toBeInTheDocument();
    ask("Explain the new project");
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({
      chatId: "second-chat",
      projectId: "other-project",
    });
  });
});

describe("citation and error UI", () => {
  it("links exact retrieved paths and lines without nested anchors or arbitrary app links", () => {
    const { container } = render(
      <ChatMessage
        role="assistant"
        projectId="repo"
        relatedFiles={["src/auth.ts"]}
        content={
          "Read `src/auth.ts:2-4`, [`src/auth.ts:2`](src/auth.ts:2), and [fake](missing.ts:1)."
        }
      />,
    );
    expect(
      screen.getByRole("link", { name: "View src/auth.ts:2-4 in code viewer" }),
    ).toHaveAttribute("href", "/code-viewer/repo?file=src%2Fauth.ts&line=2-4");
    expect(container.querySelector("a a")).toBeNull();
    expect(
      screen.queryByRole("link", { name: "fake" }),
    ).not.toBeInTheDocument();
  });
  it("offers index status and safe retries for a repository that is not ready", () => {
    const retry = vi.fn();
    render(
      <ChatErrorCard
        error={{
          code: "project_not_ready",
          ...CHAT_ERROR_META.project_not_ready,
        }}
        projectId="repo"
        onRetry={retry}
        retryDisabled
      />,
    );
    expect(
      screen.getByRole("link", { name: "View index status" }),
    ).toHaveAttribute("href", "/dashboard/user-project/repo");
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
  });
});
