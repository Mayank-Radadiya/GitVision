import { createContext, useContext, useState, type ReactNode } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  preferences: {
    data: { themePreference: "light" },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  },
  balance: {
    data: undefined as number | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
  history: {
    data: undefined as
      | {
          items: {
            id: string;
            reason: string;
            delta: number;
            balanceAfter: number;
            createdAt: Date;
          }[];
          nextOffset: number | null;
        }
      | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  },
  saving: false,
  saveFailed: false,
  mutate: vi.fn(),
  setData: vi.fn(),
  setTheme: vi.fn(),
  onSaved: undefined as ((result: { theme: string }) => void) | undefined,
}));
const ThemeContext = createContext({
  theme: "dark",
  setTheme: (_value: string) => {},
});
vi.mock("next-themes", () => ({ useTheme: () => useContext(ThemeContext) }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ isLoaded: true, user: { id: "user_1" } }),
}));
vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/src/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ user: { getPreferences: { setData: state.setData } } }),
    project: { getCredits: { useQuery: () => state.balance } },
    user: {
      getPreferences: { useQuery: () => state.preferences },
      getCreditHistory: { useQuery: () => state.history },
      setThemePreference: {
        useMutation: (options: {
          onSuccess: (result: { theme: string }) => void;
        }) => {
          state.onSaved = options.onSuccess;
          return {
            isPending: state.saving,
            isError: state.saveFailed,
            mutate: state.mutate,
          };
        },
      },
    },
  },
}));
vi.mock("@/shared/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    disabled,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    disabled: boolean;
    children: ReactNode;
  }) => (
    <select
      aria-label="Theme preference"
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      disabled={disabled}
    >
      {children}
    </select>
  ),
  SelectContent: ({ children }: { children: ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
}));

import CreditsUsageSection from "@/src/features/user/components/settings/CreditsUsageSection";
import ThemePreferenceSection from "@/src/features/user/components/settings/ThemePreferenceSection";
import SavedThemePreference from "@/src/features/user/components/settings/SavedThemePreference";

function Themes({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState("dark");
  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme(value) {
          state.setTheme(value);
          setTheme(value);
        },
      }}
    >
      {children}
      <span data-testid="current-theme">{theme}</span>
    </ThemeContext.Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.preferences = {
    data: { themePreference: "light" },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  };
  state.balance = {
    data: undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
  state.history = {
    data: undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
  state.saving = false;
  state.saveFailed = false;
  state.mutate.mockImplementation(() => {
    state.saving = true;
  });
  state.preferences.refetch.mockResolvedValue({
    data: { themePreference: "light" },
    isError: false,
  });
});

describe("saved theme initialization and selection", () => {
  it("applies the account theme from the provider without mounting Settings", async () => {
    render(
      <Themes>
        <SavedThemePreference />
      </Themes>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("current-theme")).toHaveTextContent("light"),
    );
    expect(state.setTheme).toHaveBeenCalledOnce();
  });

  it("does not revert a selection to stale server data while saving or after refetch", async () => {
    const tree = (
      <Themes>
        <SavedThemePreference />
        <ThemePreferenceSection />
      </Themes>
    );
    const { rerender } = render(tree);
    await waitFor(() =>
      expect(screen.getByRole("combobox")).toHaveValue("light"),
    );
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "dark" },
    });
    expect(state.mutate).toHaveBeenCalledWith({ theme: "dark" });
    expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
    expect(screen.getByRole("combobox")).toBeDisabled();
    state.preferences = {
      ...state.preferences,
      data: { themePreference: "light" },
    };
    rerender(
      <Themes>
        <SavedThemePreference />
        <ThemePreferenceSection />
      </Themes>,
    );
    expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
    act(() => state.onSaved?.({ theme: "dark" }));
    expect(state.setData).toHaveBeenCalledWith(undefined, {
      themePreference: "dark",
    });
  });
});

describe("honest credit read states", () => {
  it("shows loading states without inventing a zero balance or empty activity", () => {
    state.balance.isPending = true;
    state.history.isPending = true;
    render(<CreditsUsageSection />);
    expect(screen.getByLabelText("Loading credit balance")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Loading credit activity"),
    ).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(
      screen.queryByText("No credit activity yet."),
    ).not.toBeInTheDocument();
  });

  it("shows independent failed reads with working retry buttons", () => {
    state.balance.isError = true;
    state.history.isError = true;
    render(<CreditsUsageSection />);
    expect(
      screen.getByText("Unable to load your credit balance."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Unable to load your credit activity."),
    ).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(
      screen.queryByText("No credit activity yet."),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry balance" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry activity" }));
    expect(state.balance.refetch).toHaveBeenCalledOnce();
    expect(state.history.refetch).toHaveBeenCalledOnce();
  });

  it("distinguishes an unavailable balance from a genuine zero and empty ledger", () => {
    state.history.data = { items: [], nextOffset: null };
    const { rerender } = render(<CreditsUsageSection />);
    expect(
      screen.getByText("Your credit balance is unavailable."),
    ).toBeInTheDocument();
    state.balance.data = 0;
    rerender(<CreditsUsageSection />);
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("No credit activity yet.")).toBeInTheDocument();
  });

  it("renders human labels for grant, spend, and refund reasons", () => {
    state.balance.data = 91;
    state.history.data = {
      nextOffset: null,
      items: [
        {
          id: "1",
          reason: "signup_grant",
          delta: 100,
          balanceAfter: 100,
          createdAt: new Date(),
        },
        {
          id: "2",
          reason: "project_creation",
          delta: -10,
          balanceAfter: 90,
          createdAt: new Date(),
        },
        {
          id: "3",
          reason: "chat_turn",
          delta: 1,
          balanceAfter: 91,
          createdAt: new Date(),
        },
      ],
    };
    render(<CreditsUsageSection />);
    expect(screen.getByText("Welcome credits")).toBeInTheDocument();
    expect(screen.getByText("Project creation")).toBeInTheDocument();
    expect(screen.getByText("Chat message refund")).toBeInTheDocument();
    expect(screen.queryByText("signup_grant")).not.toBeInTheDocument();
  });
});
