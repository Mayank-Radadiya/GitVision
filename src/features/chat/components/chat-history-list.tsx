"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  FolderGit2,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { trpc } from "@/src/lib/trpc/client";
import { Input } from "@/src/shared/components/ui/input";
import { Button } from "@/src/shared/components/ui/button";
import { Badge } from "@/src/shared/components/ui/badge";
import { Skeleton } from "@/src/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { ChatActionsMenu } from "./chat-actions-menu";

export interface HistoryChatItem {
  id: string;
  title: string;
  type: string;
  projectId: string | null;
  projectName?: string | null;
  messageCount?: number | null;
  lastMessagePreview?: string | null;
  lastMessageRole?: string | null;
  updatedAt: Date | string;
}

interface ChatHistoryListProps {
  activeChatId?: string;
  initialChats?: HistoryChatItem[];
  initialNextCursor?: string | null;
  initialNextCursorId?: string | null;
  projects?: Array<{ id: string; name: string }>;
  compact?: boolean;
  onNavigate?: () => void;
  onActiveRenamed?: (title: string) => void;
  className?: string;
}

const PAGE_SIZE = 20;

export function ChatHistoryList({
  activeChatId,
  initialChats,
  initialNextCursor = null,
  initialNextCursorId = null,
  projects = [],
  compact = false,
  onNavigate,
  onActiveRenamed,
  className,
}: ChatHistoryListProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "project" | "general">(
    "all",
  );
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [extraItems, setExtraItems] = useState<HistoryChatItem[]>([]);
  const [cursorState, setCursorState] = useState<{
    cursor: string | null;
    cursorId: string | null;
  }>({ cursor: initialNextCursor, cursorId: initialNextCursorId });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [renamedTitles, setRenamedTitles] = useState<Record<string, string>>(
    {},
  );

  const utils = trpc.useUtils();

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => clearTimeout(id);
  }, [searchInput]);

  const filterKey = `${typeFilter}|${projectFilter}|${debouncedSearch}`;
  const lastFilterKeyRef = useRef(filterKey);
  const seededCursorKeyRef = useRef<string | null>(null);
  const loadMoreRequestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const isDefaultFilter =
    typeFilter === "all" && projectFilter === "all" && !debouncedSearch;

  const query = trpc.chat.getAll.useQuery(
    {
      type: typeFilter,
      ...(projectFilter !== "all" ? { projectId: projectFilter } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      limit: PAGE_SIZE,
    },
    {
      staleTime: 10_000,
    },
  );

  // Reset pagination only when the active filter changes, never on background
  // refetches (e.g. window focus or rename invalidation), so loaded pages stay open.
  useEffect(() => {
    if (lastFilterKeyRef.current !== filterKey) {
      lastFilterKeyRef.current = filterKey;
      seededCursorKeyRef.current = null;
      loadMoreRequestIdRef.current += 1;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setExtraItems([]);
      setCursorState(
        isDefaultFilter && !query.data && initialChats !== undefined
          ? { cursor: initialNextCursor, cursorId: initialNextCursorId }
          : { cursor: null, cursorId: null },
      );
      setLoadMoreError(null);
    }
  }, [
    filterKey,
    isDefaultFilter,
    query.data,
    initialChats,
    initialNextCursor,
    initialNextCursorId,
  ]);

  useEffect(() => {
    if (!query.data) return;
    // Drop local rename overlays once fresh server data arrives so header
    // renames are never shadowed by an older row-level rename overlay.
    setRenamedTitles({});
    if (seededCursorKeyRef.current !== filterKey) {
      seededCursorKeyRef.current = filterKey;
      setCursorState({
        cursor: query.data.nextCursor,
        cursorId: query.data.nextCursorId ?? null,
      });
      setLoadMoreError(null);
    }
  }, [query.data, filterKey]);

  const baseItems: HistoryChatItem[] = useMemo(() => {
    if (query.data?.items) return query.data.items;
    if (isDefaultFilter && initialChats) return initialChats;
    return [];
  }, [query.data, isDefaultFilter, initialChats]);

  const items = useMemo(() => {
    const seen = new Set<string>();
    const combined: HistoryChatItem[] = [];
    for (const item of [...baseItems, ...extraItems]) {
      if (deletedIds.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(
        renamedTitles[item.id]
          ? { ...item, title: renamedTitles[item.id] }
          : item,
      );
    }
    return combined;
  }, [baseItems, extraItems, deletedIds, renamedTitles]);

  const handleLoadMore = async () => {
    if (!cursorState.cursor || loadingMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    const requestFilterKey = filterKey;
    const requestId = ++loadMoreRequestIdRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await utils.chat.getAll.fetch({
        type: typeFilter,
        ...(projectFilter !== "all" ? { projectId: projectFilter } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        limit: PAGE_SIZE,
        cursor: cursorState.cursor,
        ...(cursorState.cursorId ? { cursorId: cursorState.cursorId } : {}),
      });
      if (
        loadMoreRequestIdRef.current !== requestId ||
        lastFilterKeyRef.current !== requestFilterKey
      ) {
        return;
      }
      // Mark this filter's cursor as owned by pagination so a late initial
      // page-1 query.data response cannot overwrite page 2's cursor.
      seededCursorKeyRef.current = requestFilterKey;
      setExtraItems((prev) => [...prev, ...page.items]);
      setCursorState({
        cursor: page.nextCursor,
        cursorId: page.nextCursorId ?? null,
      });
    } catch {
      if (
        loadMoreRequestIdRef.current === requestId &&
        lastFilterKeyRef.current === requestFilterKey
      ) {
        setLoadMoreError("Could not load more conversations. Try again.");
      }
    } finally {
      if (loadMoreRequestIdRef.current === requestId) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  const hasFilters = !isDefaultFilter;
  const isInitialLoading =
    query.isLoading && !(isDefaultFilter && initialChats !== undefined);

  return (
    <div className={cn("flex min-h-0 flex-col gap-3", className)}>
      {/* Search */}
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={
            compact
              ? "Search chats or messages..."
              : "Search titles, projects, or messages..."
          }
          aria-label="Search conversations"
          className="h-9 pr-8 pl-8 text-xs sm:text-sm"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-0.5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "all", label: "All" },
            { id: "project", label: "Codebase" },
            { id: "general", label: "General" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setTypeFilter(tab.id);
              if (tab.id === "general") setProjectFilter("all");
            }}
            className={cn(
              "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              typeFilter === tab.id
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}

        {!compact && projects.length > 0 && typeFilter !== "general" && (
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter by project"
            className="border-border bg-card text-foreground ml-auto h-7 max-w-[160px] rounded-md border px-2 text-xs outline-none"
          >
            <option value="all">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* List */}
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {isInitialLoading ? (
          <div className="space-y-2 py-1" aria-label="Loading conversations">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : query.isError && items.length === 0 ? (
          <div className="border-border bg-muted/30 flex flex-col items-center gap-2 rounded-xl border px-4 py-6 text-center">
            <p className="text-muted-foreground text-xs">
              Could not load conversation history.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void query.refetch()}
              className="h-7 cursor-pointer gap-1.5 text-xs"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="border-border bg-muted/20 flex flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-8 text-center">
            <MessageSquare className="text-muted-foreground/50 h-5 w-5" />
            <p className="text-foreground text-xs font-medium">
              {hasFilters
                ? "No matching conversations"
                : "No conversations yet"}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {hasFilters
                ? "Try clearing your search or filters."
                : "Start a general or codebase chat to see it here."}
            </p>
            {hasFilters && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setTypeFilter("all");
                  setProjectFilter("all");
                }}
                className="mt-1 h-7 cursor-pointer text-xs"
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          items.map((chat) => {
            const isActive = chat.id === activeChatId;
            const resolvedProjectName =
              chat.projectName ??
              projects.find((p) => p.id === chat.projectId)?.name ??
              null;
            const preview = chat.lastMessagePreview?.trim() ?? "";

            return (
              <div
                key={chat.id}
                className={cn(
                  "group flex items-start gap-1.5 rounded-xl border px-2 py-2 transition-colors",
                  isActive
                    ? "border-primary/30 bg-primary/8"
                    : "hover:bg-muted/60 border-transparent",
                )}
              >
                <Link
                  href={`/chat/${chat.id}`}
                  aria-label={`Open chat ${chat.title}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onNavigate?.()}
                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-1 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                      chat.type === "project"
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {chat.type === "project" ? (
                      <FolderGit2 className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium sm:text-sm">
                        {chat.title}
                      </p>
                    </div>

                    {!compact && preview && (
                      <p className="text-muted-foreground line-clamp-1 text-xs">
                        {chat.lastMessageRole === "assistant" ? "AI: " : ""}
                        {preview}
                      </p>
                    )}

                    <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px]">
                      {resolvedProjectName && (
                        <Badge
                          variant="outline"
                          className="border-border max-w-[140px] truncate rounded px-1.5 py-0 font-mono text-[10px] font-normal"
                        >
                          {resolvedProjectName}
                        </Badge>
                      )}
                      {typeof chat.messageCount === "number" &&
                        chat.messageCount > 0 && (
                          <span className="tabular-nums">
                            {chat.messageCount}{" "}
                            {chat.messageCount === 1 ? "msg" : "msgs"}
                          </span>
                        )}
                      <span className="ml-auto shrink-0 text-[10px] tabular-nums">
                        {formatDistanceToNow(new Date(chat.updatedAt), {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                  </div>
                </Link>

                <ChatActionsMenu
                  chatId={chat.id}
                  title={chat.title}
                  variant="row"
                  isActive={isActive}
                  onRenamed={(next) => {
                    setRenamedTitles((prev) => ({ ...prev, [chat.id]: next }));
                    setExtraItems((prev) =>
                      prev.map((item) =>
                        item.id === chat.id ? { ...item, title: next } : item,
                      ),
                    );
                    if (isActive) onActiveRenamed?.(next);
                  }}
                  onDeleted={() => {
                    setDeletedIds((prev) => {
                      const next = new Set(prev);
                      next.add(chat.id);
                      return next;
                    });
                    setExtraItems((prev) =>
                      prev.filter((item) => item.id !== chat.id),
                    );
                  }}
                />
              </div>
            );
          })
        )}

        {loadMoreError && (
          <p className="text-destructive px-2 py-1 text-center text-xs">
            {loadMoreError}
          </p>
        )}

        {cursorState.cursor && (
          <div className="pt-2 pb-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
              className="h-8 w-full cursor-pointer gap-1.5 text-xs"
            >
              {loadingMore && <Loader2 className="h-3 w-3 animate-spin" />}
              Load more conversations
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
