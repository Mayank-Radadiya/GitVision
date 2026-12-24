"use client";

/**
 * Code Viewer — command bar (breadcrumbs + direct code actions).
 */

import { memo, useMemo, useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  PanelLeft,
  PanelRight,
  PanelRightClose,
  Search,
  WrapText,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import type { FileIndexState } from "@/src/lib/file-index-state";
import IndexDot from "./index-dot";

export interface FileFacts {
  lines: number;
  bytes: number;
  chunks: number;
  tokens: number;
  indexState: FileIndexState;
  status: string;
}

interface CodeCommandBarProps {
  filePath: string;
  content: string;
  githubUrl?: string;
  facts: FileFacts;
  indexLabel: string;
  onSelectFolder: (prefix: string) => void;
  railOpen: boolean;
  onToggleRail: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  wrap: boolean;
  onToggleWrap: () => void;
  findOpen: boolean;
  onToggleFind: () => void;
  actions: ReactNode;
}

interface BreadcrumbSegment {
  name: string;
  key: string;
  prefix: string | null;
}

function CodeCommandBar({
  filePath,
  content,
  githubUrl,
  facts,
  indexLabel,
  onSelectFolder,
  railOpen,
  onToggleRail,
  rightOpen,
  onToggleRight,
  wrap,
  onToggleWrap,
  findOpen,
  onToggleFind,
  actions,
}: CodeCommandBarProps) {
  const [copied, setCopied] = useState(false);

  const breadcrumb = useMemo<BreadcrumbSegment[]>(() => {
    const parts = filePath.split("/").filter(Boolean);
    const segments: BreadcrumbSegment[] = [];
    let prefix = "";
    parts.forEach((part, index) => {
      prefix += `/${part}`;
      if (index < parts.length - 1) {
        segments.push({ name: part, key: prefix, prefix: `${prefix}/` });
      } else {
        segments.push({ name: part, key: prefix, prefix: null });
      }
    });
    return segments;
  }, [filePath]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    const fileName = filePath.split("/").pop() || "file.txt";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const githubFileUrl = githubUrl
    ? `${githubUrl.replace(/\/$/, "")}/blob/HEAD/${filePath
        .split("/")
        .filter(Boolean)
        .map(encodeURIComponent)
        .join("/")}`
    : null;

  return (
    <div className="border-border bg-card flex h-10 min-w-0 shrink-0 items-center gap-1.5 border-b px-2">
      {!railOpen && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleRail}
              aria-label="Show file explorer"
              className="text-muted-foreground hover:text-foreground h-7 w-7 shrink-0"
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Show explorer (⌘B)</TooltipContent>
        </Tooltip>
      )}

      {/* ─── Breadcrumbs ───────────────────────────────────────────────── */}
      <nav
        aria-label="File location"
        className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden"
      >
        {breadcrumb.map((segment) =>
          segment.prefix === null ? (
            <span
              key={segment.key}
              aria-current="page"
              className="text-foreground min-w-0 truncate font-mono text-xs font-medium"
            >
              {segment.name}
            </span>
          ) : (
            <span key={segment.key} className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => onSelectFolder(segment.prefix as string)}
                title={`Filter ${segment.prefix}`}
                className="text-muted-foreground hover:text-foreground cursor-pointer truncate rounded px-1 py-0.5 font-mono text-xs transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {segment.name}
              </button>
              <ChevronRight
                className="text-muted-foreground/50 h-3 w-3 shrink-0"
                aria-hidden="true"
              />
            </span>
          ),
        )}
      </nav>

      {/* ─── Index dot indicator ───────────────────────────────────────── */}
      <div
        className="hidden shrink-0 items-center gap-1.5 pr-1 whitespace-nowrap xl:flex"
        title={indexLabel}
      >
        <IndexDot
          state={facts.indexState}
          chunks={facts.chunks}
          tokens={facts.tokens}
          status={facts.status}
        />
        <span className="text-muted-foreground text-[11px]">{indexLabel}</span>
      </div>

      {/* ─── Actions ───────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleFind}
              aria-pressed={findOpen}
              aria-label="Find in file"
              className={cn(
                "text-muted-foreground hover:text-foreground h-7 w-7",
                findOpen && "bg-accent text-foreground",
              )}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Find in file</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleWrap}
              aria-pressed={wrap}
              aria-label="Toggle word wrap"
              className={cn(
                "text-muted-foreground hover:text-foreground h-7 w-7",
                wrap && "bg-accent text-foreground",
              )}
            >
              <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Word wrap</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void handleCopy()}
              aria-label="Copy file contents"
              className="text-muted-foreground hover:text-foreground h-7 w-7"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{copied ? "Copied" : "Copy file"}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleDownload}
              aria-label="Download file"
              className="text-muted-foreground hover:text-foreground hidden h-7 w-7 sm:inline-flex"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Download</TooltipContent>
        </Tooltip>

        {githubFileUrl && (
          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href={githubFileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open file on GitHub"
                className="text-muted-foreground hover:text-foreground hover:bg-accent hidden h-7 w-7 items-center justify-center rounded-md transition-colors sm:inline-flex"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </TooltipTrigger>
            <TooltipContent>Open on GitHub</TooltipContent>
          </Tooltip>
        )}

        {actions}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleRight}
              aria-pressed={rightOpen}
              aria-label={rightOpen ? "Hide Ask and Outline panel" : "Show Ask and Outline panel"}
              className={cn(
                "text-muted-foreground hover:text-foreground h-7 w-7",
                rightOpen && "bg-accent text-foreground",
              )}
            >
              {rightOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{rightOpen ? "Hide panel (T)" : "Ask & Outline (T)"}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

export default memo(CodeCommandBar);
