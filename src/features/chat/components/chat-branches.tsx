import { ArrowUpRight, Plus } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export function ChatBranches({
  prompts,
  onSelect,
  disabled,
  append = false,
}: {
  prompts: readonly string[];
  onSelect: (prompt: string) => void;
  disabled?: boolean;
  append?: boolean;
}) {
  const Action = append ? Plus : ArrowUpRight;
  return (
    <div
      className="mx-auto mt-6 w-full max-w-xl"
      role="group"
      aria-label="Suggested questions"
    >
      {prompts.map((prompt, index) => {
        const branch = index > 0 && index < prompts.length - 1;
        return (
          <button
            key={prompt}
            type="button"
            disabled={disabled}
            title={append ? "Add to draft" : undefined}
            aria-label={append ? `Add to draft: ${prompt}` : undefined}
            onClick={() => onSelect(prompt)}
            className="group text-muted-foreground hover:text-foreground relative flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl py-2 pr-3 pl-14 text-left text-sm leading-5 hover:bg-indigo-500/[0.055] focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
          >
            <span aria-hidden className="absolute inset-y-0 left-4 w-5">
              <span
                className={cn(
                  "absolute left-0 border-l-2 border-indigo-400/45",
                  index === 0
                    ? "top-1/2 bottom-0"
                    : index === prompts.length - 1
                      ? "top-0 bottom-1/2"
                      : "inset-y-0",
                )}
              />
              <span
                className={cn(
                  "absolute right-0 left-0 border-r-2 border-teal-600/50 dark:border-teal-400/50",
                  branch
                    ? "inset-y-0"
                    : index === 0
                      ? "top-1/2 bottom-0 rounded-tr-2xl border-t-2"
                      : "top-0 bottom-1/2 rounded-br-2xl border-b-2",
                )}
              />
              <span
                className={cn(
                  "bg-background absolute top-1/2 size-3 -translate-x-[5px] -translate-y-1/2 rounded-full border-[2.5px] group-hover:scale-125 motion-safe:transition-transform",
                  branch
                    ? "left-[18px] border-[#168477] group-hover:bg-teal-500 dark:border-teal-400"
                    : "left-0 border-[#574bd9] group-hover:bg-indigo-500 dark:border-indigo-400",
                )}
              />
            </span>
            {prompt}
            <Action
              aria-hidden
              className="ml-auto size-4 shrink-0 opacity-50 group-hover:opacity-100"
            />
          </button>
        );
      })}
    </div>
  );
}
