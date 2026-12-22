/**
 * Code Viewer — global key bindings.
 *
 * The binding table lives here rather than in the component for two reasons:
 * the shortcut sheet renders it, and `resolveViewerCommand` is pure enough to
 * assert on without mounting anything — including "the user is typing" and
 * "a browser chord is being pressed".
 */

export type ViewerCommand =
  | "open-palette"
  | "focus-search"
  | "toggle-insights"
  | "toggle-rail"
  | "show-shortcuts";

export interface ViewerKeyBinding {
  id: ViewerCommand;
  /** Human label, used by the shortcut sheet. */
  label: string;
  /** Key caps rendered in the sheet. */
  caps: string[];
  description: string;
}

export const VIEWER_KEY_BINDINGS: readonly ViewerKeyBinding[] = [
  {
    id: "open-palette",
    label: "Quick open file",
    caps: ["⌘", "P"],
    description: "Jump to any file by path, or run a viewer action.",
  },
  {
    id: "focus-search",
    label: "Search files",
    caps: ["/"],
    description: "Filter the explorer without leaving the keyboard.",
  },
  {
    id: "toggle-insights",
    label: "Ask & Outline panel",
    caps: ["T"],
    description: "Show or hide the Ask and Outline side panel.",
  },
  {
    id: "toggle-rail",
    label: "Hide explorer",
    caps: ["⌘", "B"],
    description: "Give the code the full width.",
  },
  {
    id: "show-shortcuts",
    label: "Keyboard shortcuts",
    caps: ["?"],
    description: "Open this list.",
  },
] as const;

/** Standard DOM modifier keys: any of them means this is not a bare key. */
function hasModifier(
  input: Pick<ResolveKeyInput, "metaKey" | "ctrlKey" | "altKey">,
): boolean {
  return Boolean(input.metaKey || input.ctrlKey || input.altKey);
}

export interface ResolveKeyInput {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  /**
   * True when the event target is a text field, a contenteditable, or any
   * element that consumes printable keys itself.
   */
  typing: boolean;
}

/**
 * Map one key event to a viewer command, or `null` to let it pass through.
 *
 * `⌘P`/`Ctrl+P` opens the file quick-open palette without colliding with the
 * dashboard's global `⌘K` palette. `⌘B`/`Ctrl+B` toggles the explorer rail.
 */
export function resolveViewerCommand(
  input: ResolveKeyInput,
): ViewerCommand | null {
  if (hasModifier(input)) {
    const key = input.key.toLowerCase();
    if (key === "p") return "open-palette";
    if (key === "b") return "toggle-rail";
    return null;
  }
  if (input.typing) return null;

  switch (input.key) {
    case "/":
      return "focus-search";
    case "t":
    case "T":
      return "toggle-insights";
    case "?":
      return "show-shortcuts";
    default:
      return null;
  }
}

/**
 * True when `target` is an element that handles its own key input.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.closest('[contenteditable="true"]') !== null;
}
