import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const getByIdMock = vi.fn();
const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_1" }),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: () => notFoundMock(),
}));

vi.mock("@/src/lib/trpc/server", () => ({
  caller: {
    chat: {
      getById: (args: unknown) => getByIdMock(args),
    },
  },
}));

vi.mock("@/src/features/chat/components/chat-room", () => ({
  ChatRoom: () => null,
}));

import ChatDetailPage from "@/app/(main)/chat/[chatId]/page";

beforeEach(() => {
  getByIdMock.mockReset();
  notFoundMock.mockClear();
});

describe("ChatDetailPage error handling", () => {
  it("calls notFound on TRPCError NOT_FOUND", async () => {
    getByIdMock.mockRejectedValueOnce(
      new TRPCError({ code: "NOT_FOUND", message: "Chat not found" }),
    );

    await expect(
      ChatDetailPage({
        params: Promise.resolve({ chatId: "11111111-1111-4111-8111-111111111111" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("calls notFound on TRPCError BAD_REQUEST (invalid UUID)", async () => {
    getByIdMock.mockRejectedValueOnce(
      new TRPCError({ code: "BAD_REQUEST", message: "Invalid UUID" }),
    );

    await expect(
      ChatDetailPage({
        params: Promise.resolve({ chatId: "bad-id" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("rethrows unexpected TRPCError INTERNAL_SERVER_ERROR instead of returning 404", async () => {
    getByIdMock.mockRejectedValueOnce(
      new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB down" }),
    );

    await expect(
      ChatDetailPage({
        params: Promise.resolve({ chatId: "11111111-1111-4111-8111-111111111111" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("DB down");
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("rethrows non-tRPC errors instead of returning 404", async () => {
    getByIdMock.mockRejectedValueOnce(new Error("connection reset"));

    await expect(
      ChatDetailPage({
        params: Promise.resolve({ chatId: "11111111-1111-4111-8111-111111111111" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("connection reset");
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});
