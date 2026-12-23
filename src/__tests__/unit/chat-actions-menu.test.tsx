import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

type MutationCallbacks<TInput, TOutput> = {
  onMutate?: (vars: TInput) => unknown;
  onSuccess?: (data: TOutput, vars: TInput, ctx: unknown) => void;
  onError?: (err: Error, vars: TInput, ctx: unknown) => void;
};

let deletePending = false;
let deleteCallbacks: MutationCallbacks<{ chatId: string }, { deleted: boolean }> = {};
const deleteMutateMock = vi.fn();
const invalidateMock = vi.fn();
const toastErrorMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("react-hot-toast", () => ({
  default: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: (...args: unknown[]) => toastSuccessMock(...args),
  },
}));

vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      chat: {
        getAll: { invalidate: invalidateMock },
        getById: { fetch: vi.fn() },
        getMessages: { fetch: vi.fn() },
      },
    }),
    chat: {
      rename: {
        useMutation: () => ({
          isPending: false,
          mutate: vi.fn(),
        }),
      },
      delete: {
        useMutation: (opts: MutationCallbacks<{ chatId: string }, { deleted: boolean }>) => {
          deleteCallbacks = opts;
          return {
            isPending: deletePending,
            mutate: (vars: { chatId: string }) => {
              deleteMutateMock(vars);
              deleteCallbacks.onMutate?.(vars);
            },
          };
        },
      },
    },
  },
}));

import { ChatActionsMenu } from "@/src/features/chat/components/chat-actions-menu";

beforeEach(() => {
  deletePending = false;
  deleteCallbacks = {};
  deleteMutateMock.mockReset();
  invalidateMock.mockReset();
  toastErrorMock.mockReset();
  toastSuccessMock.mockReset();
});

describe("ChatActionsMenu delete flow", () => {
  it("calls onDeleteStart immediately and defers onDeleted until server confirms", async () => {
    const onDeleteStart = vi.fn();
    const onDeleted = vi.fn();
    const onDeleteRollback = vi.fn();

    render(
      <ChatActionsMenu
        chatId="11111111-1111-4111-8111-111111111111"
        title="Auth Flow"
        variant="row"
        onDeleteStart={onDeleteStart}
        onDeleted={onDeleted}
        onDeleteRollback={onDeleteRollback}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: 'Actions for chat "Auth Flow"',
    });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);

    const deleteItem = await screen.findByRole("menuitem", { name: "Delete" });
    fireEvent.click(deleteItem);

    const confirmBtn = await screen.findByRole("button", {
      name: "Delete chat",
    });
    fireEvent.click(confirmBtn);

    expect(deleteMutateMock).toHaveBeenCalledWith({
      chatId: "11111111-1111-4111-8111-111111111111",
    });
    expect(onDeleteStart).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();

    // Simulate server error: dialog must stay open showing inline alert and rollback.
    deleteCallbacks.onError?.(
      new Error("Database unavailable"),
      { chatId: "11111111-1111-4111-8111-111111111111" },
      undefined,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Database unavailable",
      );
    });
    expect(onDeleteRollback).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();

    // Simulate retry succeeding.
    deleteCallbacks.onSuccess?.(
      { deleted: true },
      { chatId: "11111111-1111-4111-8111-111111111111" },
      undefined,
    );

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
      expect(invalidateMock).toHaveBeenCalledTimes(1);
    });
  });

  it("shows inline alert and rolls back when server reports deleted: false", async () => {
    const onDeleted = vi.fn();
    const onDeleteRollback = vi.fn();

    render(
      <ChatActionsMenu
        chatId="11111111-1111-4111-8111-111111111111"
        title="Missing Thread"
        variant="row"
        onDeleted={onDeleted}
        onDeleteRollback={onDeleteRollback}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: 'Actions for chat "Missing Thread"',
    });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete chat" }),
    );

    deleteCallbacks.onSuccess?.(
      { deleted: false },
      { chatId: "11111111-1111-4111-8111-111111111111" },
      undefined,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Chat not found");
    });
    expect(onDeleteRollback).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
