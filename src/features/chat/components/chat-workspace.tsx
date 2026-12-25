"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { History, PanelLeftClose, PanelLeftOpen, Plus, X } from "lucide-react";
import { Button } from "@/src/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import {
  ChatHistoryList,
  type ChatHistoryListProps,
} from "./chat-history-list";

interface ChatWorkspaceProps {
  history: ChatHistoryListProps;
  header?: ReactNode;
  actions?: ReactNode;
  newChat?: ReactNode;
  children: ReactNode;
}

export function ChatWorkspace({
  history,
  header,
  actions,
  newChat,
  children,
}: ChatWorkspaceProps) {
  const [expanded, setExpanded] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [desktop, setDesktop] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const sync = () => {
      setDesktop(query.matches);
      if (query.matches) setDrawer(false);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const start = newChat ?? (
    <Button asChild size="sm" variant="outline" className="rounded-lg text-xs">
      <Link href="/chat" aria-label="New chat">
        <Plus className="size-3.5" />
        New chat
      </Link>
    </Button>
  );

  return (
    <div className="bg-background flex h-[var(--app-viewport-height,100dvh)] min-w-0 overflow-hidden dark:bg-[#0f0f12]">
      {desktop && expanded && (
        <aside
          aria-label="Conversation history"
          className="border-border hidden w-72 shrink-0 flex-col border-r bg-[#f5f7fb] px-4 pt-3.5 pb-4 xl:flex dark:border-white/[0.07] dark:bg-[#15151a]"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-gv-display text-base font-semibold tracking-tight">
              Conversations
            </h2>
            {start}
          </div>
          <ChatHistoryList {...history} className="min-h-0 flex-1" />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            "flex min-h-15 shrink-0 items-center gap-1.5 px-3 py-2.5 sm:gap-2 md:px-5",
            header && "border-border border-b dark:border-white/[0.07]",
          )}
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="hidden size-9 xl:inline-flex"
            aria-label={
              expanded ? "Collapse history sidebar" : "Expand history sidebar"
            }
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
          {header ?? (
            <div className="text-muted-foreground flex-1 text-sm font-medium">
              <span className="hidden xl:inline">New conversation</span>
            </div>
          )}
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger asChild>
              <Button
                variant="ghost"
                size={header ? "icon" : "sm"}
                aria-label="Open conversation history"
                className="xl:hidden"
              >
                <History />
                {!header && "Conversations"}
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-xs" />
              <Dialog.Content
                aria-describedby={undefined}
                className="bg-card fixed inset-y-0 right-0 z-50 flex w-[min(92vw,23rem)] flex-col p-4 shadow-2xl outline-none dark:bg-[#15151a]"
              >
                <div className="mb-4 flex items-center gap-2">
                  <Dialog.Title className="font-gv-display flex-1 text-base font-semibold">
                    Conversations
                  </Dialog.Title>
                  {start}
                  <Dialog.Close asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Close conversation history"
                    >
                      <X />
                    </Button>
                  </Dialog.Close>
                </div>
                <ChatHistoryList
                  {...history}
                  onNavigate={() => setDrawer(false)}
                  className="min-h-0 flex-1"
                />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          {header && !expanded && (
            <div className="hidden xl:block">{start}</div>
          )}
          {actions}
        </header>
        {children}
      </div>
    </div>
  );
}
