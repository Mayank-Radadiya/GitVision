import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  loaded: true,
  create: vi.fn(),
  oauth: vi.fn(),
  verify: vi.fn(),
  reset: vi.fn(),
  prepare: vi.fn(),
  active: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("@clerk/nextjs/legacy", () => ({
  useSignIn: () => ({
    isLoaded: state.loaded,
    signIn: {
      create: state.create,
      authenticateWithRedirect: state.oauth,
      attemptFirstFactor: state.verify,
      resetPassword: state.reset,
    },
    setActive: state.active,
  }),
  useSignUp: () => ({
    isLoaded: state.loaded,
    signUp: {
      create: state.create,
      authenticateWithRedirect: state.oauth,
      attemptEmailAddressVerification: state.verify,
      prepareEmailAddressVerification: state.prepare,
    },
    setActive: state.active,
  }),
}));
vi.mock("@clerk/nextjs/errors", () => ({
  isClerkAPIResponseError: () => false,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () =>
    new URLSearchParams({
      redirect_url: "/create-project?url=https%3A%2F%2Fgithub.com%2Fa%2Fb",
    }),
}));
vi.mock("@/src/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

import {
  authPath,
  getReturnPath,
  validateReturnPath,
} from "@/src/features/auth/return-path";
import { useSignInLogic } from "@/src/features/auth/components/sign-in/use-signIn";
import { useSignUpLogic } from "@/src/features/auth/components/sign-up/use-signUp";
import { useResetPasswordLogic } from "@/src/features/auth/components/reset-password/use-resetPassword";
import toast from "react-hot-toast";

const destination = "/create-project?url=https%3A%2F%2Fgithub.com%2Fa%2Fb";
const event = { preventDefault() {} } as React.FormEvent<HTMLFormElement>;

beforeEach(() => {
  vi.clearAllMocks();
  state.loaded = true;
  state.create.mockResolvedValue({
    status: "complete",
    createdSessionId: "session_1",
  });
  state.verify.mockResolvedValue({
    status: "complete",
    createdSessionId: "session_1",
  });
  state.reset.mockResolvedValue({
    status: "complete",
    createdSessionId: "session_1",
  });
});

describe("local auth return paths", () => {
  it("preserves encoded project intent across auth links", () => {
    expect(validateReturnPath(destination)).toBe(destination);
    expect(
      getReturnPath(
        new URLSearchParams(
          new URL(authPath("/sign-up", destination), "https://example.test")
            .search,
        ),
      ),
    ).toBe(destination);
    expect(validateReturnPath("/dashboard#activity")).toBe(
      "/dashboard#activity",
    );
  });
  it.each([
    "https://evil.test/x",
    "//evil.test",
    "///evil.test",
    "/\\evil.test",
    "/%2f%2fevil.test",
    "/%255cevil.test",
    "/%250aevil.test",
    "/\nevil.test",
    "javascript:alert(1)",
    " /dashboard",
    "/sign-in?redirect_url=/dashboard",
    "/x/../sign-up",
    "/%ZZ",
    "",
  ])("rejects unsafe destinations: %s", (value) => {
    expect(validateReturnPath(value)).toBeNull();
    expect(getReturnPath(new URLSearchParams({ redirect_url: value }))).toBe(
      "/dashboard",
    );
  });
});

describe("auth loading and status transitions", () => {
  it("always clears sign-in loading when Clerk is unavailable", async () => {
    state.loaded = false;
    const { result } = renderHook(useSignInLogic);
    await act(() =>
      result.current.handleSignIn({ email: "a@b.com", password: "password" }),
    );
    expect(result.current.isLoading).toBe(false);
    expect(state.create).not.toHaveBeenCalled();
  });
  it("always clears email verification loading when Clerk is unavailable", async () => {
    state.loaded = false;
    const { result } = renderHook(useSignUpLogic);
    await act(() => result.current.handleVerify(event));
    expect(result.current.isLoading).toBe(false);
    expect(state.verify).not.toHaveBeenCalled();
  });
  it("clears Google redirect loading on success and preserves the callback path", async () => {
    const { result } = renderHook(useSignInLogic);
    await act(() => result.current.handleGoogleSignIn());
    expect(result.current.isLoading).toBe(false);
    expect(state.oauth).toHaveBeenCalledWith(
      expect.objectContaining({
        redirectUrl: authPath("/sso-callback", destination),
        redirectUrlComplete: destination,
      }),
    );
  });
  it("continues sign-in at the validated destination", async () => {
    const { result } = renderHook(useSignInLogic);
    await act(() =>
      result.current.handleSignIn({ email: "a@b.com", password: "password" }),
    );
    expect(state.replace).toHaveBeenCalledWith(destination);
  });
  it("offers an additional verification continuation for MFA instead of treating it as bad credentials", async () => {
    state.create.mockResolvedValue({ status: "needs_second_factor" });
    const { result } = renderHook(useSignInLogic);
    await act(() =>
      result.current.handleSignIn({ email: "a@b.com", password: "password" }),
    );
    expect(result.current.needsVerification).toBe(true);
    expect(state.active).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("Multi-factor"),
    );
  });
  it("keeps sign-up email verification on the same destination", async () => {
    const { result } = renderHook(useSignUpLogic);
    await act(() => result.current.handleVerify(event));
    expect(state.replace).toHaveBeenCalledWith(destination);
  });
  it("does not claim sign-up verification is complete for missing requirements", async () => {
    state.verify.mockResolvedValue({ status: "missing_requirements" });
    const { result } = renderHook(useSignUpLogic);
    await act(() => result.current.handleVerify(event));
    expect(result.current.needsRequirements).toBe(true);
    expect(state.active).not.toHaveBeenCalled();
    expect(state.replace).not.toHaveBeenCalled();
  });
  it.each(["needs_first_factor", "needs_second_factor", "complete", null])(
    "does not advance password-reset verification on status %s",
    async (status) => {
      state.verify.mockResolvedValue({ status });
      const { result } = renderHook(useResetPasswordLogic);
      await act(() => result.current.handleVerify(event));
      expect(result.current.isEmailVerified).toBe(false);
      expect(result.current.isLoading).toBe(false);
    },
  );
  it("advances password reset only after needs_new_password", async () => {
    state.verify.mockResolvedValue({ status: "needs_new_password" });
    const { result } = renderHook(useResetPasswordLogic);
    await act(() => result.current.handleVerify(event));
    expect(result.current.isEmailVerified).toBe(true);
  });
  it("continues MFA after resetting a password without activating an incomplete session", async () => {
    state.reset.mockResolvedValue({ status: "needs_second_factor" });
    const { result } = renderHook(useResetPasswordLogic);
    await act(() =>
      result.current.handlePasswordReset({
        password: "password123!",
        confirmPassword: "password123!",
      }),
    );
    expect(result.current.needsVerification).toBe(true);
    expect(state.active).not.toHaveBeenCalled();
    expect(state.replace).not.toHaveBeenCalled();
  });
});
