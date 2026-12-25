"use client";

import {
  useRef,
  useEffect,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowUp, Loader2, Square } from "lucide-react";
import { Button } from "@/src/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { MAX_CHAT_MESSAGE_CHARS } from "@/src/lib/validation/schemas";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  isLoading: boolean;
  disabled?: boolean;
  sendDisabled?: boolean;
  placeholder?: string;
  toolbar?: ReactNode;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  onStop,
  isLoading,
  disabled = false,
  sendDisabled = false,
  placeholder = "Ask anything...",
  toolbar,
  inputRef,
}: ChatInputProps) {
  const isLanding = Boolean(toolbar);
  const localRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? localRef;
  const nearLimit = value.length > MAX_CHAT_MESSAGE_CHARS * 0.75;
  const overLimit = value.length > MAX_CHAT_MESSAGE_CHARS;
  const canSend =
    !isLoading &&
    !disabled &&
    !sendDisabled &&
    !overLimit &&
    Boolean(value.trim());

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    if (!isLanding && window.matchMedia?.("(pointer: fine)")?.matches) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [textareaRef, isLanding]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (canSend) onSubmit();
  };

  return (
    <div
      className={cn(
        "bg-card rounded-[24px] border border-slate-300/85 shadow-[0_2px_4px_rgba(34,40,83,0.04),0_16px_36px_-16px_rgba(34,40,83,0.17)] focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-500/10 motion-safe:transition-[border-color,box-shadow] dark:border-white/15 dark:bg-[#191920] dark:shadow-[0_12px_36px_-16px_#0009] dark:focus-within:border-indigo-400",
        overLimit &&
          "border-destructive focus-within:border-destructive focus-within:ring-destructive/15",
      )}
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={placeholder}
        rows={toolbar ? 3 : 1}
        aria-label="Message input"
        aria-invalid={overLimit}
        className={cn(
          "placeholder:text-muted-foreground block max-h-[min(30dvh,220px)] w-full resize-none bg-transparent px-5 pt-4 pb-2 text-base leading-6 outline-none disabled:opacity-60",
          toolbar ? "min-h-24 sm:px-6 sm:pt-5 sm:text-[17px]" : "min-h-12",
        )}
      />
      <div className="flex items-end gap-2 px-3 pt-1 pb-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 self-center">
          {toolbar ?? (
            <span className="text-muted-foreground px-2 text-xs">
              {isLoading ? (
                "You can draft your next question."
              ) : sendDisabled ? (
                "Waiting for the index"
              ) : (
                <>
                  Enter to send
                  <span className="ml-4 hidden sm:inline">
                    Shift + Enter for a new line
                  </span>
                </>
              )}
            </span>
          )}
          {nearLimit && (
            <span
              role="status"
              className={cn(
                "ml-auto px-1 text-xs tabular-nums",
                overLimit ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {value.length.toLocaleString()} /{" "}
              {MAX_CHAT_MESSAGE_CHARS.toLocaleString()}
            </span>
          )}
        </div>
        {isLoading && onStop ? (
          <Button
            type="button"
            onClick={onStop}
            size="icon"
            variant="secondary"
            aria-label="Stop generating response"
            className="size-10 cursor-pointer rounded-full"
          >
            <Square className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            size="icon"
            aria-label="Send message"
            className="disabled:bg-muted disabled:text-muted-foreground size-10 cursor-pointer rounded-full bg-[#5148d7] text-white shadow-sm hover:bg-indigo-700 disabled:opacity-100"
          >
            {isLoading ? (
              <Loader2 className="motion-safe:animate-spin" />
            ) : (
              <ArrowUp className="size-5" />
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
