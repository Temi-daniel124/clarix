import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * BUILD-PLAN 3.2 (D034, D035): Clarix serves any cooperative, so nothing a person reads may name
 * one employer or assume a salary. This reads every string and every piece of JSX text in `src`
 * (comments and identifiers are not read: `salary_gross` is a database column, not copy) and fails
 * on the R1 words. The words to use instead are in DESIGN_SYSTEM.md §8.
 *
 * Demo data that names FMC lives in the database (and `supabase/seed/`), never in `src`.
 */

const BANNED: { word: string; pattern: RegExp }[] = [
  { word: "FMC", pattern: /\bFMC\b/ },
  { word: "Federal Medical Centre", pattern: /federal medical cent(re|er)/i },
  { word: "Abeokuta", pattern: /\babeokuta\b/i },
  { word: "IPPIS", pattern: /\bippis\b/i },
  { word: "hospital", pattern: /\bhospitals?\b/i },
  { word: "employee", pattern: /\bemployees?\b/i },
  { word: "salary", pattern: /\bsalar(y|ies)\b/i },
  { word: "staff ID", pattern: /\bstaff id\b/i },
  { word: "fmcabeokuta.org.ng", pattern: /fmcabeokuta/i },
];

const ROOT = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name) || name.endsWith(".d.ts")) return [];
    // Generated from the database schema: its names are columns and enum values, not copy.
    if (name === "database.types.ts") return [];
    return [path];
  });
}

/** Every piece of text a person could read: string literals, template text and JSX text. */
function readableText(file: string): { text: string; line: number }[] {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: { text: string; line: number }[] = [];

  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      const parent = node.parent;
      // Module paths are code, not copy.
      const isImport = parent && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent));
      // A route ("/onboarding/...") is an address, not a sentence.
      const isPath = /^\/[\w\-/[\]?=&.]*$/.test(node.text);
      // A lower-case key ("employee-id", "salary") is a name the code uses, never shown to anyone.
      const isKey = /^[a-z0-9_-]+$/.test(node.text);
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line;
      // Text a person never reads but must match, such as the column headings an old spreadsheet
      // may still carry, is marked `not-copy:` with a reason on the line above.
      const marked = lines[line - 1]?.includes("not-copy:") || lines[line]?.includes("not-copy:");
      if (!isImport && !isPath && !isKey && !marked) {
        found.push({ text: node.text, line: line + 1 });
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return found;
}

describe("copy names no employer and assumes no salary (D034, D035)", () => {
  it("has none of the R1 words in any string or JSX text under src", () => {
    const offences: string[] = [];

    for (const file of sourceFiles(ROOT)) {
      for (const { text, line } of readableText(file)) {
        for (const { word, pattern } of BANNED) {
          if (pattern.test(text)) {
            offences.push(`${relative(ROOT, file)}:${line} "${word}" in ${JSON.stringify(text.trim().slice(0, 80))}`);
          }
        }
      }
    }

    expect(offences).toEqual([]);
  });
});
