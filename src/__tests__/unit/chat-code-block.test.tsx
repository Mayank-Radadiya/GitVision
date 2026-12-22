import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const loadLanguageMock = vi.fn(async (lang: string) => {
  void lang;
});
const codeToTokensMock = vi.fn((code: string, opts: { lang: string }) => {
  void code;
  void opts;
  return {
    tokens: [
      [
        {
          content: "const",
          offset: 0,
          htmlStyle: { color: "#D73A49", "--shiki-dark": "#F97583" },
        },
        { content: " x = 1;", offset: 5, htmlStyle: { color: "#24292E" } },
      ],
    ],
  };
});

vi.mock(
  "@/src/features/projects/components/project-view/code-viewer/highlight",
  () => ({
    getOrInitHighlighter: vi.fn(async () => ({
      getLoadedLanguages: () => ["typescript"],
      loadLanguage: loadLanguageMock,
      codeToTokens: codeToTokensMock,
    })),
  }),
);

import { beforeEach } from "vitest";
import { CodeBlock } from "@/src/features/chat/components/code-block";

beforeEach(() => {
  loadLanguageMock.mockClear();
  codeToTokensMock.mockClear();
});

describe("CodeBlock", () => {
  it("renders Shiki tokens as React elements with language label and line wrap toggle", async () => {
    const { container } = render(
      <CodeBlock language="ts" className="language-ts">
        {"const x = 1;"}
      </CodeBlock>,
    );

    expect(container.querySelector("pre code.language-ts")).not.toBeNull();
    expect(screen.getByText("ts")).toBeInTheDocument();

    await waitFor(() => {
      expect(container.querySelectorAll(".chat-shiki-token").length).toBe(2);
    });

    const wrapBtn = screen.getByRole("button", { name: /line wrapping/i });
    expect(wrapBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(wrapBtn);
    expect(wrapBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("copies code to clipboard and shows copied feedback", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <CodeBlock language="text" className="language-text">
        {"echo hello\n"}
      </CodeBlock>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy code block" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("echo hello");
      expect(screen.getByText("Copied")).toBeInTheDocument();
    });
  });

  it.each([
    ["c#", "csharp"],
    ["C#", "csharp"],
    ["c++", "cpp"],
    ["cc", "cpp"],
    ["f#", "fsharp"],
    ["objective-c", "objective-c"],
    ["obj-c", "objective-c"],
    ["objective-c++", "objective-cpp"],
    ["vb.net", "vb"],
    ["shell-session", "shellsession"],
    ["golang", "go"],
    ["py3", "python"],
    ["svg", "xml"],
    ["cfg", "ini"],
  ])("normalizes %s fence language to Shiki canonical id %s", async (rawLang, expectedLang) => {
    const { container } = render(
      <CodeBlock language={rawLang} className={`language-${rawLang}`}>
        {`int x = 1; // ${rawLang}`}
      </CodeBlock>,
    );

    await waitFor(() => {
      expect(loadLanguageMock).toHaveBeenCalledWith(expectedLang);
      expect(codeToTokensMock).toHaveBeenCalledWith(
        `int x = 1; // ${rawLang}`,
        expect.objectContaining({ lang: expectedLang }),
      );
      expect(container.querySelectorAll(".chat-shiki-token").length).toBe(2);
    });
  });
});
