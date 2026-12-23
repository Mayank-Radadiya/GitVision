"use client";

import { useRef, useEffect, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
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
  placeholder?: string;
  className?: string;
}

export function ChatInput({
  value = "",
  onChange,
  onSubmit,
  onStop,
  isLoading,
  disabled = false,
  placeholder = "Ask anything...",
  className,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nearLimit = value.length > MAX_CHAT_MESSAGE_CHARS * 0.75;
  const overLimit = value.length > MAX_CHAT_MESSAGE_CHARS;

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  }, [value]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const canSend = !disabled && !overLimit && value.trim().length > 0;

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  return (
    <div
      className={cn(
        "border-border bg-card rounded-2xl border shadow-xs transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-blue-500/50 focus-within:ring-2 focus-within:ring-blue-500/12 dark:border-white/[0.08] dark:bg-[#15151a] dark:focus-within:border-blue-400/45 dark:focus-within:ring-blue-500/15",
        overLimit && "border-destructive focus-within:border-destructive focus-within:ring-destructive/15",
        className,
      )}
    >
      <div className="flex items-end gap-2 p-2">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholder}
          rows={1}
          aria-label="Message input"
          className="placeholder:text-muted-foreground/70 max-h-55 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm leading-relaxed outline-none disabled:cursor-not-allowed disabled:opacity-50"
        />
        {isLoading && !value.trim() && onStop ? (
          <Button
            type="button"
            onClick={onStop}
            size="icon"
            variant="secondary"
            aria-label="Stop generating response"
            className="text-foreground hover:bg-destructive/10 hover:text-destructive h-9 w-9 shrink-0 cursor-pointer rounded-xl transition-colors"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            size="icon"
            aria-label="Send message"
            className={cn(
              "h-9 w-9 shrink-0 cursor-pointer rounded-xl transition-colors",
              canSend
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "bg-muted text-muted-foreground",
            )}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="border-border/50 text-muted-foreground flex items-center justify-between border-t px-3.5 py-1.5 text-[11px]">
        <span className="flex items-center gap-2">
          <span>
            <kbd className="bg-muted rounded px-1 py-0.5 font-mono text-[10px]">
              Enter
            </kbd>{" "}
            to send
          </span>
          <span className="hidden sm:inline">
            ·{" "}
            <kbd className="bg-muted rounded px-1 py-0.5 font-mono text-[10px]">
              Shift+Enter
            </kbd>{" "}
            new line
          </span>
        </span>
        {nearLimit && (
          <span
            className={cn(
              "font-mono tabular-nums",
              overLimit ? "text-destructive font-medium" : "text-muted-foreground",
            )}
          >
            {value.length.toLocaleString()} /{" "}
            {MAX_CHAT_MESSAGE_CHARS.toLocaleString()}
          </span>
        )}
      </div>
    </div>
  );
}
