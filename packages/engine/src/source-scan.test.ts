import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const forbiddenWords = [
  ["Da", "te"].join(""),
  ["post", "Message"].join(""),
  ["fet", "ch"].join(""),
  ["Web", "Socket"].join(""),
  ["docu", "ment"].join(""),
  ["win", "dow"].join(""),
  ["local", "Storage"].join(""),
  ["indexed", "DB"].join(""),
  ["perfor", "mance"].join(""),
  ["Math", ".random"].join(""),
];

const forbiddenPhrases = [
  ["from \"re", "act\""].join(""),
  ["from \"zust", "and\""].join(""),
];

function productionFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...productionFiles(fullPath));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      found.push(fullPath);
    }
  }
  return found;
}

describe("engine boundary", () => {
  it("keeps host and UI dependencies out of the solver sources", () => {
    const sourceDir = path.dirname(fileURLToPath(import.meta.url));
    const offenders: string[] = [];
    for (const filePath of productionFiles(sourceDir)) {
      const text = readFileSync(filePath, "utf8");
      for (const token of forbiddenWords) {
        const pattern = new RegExp(`\\b${token.replace(".", "\\.")}\\b`);
        if (pattern.test(text)) {
          offenders.push(`${path.relative(sourceDir, filePath)} contains ${token}`);
        }
      }
      for (const phrase of forbiddenPhrases) {
        if (text.includes(phrase)) {
          offenders.push(`${path.relative(sourceDir, filePath)} contains ${phrase}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
