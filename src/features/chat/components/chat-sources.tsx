"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileCode2, Files, Search } from "lucide-react";
import { trpc } from "@/src/lib/trpc/client";
import { Button } from "@/src/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/src/shared/components/ui/dialog";
import type { ExportableMessage } from "../lib/export-markdown";
import { normalizeSourcePath } from "../lib/citations";

interface ChatSourcesProps {
  chatId: string;
  projectId: string;
  messages: ExportableMessage[];
  hasMore: boolean;
}

// The dialog content mounts on demand. Most conversations already have all
// their sources in memory, including citations from an in-progress reply.
function SourceList({
  chatId,
  projectId,
  messages,
  hasMore,
}: ChatSourcesProps) {
  const [query, setQuery] = useState("");
  const older = trpc.chat.getSources.useQuery(
    { chatId },
    { enabled: hasMore, staleTime: 60000 },
  );
  const paths = useMemo(() => {
    const files = new Set<string>();
    const add = (file: string) => {
      const path = normalizeSourcePath(file);
      if (path) files.add(path);
    };
    for (const m of messages) {
      if (m.role === "assistant") m.relatedFiles?.forEach(add);
    }
    if (hasMore) older.data?.forEach(add);
    return Array.from(files).sort((a, b) => a.localeCompare(b));
  }, [messages, hasMore, older.data]);
  const term = query.trim().toLowerCase();
  const matches = paths.filter((file) => file.toLowerCase().includes(term));

  return (
    <>
      <div className="px-5 pt-5">
        <DialogTitle className="font-gv-display text-xl tracking-tight">
          Conversation sources
        </DialogTitle>
        <DialogDescription className="mt-1">
          Open a referenced file in the code viewer.
        </DialogDescription>
        <div className="bg-muted/70 mt-4 flex items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-indigo-500">
          <Search
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search files"
            placeholder="Search by file or folder"
            className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm"
          />
        </div>
      </div>
      <div className="min-h-0 overflow-y-auto px-3 pb-3">
        {hasMore && older.isLoading && (
          <p role="status" className="text-muted-foreground p-3 text-sm">
            Loading earlier sources…
          </p>
        )}
        {hasMore && older.isError && (
          <p role="alert" className="p-3 text-sm">
            Couldn’t load earlier sources.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void older.refetch()}
            >
              Retry
            </button>
          </p>
        )}
        {!matches.length &&
          !(hasMore && (older.isLoading || older.isError)) && (
            <p
              role="status"
              className="text-muted-foreground px-3 py-6 text-center text-sm"
            >
              {term
                ? "No matching files. Try a shorter path."
                : "No files were referenced in these answers."}
            </p>
          )}
        {matches.map((file) => {
          const split = file.lastIndexOf("/");
          return (
            <Link
              key={file}
              href={`/code-viewer/${projectId}?file=${encodeURIComponent(file)}`}
              prefetch={false}
              aria-label={`Open ${file}`}
              className="group hover:bg-muted flex items-center gap-3 rounded-xl px-3 py-2.5 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
            >
              <FileCode2 className="size-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium break-all">
                  {file.slice(split + 1)}
                </span>
                {split >= 0 && (
                  <span className="text-muted-foreground block text-xs break-all">
                    {file.slice(0, split)}
                  </span>
                )}
              </span>
              <ArrowUpRight className="text-muted-foreground size-4 shrink-0 opacity-60 group-hover:opacity-100" />
            </Link>
          );
        })}
      </div>
    </>
  );
}

export function ChatSources(props: ChatSourcesProps) {
  if (
    !props.hasMore &&
    !props.messages.some(
      (m) => m.role === "assistant" && m.relatedFiles?.length,
    )
  )
    return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Conversation sources"
          className="size-9 rounded-lg p-0 sm:w-auto sm:px-3"
        >
          <Files />
          <span className="hidden sm:inline">Sources</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid max-h-[min(76dvh,36rem)] w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-2xl p-0">
        <SourceList {...props} />
      </DialogContent>
    </Dialog>
  );
}
