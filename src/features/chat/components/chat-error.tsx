"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  CreditCard,
  FolderX,
  MessageSquareOff,
  RotateCcw,
  ServerCrash,
  ShieldAlert,
  Timer,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/src/shared/components/ui/button";
import type { ChatErrorInfo } from "@/src/shared/lib/chat-errors";

const ERROR_ICONS: Partial<Record<ChatErrorInfo["code"], LucideIcon>> = {
  rate_limited: Timer,
  out_of_credits: CreditCard,
  timeout: Clock,
  project_not_found: FolderX,
  chat_not_found: MessageSquareOff,
  unauthorized: ShieldAlert,
  network: WifiOff,
  model_error: ServerCrash,
  server_error: ServerCrash,
};

interface ChatErrorCardProps {
  error: ChatErrorInfo;
  onRetry: () => void;
  retryDisabled?: boolean;
  onDismiss?: () => void;
  projectId?: string | null;
}

/**
 * Categorized error banner for the chat. Shows the real server message and a
 * "Try again" action only when retrying is safe (e.g. not for credit/404s).
 */
export function ChatErrorCard({
  error,
  onRetry,
  retryDisabled,
  onDismiss,
  projectId,
}: ChatErrorCardProps) {
  const Icon = ERROR_ICONS[error.code] ?? AlertTriangle;

  return (
    <div className="px-4 pb-2" role="alert">
      <div className="border-destructive/30 bg-destructive/5 text-destructive mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <Icon className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 leading-snug">
            <span className="font-semibold">{error.title}:</span>{" "}
            <span className="text-foreground/85">{error.message}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {error.code === "out_of_credits" && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
            >
              <Link href="/settings">View credits</Link>
            </Button>
          )}
          {error.code === "project_not_ready" && projectId && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
            >
              <Link href={`/dashboard/user-project/${projectId}`}>
                View index status
              </Link>
            </Button>
          )}
          {error.code === "unauthorized" && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
            >
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          {error.retryable && (
            <Button
              type="button"
              disabled={retryDisabled}
              onClick={onRetry}
              size="sm"
              variant="outline"
              className="h-7 cursor-pointer gap-1 px-2.5 text-xs"
            >
              <RotateCcw className="h-3 w-3" />
              Try again
            </Button>
          )}
          {onDismiss && (
            <Button
              type="button"
              onClick={onDismiss}
              size="icon"
              variant="ghost"
              aria-label="Dismiss error"
              className="text-muted-foreground hover:text-foreground h-7 w-7 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
