import { generateText } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { LLM_SETTINGS } from "@/src/lib/llm/config";
import {
  fenceContext,
  UNTRUSTED_DATA_DELIMITER,
} from "@/src/lib/llm/context-fence";
import { logger } from "@/src/lib/logger";

let cachedApiKey: string | null = null;
let googleClient: ReturnType<typeof createGoogleGenerativeAI> | null = null;

function getGoogleClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is Missing");
  }
  if (!googleClient || cachedApiKey !== apiKey) {
    googleClient = createGoogleGenerativeAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return googleClient;
}

export const aISummariesCommit = async (diff: string) => {
  const google = getGoogleClient();
  try {
    // https//github.com/OwnerName/repoName/commit/commitHash/diff
    //https://github.com/Mayank-Radadiya/Sundown-Studio/commit/5c18b1c3e7efacd7e621f7a9aaeeedbd55ac2211.diff
    const { text } = await generateText({
      model: google(LLM_SETTINGS.commitSummary.model),
      maxRetries: LLM_SETTINGS.commitSummary.maxRetries,
      maxOutputTokens: LLM_SETTINGS.commitSummary.maxOutputTokens,
      timeout: LLM_SETTINGS.commitSummary.timeout,
      prompt: `You are an expert code reviewer analyzing a Git commit diff for GitVision - a tool that helps developers understand code changes at a glance.

📋 YOUR TASK:
Generate a clear, concise, developer-friendly summary that explains what changed, why it matters, and the impact. Focus on helping developers quickly understand the commit without reading the entire diff.

📖 UNDERSTANDING GIT DIFF FORMAT:
• \`diff --git a/file.js b/file.js\` = File being modified
• Lines starting with \`+\` = Added code (new lines)
• Lines starting with \`-\` = Removed code (deleted lines)
• Lines starting with \`@@\` = Line number ranges
• Unchanged lines = Context only (ignore these)
• \`new file\` = File was created
• \`deleted file\` = File was removed
• \`renamed from/to\` = File was renamed/moved

✅ WHAT TO INCLUDE IN YOUR SUMMARY:
1. **Primary Purpose**: What is the main goal of this commit? (feature, bugfix, refactor, performance, docs, etc.)
2. **Key Changes**: What specific code/logic/structure changed?
3. **Affected Areas**: Which files, functions, or components were modified?
4. **Why It Matters**: The reason or problem this change solves
5. **Impact**: How this affects the codebase (performance, UX, maintainability, security, etc.)
6. **Notable Details**: Important implementation details, breaking changes, or dependencies

❌ WHAT TO AVOID:
• Don't just list file names without context
• Don't repeat obvious information from the diff
• Don't use vague terms like "updated code" or "made changes"
• Don't miss the bigger picture by focusing only on syntax changes
• Don't ignore the "why" - always explain the purpose

📝 OUTPUT FORMAT:
Use bullet points with this structure:
• [Emoji] **Action** - Brief description [affected files/components]

Emojis to use:
• ✨ New features or capabilities
• 🐛 Bug fixes
• ♻️ Code refactoring or restructuring
• ⚡ Performance improvements
• 🔒 Security enhancements
• 📝 Documentation updates
• 🎨 UI/UX improvements
• 🔧 Configuration or tooling changes
• 🗑️ Code removal or cleanup
• 🚀 Deployment or build improvements

EXAMPLE SUMMARY (for reference, don't copy):
\`\`\`
✨ **Added user authentication flow** - Implemented JWT-based login and signup with session management [auth/login.ts, auth/signup.ts, middleware/auth.ts]
   → Impact: Users can now securely access protected routes; sessions expire after 24 hours

♻️ **Refactored database queries** - Replaced raw SQL with Prisma ORM for type safety [db/queries.ts, models/user.ts]
   → Impact: Reduced potential SQL injection vulnerabilities and improved code maintainability

🐛 **Fixed memory leak in WebSocket connections** - Added proper cleanup in useEffect hook [hooks/useWebSocket.ts]
   → Impact: Prevents browser crashes on long-running sessions
\`\`\`

🎯 ANALYSIS GUIDELINES:
• **For new features**: Explain what the feature does and how users benefit
• **For bug fixes**: Describe the bug and how it was fixed
• **For refactoring**: Explain why the code was restructured and the benefits
• **For performance**: Mention specific optimizations and expected improvements
• **For config/tooling**: Explain what changed in the development or build process
• **For deletions**: Explain why code was removed (deprecated, unused, replaced, etc.)

🔍 SPECIAL CASES:
• **Large commits**: Group related changes together, prioritize the most important
• **Multiple unrelated changes**: Separate into distinct bullet points
• **Dependency updates**: Mention version changes and why (security, features, bugs)
• **Breaking changes**: Clearly mark with ⚠️ and explain migration path if evident
• **Configuration changes**: Explain what behavior changes as a result

Now analyze this Git diff and provide your summary:

${fenceContext(diff)}
${UNTRUSTED_DATA_DELIMITER}

Remember: Your summary should help developers understand this commit in 30 seconds or less. Be clear, specific, and focus on what matters.`,
    });
    return text;
  } catch (error: unknown) {
    // Log the specific cause, then let the failure propagate. This used to
    // return a friendly "😥 …" string, but a string that reads like a summary
    // is indistinguishable from a real one, and it was persisted as `ai_summary`
    // while the caller kept the credit it had already spent. The sole caller
    // (`getAiSummaryOfCommit`) and its own caller (`generateAiSummary`) both
    // handle a throw: the first propagates it, the second refunds.
    const err = error as { status?: number; message?: string };
    if (err?.status === 429) {
      logger.error("Gemini API quota exceeded", undefined, { detail: err.message });
    } else if (err?.status === 404) {
      logger.error("Gemini model not found", undefined, { detail: err.message });
    } else if (err?.message?.includes("quota")) {
      logger.error("Gemini API quota issue", undefined, { detail: err.message });
    } else {
      logger.error("Error generating AI summary", error);
    }
    throw error;
  }
};
