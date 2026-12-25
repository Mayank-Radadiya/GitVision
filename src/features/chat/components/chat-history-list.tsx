"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData } from "@tanstack/react-query";
import {
  FolderGit2,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  MessagesSquare,
  ListFilter,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { trpc } from "@/src/lib/trpc/client";
import { Input } from "@/src/shared/components/ui/input";
import { Button } from "@/src/shared/components/ui/button";

import { Skeleton } from "@/src/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { ChatActionsMenu } from "./chat-actions-menu";
import { formatChatPreview } from "../lib/preview";
import { groupChatsByDate } from "../lib/date-groups";

export interface HistoryChatItem {
  id: string;
  title: string;
  type: string;
  projectId: string | null;
  projectName?: string | null;
  messageCount?: number | null;
  previewSnippet?: string | null;
  /** Legacy fallback field for backwards compatibility with older callers/tests. */
  lastMessagePreview?: string | null;
  lastMessageRole?: string | null;
  updatedAt: Date | string;
}

export interface ChatHistoryListProps {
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

export const ChatHistoryList = memo(function ChatHistoryList({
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
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [renamedTitles, setRenamedTitles] = useState<Record<string, string>>(
    {},
  );
  const [searchFocused, setSearchFocused] = useState(false);
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const initialDataUpdatedAtRef = useRef<number | undefined>(
    initialChats !== undefined ? Date.now() : undefined,
  );

  const utils = trpc.useUtils();

  // Debounce search input by 250ms to avoid spamming tRPC on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(id);
  }, [searchInput]);

  // Bind `/` (outside inputs/textareas/selects/contentEditable) to focus search.
  // Intentionally leaves Cmd/Ctrl+K untouched.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      ) {
        return;
      }
      if (searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
      staleTime: 30_000,
      placeholderData: keepPreviousData,
      ...(isDefaultFilter && initialChats !== undefined
        ? {
            initialData: {
              items: initialChats.map((c) => ({
                id: c.id,
                title: c.title,
                type: c.type,
                projectId: c.projectId,
                projectName: c.projectName ?? null,
                messageCount: c.messageCount ?? 0,
                previewSnippet:
                  c.previewSnippet ?? formatChatPreview(c.lastMessagePreview),
                lastMessageRole: c.lastMessageRole ?? null,
                updatedAt:
                  c.updatedAt instanceof Date
                    ? c.updatedAt
                    : new Date(c.updatedAt),
              })),
              nextCursor: initialNextCursor,
              nextCursorId: initialNextCursorId,
            },
            initialDataUpdatedAt: initialDataUpdatedAtRef.current,
          }
        : {}),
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
    if (!query.data || query.isPlaceholderData) return;

    // Reconcile optimistic rename overlays only once server data confirms the
    // matching title — never wipe in-flight optimistic renames on unrelated refetches.
    setRenamedTitles((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next = { ...prev };
      for (const item of query.data.items) {
        if (item.id in next && item.title === next[item.id]) {
          delete next[item.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    // Clear confirmed deletions once server data no longer contains those IDs.
    setDeletedIds((prev) => {
      if (prev.size === 0) return prev;
      const serverIds = new Set(query.data.items.map((item) => item.id));
      let changed = false;
      const next = new Set(prev);
      for (const id of prev) {
        if (!serverIds.has(id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (seededCursorKeyRef.current !== filterKey) {
      seededCursorKeyRef.current = filterKey;
      setCursorState({
        cursor: query.data.nextCursor,
        cursorId: query.data.nextCursorId ?? null,
      });
      setLoadMoreError(null);
    }
  }, [query.data, query.isPlaceholderData, filterKey]);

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

  const groupedItems = useMemo(
    () => groupChatsByDate(items, undefined, { useUtc: !hasMounted }),
    [items, hasMounted],
  );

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
    <div className={cn("flex min-h-0 flex-col gap-2.5", className)}>
      {/* Search */}
      <div className="relative">
        {query.isFetching && query.isPlaceholderData ? (
          <Loader2 className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin" />
        ) : (
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
        )}
        <Input
          ref={searchInputRef}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder="Search conversations"
          aria-label="Search conversations"
          className="h-9 rounded-lg pr-8 pl-8 text-xs transition-colors sm:text-sm dark:border-white/[0.08] dark:bg-[#1e1e24]/80 dark:placeholder:text-zinc-500"
        />
        {searchInput ? (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          !searchFocused && (
            <kbd
              aria-hidden="true"
              className="border-border/80 bg-background/80 text-muted-foreground pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none sm:inline-block dark:border-white/[0.09] dark:bg-[#15151a] dark:text-zinc-500"
            >
              /
            </kbd>
          )
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="Filter conversations by mode"
          className="bg-muted flex flex-1 items-center justify-between rounded-lg p-0.5 dark:bg-[#1e1e24]/90"
        >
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
              aria-pressed={typeFilter === tab.id}
              onClick={() => {
                setTypeFilter(tab.id);
                if (tab.id === "general") setProjectFilter("all");
              }}
              className={cn(
                "cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 ease-out",
                typeFilter === tab.id
                  ? "bg-background text-foreground shadow-2xs dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "text-muted-foreground hover:text-foreground dark:text-zinc-400 dark:hover:text-zinc-200",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {projects.length > 0 && typeFilter !== "general" && (
          <div className="relative">
            <ListFilter
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-2 left-2 size-4",
                projectFilter !== "all" && "text-indigo-500",
              )}
            />
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filter by project"
              title="Filter by project"
              className="[&>option]:bg-card [&>option]:text-foreground size-8 cursor-pointer appearance-none rounded-lg border bg-transparent text-transparent outline-none hover:border-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <option value="all">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {projectFilter !== "all" && (
          <button
            type="button"
            aria-label="Remove project filter"
            onClick={() => setProjectFilter("all")}
            className="flex max-w-full items-center gap-2 rounded-lg bg-indigo-500/10 px-2 py-1 text-xs text-indigo-700 dark:text-indigo-300"
          >
            <span className="truncate">
              {projects.find((p) => p.id === projectFilter)?.name ??
                "Selected project"}
            </span>
            <X className="size-3.5 shrink-0" />
          </button>
        )}
      </div>

      {/* Grouped list */}
      <div
        aria-busy={query.isFetching && query.isPlaceholderData}
        className={cn(
          "min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5 transition-opacity duration-150",
          query.isFetching && query.isPlaceholderData && "opacity-65",
        )}
      >
        {isInitialLoading ? (
          <div className="space-y-2 py-1" aria-label="Loading conversations">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton
                key={i}
                className="h-16 w-full rounded-xl dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : query.isError && items.length === 0 ? (
          <div className="border-border bg-muted/30 flex flex-col items-center gap-2 rounded-xl border px-4 py-6 text-center dark:border-white/[0.07] dark:bg-[#1e1e24]/40">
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
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <MessageSquare className="text-muted-foreground/50 h-5 w-5" />
            <p className="text-foreground text-xs font-medium">
              {hasFilters ? "No matching conversations" : "No chats yet"}
            </p>
            <p className="text-muted-foreground text-[11px]">
              {hasFilters
                ? "Try clearing your search or filters."
                : "Your first conversation will appear here."}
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
                className="mt-1 h-7 cursor-pointer text-xs text-indigo-500 hover:text-indigo-400"
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          groupedItems.map((group) => (
            <section
              key={group.label}
              aria-label={`${group.label} conversations`}
              className="space-y-1"
            >
              <h3
                suppressHydrationWarning
                className="text-muted-foreground px-2 pt-1 pb-0.5 text-xs font-medium dark:text-zinc-400"
              >
                {group.label}
              </h3>

              {group.items.map((chat) => {
                const isActive = chat.id === activeChatId;
                const resolvedProjectName =
                  chat.projectName ??
                  projects.find((p) => p.id === chat.projectId)?.name ??
                  null;
                const preview =
                  chat.previewSnippet ??
                  formatChatPreview(chat.lastMessagePreview);

                return (
                  <div
                    key={chat.id}
                    aria-busy={pendingDeleteIds.has(chat.id) || undefined}
                    className={cn(
                      "group flex items-start gap-1 rounded-xl border px-1.5 py-2.5 transition-[background-color,border-color,opacity] duration-150 ease-out",
                      pendingDeleteIds.has(chat.id) && "opacity-50",
                      isActive
                        ? "border-transparent bg-indigo-100/80 dark:bg-indigo-400/15"
                        : "border-transparent hover:bg-white dark:hover:bg-[#1e1e24]/80",
                    )}
                  >
                    <Link
                      href={`/chat/${chat.id}`}
                      aria-label={`Open chat ${chat.title}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => onNavigate?.()}
                      className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-1 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center",
                          chat.type === "project"
                            ? "text-indigo-500 dark:text-indigo-400"
                            : "text-muted-foreground dark:text-zinc-400",
                        )}
                      >
                        {chat.type === "project" ? (
                          <FolderGit2 className="h-3.5 w-3.5" />
                        ) : (
                          <MessagesSquare className="h-3.5 w-3.5" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-foreground line-clamp-2 text-[13px] leading-5 font-medium [overflow-wrap:anywhere]">
                          {chat.title}
                        </p>

                        {!compact && preview && (
                          <p className="text-muted-foreground line-clamp-1 text-xs leading-snug dark:text-zinc-400">
                            {preview}
                          </p>
                        )}

                        <div className="text-muted-foreground flex min-w-0 items-center gap-2 pt-0.5 text-[11px]">
                          <span
                            className="truncate"
                            title={resolvedProjectName ?? undefined}
                          >
                            {resolvedProjectName ||
                              (chat.messageCount
                                ? `${chat.messageCount} ${chat.messageCount === 1 ? "message" : "messages"}`
                                : "General")}
                          </span>
                          <time
                            suppressHydrationWarning
                            dateTime={new Date(chat.updatedAt).toISOString()}
                            className="ml-auto shrink-0 tabular-nums"
                          >
                            {formatDistanceToNow(new Date(chat.updatedAt), {
                              addSuffix: true,
                            })}
                          </time>
                        </div>
                      </div>
                    </Link>

                    <ChatActionsMenu
                      chatId={chat.id}
                      title={chat.title}
                      variant="row"
                      projectName={resolvedProjectName}
                      isActive={isActive}
                      onRenamed={(next) => {
                        setRenamedTitles((prev) => ({
                          ...prev,
                          [chat.id]: next,
                        }));
                        setExtraItems((prev) =>
                          prev.map((item) =>
                            item.id === chat.id
                              ? { ...item, title: next }
                              : item,
                          ),
                        );
                        if (isActive) onActiveRenamed?.(next);
                      }}
                      onRenameRollback={(previousTitle) => {
                        setRenamedTitles((prev) => {
                          const next = { ...prev };
                          delete next[chat.id];
                          return next;
                        });
                        setExtraItems((prev) =>
                          prev.map((item) =>
                            item.id === chat.id
                              ? { ...item, title: previousTitle }
                              : item,
                          ),
                        );
                        if (isActive) onActiveRenamed?.(previousTitle);
                      }}
                      onDeleteStart={() => {
                        setPendingDeleteIds((prev) => {
                          const next = new Set(prev);
                          next.add(chat.id);
                          return next;
                        });
                      }}
                      onDeleted={() => {
                        setPendingDeleteIds((prev) => {
                          const next = new Set(prev);
                          next.delete(chat.id);
                          return next;
                        });
                        setDeletedIds((prev) => {
                          const next = new Set(prev);
                          next.add(chat.id);
                          return next;
                        });
                        setExtraItems((prev) =>
                          prev.filter((item) => item.id !== chat.id),
                        );
                      }}
                      onDeleteRollback={() => {
                        setPendingDeleteIds((prev) => {
                          const next = new Set(prev);
                          next.delete(chat.id);
                          return next;
                        });
                        setDeletedIds((prev) => {
                          const next = new Set(prev);
                          next.delete(chat.id);
                          return next;
                        });
                      }}
                    />
                  </div>
                );
              })}
            </section>
          ))
        )}

        {loadingMore && (
          <div
            className="space-y-1.5 pt-1"
            aria-label="Loading more conversations"
          >
            {[1, 2].map((i) => (
              <Skeleton
                key={i}
                className="h-14 w-full rounded-xl dark:bg-white/[0.04]"
              />
            ))}
          </div>
        )}

        {loadMoreError && (
          <p className="text-destructive px-2 py-1 text-center text-xs">
            {loadMoreError}
          </p>
        )}

        {cursorState.cursor && (
          <div className="pt-1 pb-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
              className="h-8 w-full cursor-pointer gap-1.5 rounded-lg text-xs dark:border-white/[0.08] dark:bg-[#1e1e24]/60 dark:hover:bg-[#1e1e24]"
            >
              {loadingMore && <Loader2 className="h-3 w-3 animate-spin" />}
              Load more conversations
            </Button>
          </div>
        )}
      </div>
    </div>
  );
});
