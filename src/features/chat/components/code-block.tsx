"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy, FileCode2, WrapText } from "lucide-react";
import type { BundledLanguage, ThemedToken } from "shiki";
import { cn } from "@/shared/lib/utils";
import { getOrInitHighlighter } from "@/src/features/projects/components/project-view/code-viewer/highlight";

interface CodeBlockProps {
  children: ReactNode;
  language?: string;
  className?: string;
  isStreaming?: boolean;
}

const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  py3: "python",
  python3: "python",
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  "shell-session": "shellsession",
  "sh-session": "shellsession",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  rs: "rust",
  rb: "ruby",
  go: "go",
  golang: "go",
  kt: "kotlin",
  cs: "csharp",
  csx: "csharp",
  "c#": "csharp",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hxx: "cpp",
  h: "c",
  "f#": "fsharp",
  fs: "fsharp",
  "objective-c": "objective-c",
  objectivec: "objective-c",
  objc: "objective-c",
  "obj-c": "objective-c",
  "objective-c++": "objective-cpp",
  "obj-c++": "objective-cpp",
  "objc++": "objective-cpp",
  "vb.net": "vb",
  vbnet: "vb",
  dos: "bat",
  mk: "makefile",
  svg: "xml",
  jinja2: "jinja",
  ml: "ocaml",
  cfg: "ini",
  conf: "ini",
  gql: "graphql",
  ps1: "powershell",
  pwsh: "powershell",
  sol: "solidity",
  ex: "elixir",
  exs: "elixir",
  pl: "perl",
  patch: "diff",
  env: "dotenv",
  dockerfile: "docker",
  gitignore: "text",
  plain: "text",
  plaintext: "text",
  txt: "text",
};

function extractText(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (!node) return "";
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && "props" in node) {
    const el = node as { props: { children?: ReactNode } };
    return extractText(el.props.children);
  }
  return "";
}

function normalizeLang(raw: string): string {
  const clean = raw.trim().toLowerCase();
  return LANG_ALIASES[clean] ?? clean;
}

// Bounded in-memory token cache so scrolling or re-rendering long chats is instant.
const MAX_TOKEN_CACHE = 120;
const tokenCache = new Map<string, ThemedToken[][]>();

function cacheTokens(key: string, lines: ThemedToken[][]): void {
  if (tokenCache.size >= MAX_TOKEN_CACHE) {
    const oldest = tokenCache.keys().next().value;
    if (oldest !== undefined) tokenCache.delete(oldest);
  }
  tokenCache.set(key, lines);
}

export function CodeBlock({
  children,
  language,
  className,
  isStreaming = false,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const rawLang = language || className?.replace(/^language-/, "") || "";
  const resolvedLang = normalizeLang(rawLang);
  const textContent = useMemo(
    () => extractText(children).replace(/\n$/, ""),
    [children],
  );
  const lineCount = useMemo(
    () => (textContent ? textContent.split("\n").length : 0),
    [textContent],
  );
  const cacheKey = `${resolvedLang}::${textContent}`;
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(
    () => tokenCache.get(cacheKey) ?? null,
  );

  useEffect(() => {
    const cached = tokenCache.get(cacheKey);
    if (cached) {
      setTokens(cached);
      return;
    }

    if (!resolvedLang || resolvedLang === "text" || !textContent) {
      setTokens(null);
      return;
    }

    let cancelled = false;

    const run = async () => {
      try {
        const highlighter = await getOrInitHighlighter();
        const loaded = highlighter.getLoadedLanguages();
        if (!loaded.includes(resolvedLang)) {
          try {
            await highlighter.loadLanguage(resolvedLang as BundledLanguage);
          } catch {
            if (!cancelled) setTokens(null);
            return;
          }
        }

        const result = highlighter.codeToTokens(textContent, {
          lang: resolvedLang as BundledLanguage,
          themes: {
            light: "github-light",
            dark: "github-dark",
          },
          defaultColor: "light",
        });

        // Defer LRU cache writes while tokens are still streaming to avoid
        // thrashing the cache with ephemeral partial code snapshots.
        if (!isStreaming) {
          cacheTokens(cacheKey, result.tokens);
        }
        if (!cancelled) setTokens(result.tokens);
      } catch {
        if (!cancelled) setTokens(null);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [cacheKey, resolvedLang, textContent, isStreaming]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textContent);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      setCopied(true);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      // Clipboard API can fail on insecure/unfocused documents.
    }
  };

  return (
    <div className="group/code border-border bg-muted/40 dark:bg-card relative my-3 overflow-hidden rounded-xl border">
      {/* Header */}
      <div className="border-border bg-muted/60 dark:bg-muted/30 flex items-center justify-between gap-2 border-b px-3.5 py-1.5">
        <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
          <FileCode2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate font-mono text-[11px] font-medium tracking-wide uppercase">
            {rawLang || "text"}
          </span>
          {lineCount > 1 && (
            <span className="text-muted-foreground/70 hidden font-mono text-[11px] sm:inline">
              · {lineCount} lines
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setWrap((prev) => !prev)}
            aria-label={wrap ? "Disable line wrapping" : "Enable line wrapping"}
            aria-pressed={wrap}
            className={cn(
              "text-muted-foreground hover:bg-background/70 hover:text-foreground flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors",
              wrap && "bg-background text-foreground",
            )}
          >
            <WrapText className="h-3 w-3" />
            <span className="hidden sm:inline">Wrap</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? "Code copied to clipboard" : "Copy code block"}
            className="text-muted-foreground hover:bg-background/70 hover:text-foreground flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">
                  Copied
                </span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code content — rendered via React elements (no dangerouslySetInnerHTML) */}
      <div className="overflow-x-auto px-4 py-3 text-[13px] leading-[1.65]">
        <pre className={cn("font-mono", wrap && "break-words whitespace-pre-wrap")}>
          <code className={cn("text-foreground", className)}>
            {tokens
              ? tokens.map((line, lineIdx) => (
                  <span key={lineIdx} className="block min-h-[1.3em]">
                    {line.length === 0
                      ? "\n"
                      : line.map((token, tokIdx) => (
                          <span
                            key={tokIdx}
                            className="chat-shiki-token"
                            style={
                              token.htmlStyle as React.CSSProperties | undefined
                            }
                          >
                            {token.content}
                          </span>
                        ))}
                  </span>
                ))
              : children}
          </code>
        </pre>
      </div>
    </div>
  );
}
