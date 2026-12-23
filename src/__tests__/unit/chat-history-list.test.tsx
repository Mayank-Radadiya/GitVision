import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

type PageResult = {
  items: Array<{
    id: string;
    title: string;
    type: string;
    projectId: string | null;
    projectName: string | null;
    messageCount: number;
    lastMessagePreview: string | null;
    lastMessageRole: string | null;
    updatedAt: string;
  }>;
  nextCursor: string | null;
  nextCursorId: string | null;
};

let queryData: PageResult | undefined = undefined;
let queryIsPlaceholderData = false;
let queryIsFetching = false;
const fetchMock = vi.fn();

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/src/features/chat/components/chat-actions-menu", () => ({
  ChatActionsMenu: () => null,
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      chat: {
        getAll: {
          fetch: fetchMock,
        },
      },
    }),
    chat: {
      getAll: {
        useQuery: () => ({
          data: queryData,
          isLoading: queryData === undefined,
          isFetching: queryIsFetching,
          isPlaceholderData: queryIsPlaceholderData,
          isError: false,
          refetch: vi.fn(),
        }),
      },
    },
  },
}));

import { ChatHistoryList } from "@/src/features/chat/components/chat-history-list";

const page1Item = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "First Conversation",
  type: "general",
  projectId: null,
  projectName: null,
  messageCount: 2,
  lastMessagePreview: "hello",
  lastMessageRole: "user",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const page2Item = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Second Conversation",
  type: "general",
  projectId: null,
  projectName: null,
  messageCount: 1,
  lastMessagePreview: "world",
  lastMessageRole: "user",
  updatedAt: "2026-11-30T10:00:00.000Z",
};

beforeEach(() => {
  queryData = undefined;
  queryIsPlaceholderData = false;
  queryIsFetching = false;
  fetchMock.mockReset();
});

describe("ChatHistoryList pagination races", () => {
  it("does not let late initial query.data overwrite cursorState after Load More resolves", async () => {
    fetchMock.mockResolvedValueOnce({
      items: [page2Item],
      nextCursor: null,
      nextCursorId: null,
    });

    const { rerender } = render(
      <ChatHistoryList
        initialChats={[page1Item]}
        initialNextCursor="2026-12-01T10:00:00.000Z"
        initialNextCursorId={page1Item.id}
      />,
    );

    const loadMoreBtn = screen.getByRole("button", {
      name: "Load more conversations",
    });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(screen.getByText("Second Conversation")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Load more conversations" }),
      ).not.toBeInTheDocument();
    });

    // Now the initial page-1 trpc.chat.getAll query finally resolves with page 1's cursor.
    queryData = {
      items: [page1Item],
      nextCursor: "2026-12-01T10:00:00.000Z",
      nextCursorId: page1Item.id,
    };
    rerender(
      <ChatHistoryList
        initialChats={[page1Item]}
        initialNextCursor="2026-12-01T10:00:00.000Z"
        initialNextCursorId={page1Item.id}
      />,
    );

    expect(screen.getByText("Second Conversation")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more conversations" }),
    ).not.toBeInTheDocument();
  });

  it("ignores a stale Load More response after switching filters", async () => {
    let resolveLoadMore!: (val: PageResult) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<PageResult>((resolve) => {
          resolveLoadMore = resolve;
        }),
    );

    render(
      <ChatHistoryList
        initialChats={[page1Item]}
        initialNextCursor="2026-12-01T10:00:00.000Z"
        initialNextCursorId={page1Item.id}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Load more conversations" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Codebase" }));

    await act(async () => {
      resolveLoadMore({
        items: [page2Item],
        nextCursor: "2026-11-30T10:00:00.000Z",
        nextCursorId: page2Item.id,
      });
    });

    expect(screen.queryByText("Second Conversation")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more conversations" }),
    ).not.toBeInTheDocument();
  });

  it("ignores synchronous double-clicks on Load More", async () => {
    let resolveLoadMore!: (val: PageResult) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<PageResult>((resolve) => {
          resolveLoadMore = resolve;
        }),
    );

    render(
      <ChatHistoryList
        initialChats={[page1Item]}
        initialNextCursor="2026-12-01T10:00:00.000Z"
        initialNextCursorId={page1Item.id}
      />,
    );

    const btn = screen.getByRole("button", { name: "Load more conversations" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveLoadMore({
        items: [page2Item],
        nextCursor: null,
        nextCursorId: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Second Conversation")).toBeInTheDocument();
    });
  });

  it("restores initialNextCursor when switching back to All before initial query resolves", async () => {
    render(
      <ChatHistoryList
        initialChats={[page1Item]}
        initialNextCursor="2026-12-01T10:00:00.000Z"
        initialNextCursorId={page1Item.id}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Load more conversations" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Codebase" }));
    expect(
      screen.queryByRole("button", { name: "Load more conversations" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(
      screen.getByRole("button", { name: "Load more conversations" }),
    ).toBeInTheDocument();
  });

  it("ignores placeholderData so stale cursors do not poison the new filter", async () => {
    // Start on All with page 1 having a nextCursor.
    queryData = {
      items: [page1Item],
      nextCursor: "2026-12-01T10:00:00.000Z",
      nextCursorId: page1Item.id,
    };
    queryIsPlaceholderData = false;

    const { rerender } = render(<ChatHistoryList />);
    expect(
      screen.getByRole("button", { name: "Load more conversations" }),
    ).toBeInTheDocument();

    // Switch to Codebase while TanStack Query holds All's data as placeholderData.
    queryIsPlaceholderData = true;
    queryIsFetching = true;
    fireEvent.click(screen.getByRole("button", { name: "Codebase" }));
    expect(
      screen.queryByRole("button", { name: "Load more conversations" }),
    ).not.toBeInTheDocument();

    // Now Codebase resolves with a real cursor (no more pages -> null).
    queryData = {
      items: [page2Item],
      nextCursor: "2026-11-30T10:00:00.000Z",
      nextCursorId: page2Item.id,
    };
    queryIsPlaceholderData = false;
    queryIsFetching = false;
    rerender(<ChatHistoryList className="resolved" />);

    // Must seed Codebase's real cursor, not ignore it because placeholderData fired early.
    expect(
      screen.getByRole("button", { name: "Load more conversations" }),
    ).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
      nextCursorId: null,
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Load more conversations" }),
    );
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "project",
          cursor: "2026-11-30T10:00:00.000Z",
          cursorId: page2Item.id,
        }),
      );
    });
  });

  it("focuses search on `/` outside inputs and ignores `/` inside text inputs", () => {
    render(
      <div>
        <textarea aria-label="Composer" />
        <ChatHistoryList initialChats={[page1Item]} />
      </div>,
    );

    const search = screen.getByRole("textbox", { name: "Search conversations" });
    const composer = screen.getByRole("textbox", { name: "Composer" });

    composer.focus();
    fireEvent.keyDown(composer, { key: "/" });
    expect(document.activeElement).toBe(composer);

    composer.blur();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(search);
  });
});
