import { describe, expect, it } from "vitest";
import { chunkCode, detectLanguage } from "@/src/features/rag/services/code-chunker";

describe("detectLanguage", () => {
  it("recognizes modern JS/TS and config extensions", () => {
    expect(detectLanguage("src/index.ts")).toBe("typescript");
    expect(detectLanguage("src/mod.mts")).toBe("typescript");
    expect(detectLanguage("src/app.mjs")).toBe("javascript");
    expect(detectLanguage("db/migrations/0016.sql")).toBe("sql");
    expect(detectLanguage("docker-compose.yml")).toBe("yaml");
    expect(detectLanguage("Cargo.toml")).toBe("toml");
  });
});

describe("chunkCode", () => {
  it("returns an empty array for blank or whitespace-only files", () => {
    expect(chunkCode("", "a.ts")).toEqual([]);
    expect(chunkCode("   \n\t\r\n  ", "a.ts")).toEqual([]);
  });

  it("splits multiple TypeScript functions into separate chunks instead of merging to EOF", () => {
    const code = [
      'import { db } from "@/db";',
      "",
      "export function alpha(a: number) {",
      "  const comment = \"don't break braces\";",
      "  return a + 1;",
      "}",
      "",
      "export async function beta(b: string) {",
      "  // shouldn't close or open strings",
      "  return db ? b.trim() : '';",
      "}",
    ].join("\n");

    const chunks = chunkCode(code, "src/example.ts");
    const funcChunks = chunks.filter((c) => c.type === "function");

    expect(funcChunks.map((c) => c.scopeLabel)).toEqual(["alpha", "beta"]);
    expect(funcChunks[0].content).toContain("function alpha");
    expect(funcChunks[0].content).not.toContain("function beta");
    expect(funcChunks[1].content).toContain("function beta");
  });

  it("extracts full multiline ES imports past 'use client' without truncating mid-brace", () => {
    const code = [
      '"use client";',
      "",
      "import {",
      "  useState,",
      "  useEffect,",
      '} from "react";',
      "",
      "export function Widget() {",
      "  const [count] = useState(0);",
      "  useEffect(() => {}, []);",
      "  return count;",
      "}",
    ].join("\n");

    const chunks = chunkCode(code, "src/widget.tsx");
    const widget = chunks.find((c) => c.scopeLabel === "Widget");

    expect(widget).toBeDefined();
    expect(widget!.content).toContain("useState,");
    expect(widget!.content).toContain('} from "react";');
  });

  it("preserves top-level directives and trailing expressions outside declarations", () => {
    const code = [
      '"use server";',
      "",
      "export function greet() {",
      '  return "hi";',
      "}",
      "",
      "export const DEFAULT_GREETING = greet();",
    ].join("\n");

    const chunks = chunkCode(code, "src/greet.ts");
    const joined = chunks.map((c) => c.content).join("\n");

    expect(joined).toContain('"use server";');
    expect(joined).toContain("DEFAULT_GREETING");
  });

  it("normalizes CRLF line endings cleanly", () => {
    const code = "export function one() {\r\n  return 1;\r\n}\r\n";
    const chunks = chunkCode(code, "src/one.ts");
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].content).not.toContain("\r");
  });

  it("handles escaped backslashes before quotes and nested template literals without swallowing subsequent functions", () => {
    const code = [
      "export function escapeHelper(input: string) {",
      "  const single = '\\\\';",
      '  const double = "\\\\";',
      "  const tpl = `prefix ${input ? `inner` : 'none'} \\\\`;",
      "  return single + double + tpl;",
      "}",
      "",
      "export function afterTemplate() {",
      "  return 42;",
      "}",
    ].join("\n");

    const chunks = chunkCode(code, "src/escapes.ts");
    const funcChunks = chunks.filter((c) => c.type === "function");

    expect(funcChunks.map((c) => c.scopeLabel)).toEqual([
      "escapeHelper",
      "afterTemplate",
    ]);
    expect(funcChunks[0].content).not.toContain("afterTemplate");
    expect(funcChunks[1].content).toContain("return 42;");
  });

  it("coalesces adjacent single-line const declarations instead of emitting micro-chunks", () => {
    const code = Array.from(
      { length: 100 },
      (_, i) => `export const CONST_${i} = "value-${i}-padding-text";`,
    ).join("\n");

    const chunks = chunkCode(code, "src/constants.ts", 400, 100);
    expect(chunks.length).toBeLessThan(15);
    expect(chunks.map((c) => c.content).join("\n")).toContain("CONST_0");
    expect(chunks.map((c) => c.content).join("\n")).toContain("CONST_99");
  });
});
