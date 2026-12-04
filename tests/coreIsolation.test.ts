// Core isolation: src/core never touches the browser or the UI. Validates: Requirement 8.1

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const coreDir = join(__dirname, "..", "src", "core");
const files = readdirSync(coreDir).filter((f) => f.endsWith(".ts"));

/** Source with comments and string literals removed, so prose cannot trip the check. */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

describe("core isolation", () => {
  it("has core sources to check", () => {
    expect(files).toEqual(expect.arrayContaining(["matcher.ts", "parser.ts", "types.ts", "fixtures.ts", "index.ts"]));
  });

  it.each(files.map((f) => [f]))("%s references no window, document or UI module", (file) => {
    const source = readFileSync(join(coreDir, file), "utf8");
    const body = code(source);
    expect(body).not.toMatch(/\bwindow\b/);
    expect(body).not.toMatch(/\bdocument\b/);
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const spec of imports) {
      expect(spec).not.toMatch(/(^|\/)ui(\/|$)/);
      expect(spec.startsWith("./") || spec.startsWith("../core")).toBe(true);
    }
  });
});
