import { extractMessageText } from "@/src/shared/lib/message-extractor";
import {
  MAX_CHAT_INPUT_CHARS,
  MAX_CHAT_MESSAGE_CHARS,
} from "@/src/lib/validation/schemas";

/** Keep recent turns within the API's limits, including long model replies. */
export function trimMessagesForRequest<T>(messages: T[]): T[] {
  const kept: T[] = [];
  let usedChars = 0;
  for (let i = messages.length - 1; i >= 0 && kept.length < 40; i--) {
    const message = messages[i];
    const length = extractMessageText(message).length;
    if (
      kept.length > 0 &&
      (length > MAX_CHAT_MESSAGE_CHARS ||
        usedChars + length > Math.floor(MAX_CHAT_INPUT_CHARS * 0.85))
    )
      break;
    kept.push(message);
    usedChars += length;
  }
  return kept.reverse();
}
