export type CodeTone = "plain" | "keyword" | "function" | "string" | "comment";

export interface CodeToken {
  text: string;
  tone?: CodeTone;
}

export interface CodeLine {
  number: number;
  tokens: ReadonlyArray<CodeToken>;
}

export interface PreviewFile {
  id: "code-chunker" | "vector-search" | "chat-route";
  name: string;
  path: string;
  branch: string;
  language: string;
  modified?: boolean;
  lines: ReadonlyArray<CodeLine>;
}

export interface PreviewCitation {
  fileId: PreviewFile["id"];
  label: string;
  start: number;
  end: number;
}

export interface PreviewQuestion {
  id: "scope" | "hybrid" | "grounding";
  chip: string;
  prompt: string;
  answer: string;
  citations: ReadonlyArray<PreviewCitation>;
}

export interface DiffLine {
  oldNum?: number;
  newNum?: number;
  kind: "context" | "add" | "remove";
  text: string;
}

export interface PreviewCommit {
  id: string;
  sha: string;
  title: string;
  filePath: string;
  additions: number;
  deletions: number;
  authorInitial: string;
  authorName: string;
  timeAgo: string;
  dayIndex: number;
  summary: string;
  diff: ReadonlyArray<DiffLine>;
}

const t = (text: string, tone: CodeTone = "plain"): CodeToken => ({
  text,
  tone,
});

export const PREVIEW_FILES: ReadonlyArray<PreviewFile> = [
  {
    id: "code-chunker",
    name: "code-chunker.ts",
    path: "src/features/rag/services/code-chunker.ts",
    branch: "main",
    language: "TS",
    modified: true,
    lines: [
      {
        number: 1,
        tokens: [
          t("export function ", "keyword"),
          t("annotateChunk", "function"),
          t("(raw: string, meta: Meta) {"),
        ],
      },
      {
        number: 2,
        tokens: [
          t("  // Keep imports + parent scope on every chunk", "comment"),
        ],
      },
      {
        number: 3,
        tokens: [
          t("  const ", "keyword"),
          t("imports = "),
          t("extractImportBlock", "function"),
          t("(meta.source);"),
        ],
      },
      {
        number: 4,
        tokens: [
          t("  const ", "keyword"),
          t("header = meta.scopeLabel"),
        ],
      },
      {
        number: 5,
        tokens: [
          t("    ? "),
          t("`// In: ${meta.scopeLabel}\\n`", "string"),
          t(" : "),
          t('""', "string"),
          t(";"),
        ],
      },
      {
        number: 6,
        tokens: [
          t("  const ", "keyword"),
          t("content = "),
          t("`${imports}\\n${header}${raw}`", "string"),
          t(";"),
        ],
      },
      {
        number: 7,
        tokens: [
          t("  return ", "keyword"),
          t("{ content, tokenCount: "),
          t("estimateTokens", "function"),
          t("(content),"),
        ],
      },
      {
        number: 8,
        tokens: [t("    startLine: meta.start, endLine: meta.end };")],
      },
      { number: 9, tokens: [t("}")] },
      { number: 10, tokens: [t("")] },
      {
        number: 11,
        tokens: [
          t("export function ", "keyword"),
          t("computeHash", "function"),
          t("(content: string) {"),
        ],
      },
      {
        number: 12,
        tokens: [
          t("  return ", "keyword"),
          t("createHash", "function"),
          t("("),
          t('"sha256"', "string"),
          t(")"),
        ],
      },
      {
        number: 13,
        tokens: [
          t("    ."),
          t("update", "function"),
          t("(content)."),
          t("update", "function"),
          t("("),
          t('"v1"', "string"),
          t(")."),
          t("digest", "function"),
          t("("),
          t('"hex"', "string"),
          t(");"),
        ],
      },
      { number: 14, tokens: [t("}")] },
    ],
  },
  {
    id: "vector-search",
    name: "vector-search.ts",
    path: "src/features/rag/services/vector-search.ts",
    branch: "main",
    language: "TS",
    lines: [
      {
        number: 1,
        tokens: [t("const ", "keyword"), t("RRF_K = 60;")],
      },
      {
        number: 2,
        tokens: [
          t("export function ", "keyword"),
          t("reciprocalRankFusion", "function"),
          t("(lists: Result[][]) {"),
        ],
      },
      {
        number: 3,
        tokens: [
          t("  const ", "keyword"),
          t("merged = "),
          t("new Map", "keyword"),
          t("<string, Entry>();"),
        ],
      },
      {
        number: 4,
        tokens: [t("  for ", "keyword"), t("(const list of lists) {")],
      },
      {
        number: 5,
        tokens: [t("    list."), t("forEach", "function"), t("((doc, idx) => {")],
      },
      {
        number: 6,
        tokens: [
          t("      const ", "keyword"),
          t("gain = 1 / (RRF_K + idx + 1);"),
        ],
      },
      {
        number: 7,
        tokens: [
          t("      const ", "keyword"),
          t("prev = merged."),
          t("get", "function"),
          t("(doc.id);"),
        ],
      },
      {
        number: 8,
        tokens: [
          t("      if ", "keyword"),
          t("(prev) prev.score += gain;"),
        ],
      },
      {
        number: 9,
        tokens: [
          t("      else ", "keyword"),
          t("merged."),
          t("set", "function"),
          t("(doc.id, { doc, score: gain });"),
        ],
      },
      { number: 10, tokens: [t("    });")] },
      { number: 11, tokens: [t("  }")] },
      {
        number: 12,
        tokens: [
          t("  return ", "keyword"),
          t("[...merged."),
          t("values", "function"),
          t("()]."),
          t("sort", "function"),
          t("((a, b) => b.score - a.score)"),
        ],
      },
      {
        number: 13,
        tokens: [t("    ."), t("map", "function"), t("(entry => entry.doc);")],
      },
      { number: 14, tokens: [t("}")] },
      { number: 15, tokens: [t("")] },
      {
        number: 16,
        tokens: [
          t("// Order by cosine distance to keep HNSW index", "comment"),
        ],
      },
      {
        number: 17,
        tokens: [
          t("const ", "keyword"),
          t("distance = "),
          t("cosineDistance", "function"),
          t("(col, embedding);"),
        ],
      },
    ],
  },
  {
    id: "chat-route",
    name: "chat-route.ts",
    path: "app/api/chat/route.ts",
    branch: "main",
    language: "TS",
    lines: [
      {
        number: 1,
        tokens: [
          t("export async function ", "keyword"),
          t("retrieveContext", "function"),
          t("(id: string, q: string) {"),
        ],
      },
      {
        number: 2,
        tokens: [
          t("  const ", "keyword"),
          t("classified = "),
          t("classifyQuery", "function"),
          t("(q);"),
        ],
      },
      {
        number: 3,
        tokens: [
          t("  if ", "keyword"),
          t("(classified.confidence >= 0.7) {"),
        ],
      },
      {
        number: 4,
        tokens: [
          t("    const ", "keyword"),
          t("ctx = "),
          t("await fetchContext", "function"),
          t("(id, classified);"),
        ],
      },
      {
        number: 5,
        tokens: [
          t("    if ", "keyword"),
          t("(ctx.files.length) "),
          t("return ", "keyword"),
          t("formatCodeContext", "function"),
          t("(ctx, budget);"),
        ],
      },
      { number: 6, tokens: [t("  }")] },
      {
        number: 7,
        tokens: [
          t("  const ", "keyword"),
          t("embedding = "),
          t("await generateQueryEmbedding", "function"),
          t("(q);"),
        ],
      },
      {
        number: 8,
        tokens: [
          t("  const ", "keyword"),
          t("raw = "),
          t("await searchSimilarCode", "function"),
          t("(id, embedding, q, 12);"),
        ],
      },
      {
        number: 9,
        tokens: [
          t("  const ", "keyword"),
          t("ranked = "),
          t("reRankResults", "function"),
          t("(raw, q, 8);"),
        ],
      },
      {
        number: 10,
        tokens: [
          t("  return ", "keyword"),
          t("formatRetrievedContext", "function"),
          t("(ranked, budget);"),
        ],
      },
      { number: 11, tokens: [t("}")] },
      { number: 12, tokens: [t("")] },
      {
        number: 13,
        tokens: [
          t("// Wrap repository snippets as untrusted data", "comment"),
        ],
      },
      {
        number: 14,
        tokens: [
          t("const ", "keyword"),
          t("system = "),
          t("`FULL CODEBASE:\\n${", "string"),
          t("fenceContext", "function"),
          t("(ctx)}`;"),
        ],
      },
      {
        number: 15,
        tokens: [
          t("return ", "keyword"),
          t("streamText", "function"),
          t("({ model, system, messages });"),
        ],
      },
    ],
  },
];

export const PREVIEW_QUESTIONS: ReadonlyArray<PreviewQuestion> = [
  {
    id: "scope",
    chip: "Chunk scope",
    prompt: "How does chunking keep parent scope and line numbers?",
    answer:
      "Every non-import chunk gets the file's imports and an inline parent-scope header prepended, alongside its original startLine and endLine. A SHA-256 content hash prevents redundant re-embedding when unchanged.",
    citations: [
      {
        fileId: "code-chunker",
        label: "code-chunker.ts:3–8",
        start: 3,
        end: 8,
      },
      {
        fileId: "code-chunker",
        label: "code-chunker.ts:11–13",
        start: 11,
        end: 13,
      },
    ],
  },
  {
    id: "hybrid",
    chip: "Hybrid search",
    prompt: "Why combine cosine similarity with keyword search?",
    answer:
      "Dense vectors handle concepts while PostgreSQL full-text search catches exact function names and error codes. Reciprocal Rank Fusion merges both lists by rank position, ordering by cosine distance so pgvector keeps its HNSW index.",
    citations: [
      {
        fileId: "vector-search",
        label: "vector-search.ts:6–13",
        start: 6,
        end: 13,
      },
      {
        fileId: "vector-search",
        label: "vector-search.ts:16–17",
        start: 16,
        end: 17,
      },
    ],
  },
  {
    id: "grounding",
    chip: "Prompt safety",
    prompt: "How does chat ground answers without trusting repo text?",
    answer:
      "The route embeds the query, runs hybrid search with re-ranking, and formats the matching chunks within the token budget. Before streaming via Gemini, fenceContext isolates repository text as untrusted data.",
    citations: [
      {
        fileId: "chat-route",
        label: "chat-route.ts:7–10",
        start: 7,
        end: 10,
      },
      {
        fileId: "chat-route",
        label: "chat-route.ts:13–15",
        start: 13,
        end: 15,
      },
    ],
  },
];

export const WEEKLY_ACTIVITY: ReadonlyArray<{ day: string; commits: number }> =
  [
    { day: "Mon", commits: 4 },
    { day: "Tue", commits: 7 },
    { day: "Wed", commits: 3 },
    { day: "Thu", commits: 9 },
    { day: "Fri", commits: 12 },
    { day: "Sat", commits: 5 },
    { day: "Sun", commits: 8 },
  ];

export const PREVIEW_COMMITS: ReadonlyArray<PreviewCommit> = [
  {
    id: "scope-ranges",
    sha: "a4f9c2e",
    title: "feat(rag): preserve scope & line ranges",
    filePath: "src/features/rag/services/code-chunker.ts",
    additions: 5,
    deletions: 2,
    authorInitial: "S",
    authorName: "sara-dev",
    timeAgo: "2h ago",
    dayIndex: 6,
    summary:
      "Prepends extracted imports and parent scope headers to each chunk while storing startLine and endLine alongside the token estimate.",
    diff: [
      {
        oldNum: 10,
        newNum: 10,
        kind: "context",
        text: "const imports = extractImportBlock(meta.source);",
      },
      {
        oldNum: 11,
        kind: "remove",
        text: "const content = raw;",
      },
      {
        oldNum: 12,
        kind: "remove",
        text: "return { content };",
      },
      {
        newNum: 11,
        kind: "add",
        text: "const header = meta.scopeLabel",
      },
      {
        newNum: 12,
        kind: "add",
        text: '  ? `// In: ${meta.scopeLabel}\\n` : "";',
      },
      {
        newNum: 13,
        kind: "add",
        text: "const content = `${imports}\\n${header}${raw}`;",
      },
      {
        newNum: 14,
        kind: "add",
        text: "return { content, tokenCount: estimateTokens(content),",
      },
      {
        newNum: 15,
        kind: "add",
        text: "  startLine: meta.start, endLine: meta.end };",
      },
    ],
  },
  {
    id: "webhook-sig",
    sha: "8b21d74",
    title: "fix(auth): verify webhook signature",
    filePath: "app/api/webhooks/clerk/route.ts",
    additions: 10,
    deletions: 1,
    authorInitial: "M",
    authorName: "m-patel",
    timeAgo: "1d ago",
    dayIndex: 5,
    summary:
      "Rejects Clerk webhook deliveries missing Svix signature headers before parsing the JSON payload or mutating user records.",
    diff: [
      {
        oldNum: 18,
        newNum: 18,
        kind: "context",
        text: "const svixId = headers.get('svix-id');",
      },
      {
        oldNum: 19,
        kind: "remove",
        text: "const event = await req.json();",
      },
      {
        newNum: 19,
        kind: "add",
        text: "const svixTimestamp = headers.get('svix-timestamp');",
      },
      {
        newNum: 20,
        kind: "add",
        text: "const svixSig = headers.get('svix-signature');",
      },
      {
        newNum: 21,
        kind: "add",
        text: "if (!svixId || !svixTimestamp || !svixSig) {",
      },
      {
        newNum: 22,
        kind: "add",
        text: "  return new Response('Missing signature', { status: 400 });",
      },
      {
        newNum: 23,
        kind: "add",
        text: "}",
      },
      {
        newNum: 24,
        kind: "add",
        text: "const body = await req.text();",
      },
      {
        newNum: 25,
        kind: "add",
        text: "const event = verifier.verify(body, {",
      },
      {
        newNum: 26,
        kind: "add",
        text: "  'svix-id': svixId, 'svix-timestamp': svixTimestamp,",
      },
      {
        newNum: 27,
        kind: "add",
        text: "  'svix-signature': svixSig,",
      },
      {
        newNum: 28,
        kind: "add",
        text: "});",
      },
    ],
  },
  {
    id: "stream-citations",
    sha: "3e07b11",
    title: "perf(chat): stream citation tokens",
    filePath: "app/api/chat/route.ts",
    additions: 3,
    deletions: 2,
    authorInitial: "A",
    authorName: "alex-k",
    timeAgo: "3d ago",
    dayIndex: 3,
    summary:
      "Caps candidate over-fetching before reciprocal rank fusion and trims formatted context cleanly to the active model budget.",
    diff: [
      {
        oldNum: 158,
        newNum: 158,
        kind: "context",
        text: "const embedding = await generateQueryEmbedding(q);",
      },
      {
        oldNum: 159,
        kind: "remove",
        text: "const raw = await searchSimilarCode(id, embedding, q, 24);",
      },
      {
        oldNum: 160,
        kind: "remove",
        text: "const context = formatRetrievedContext(raw);",
      },
      {
        newNum: 159,
        kind: "add",
        text: "const raw = await searchSimilarCode(id, embedding, q, 12);",
      },
      {
        newNum: 160,
        kind: "add",
        text: "const ranked = reRankResults(raw, q, 8);",
      },
      {
        newNum: 161,
        kind: "add",
        text: "const context = formatRetrievedContext(ranked, budget);",
      },
    ],
  },
];
