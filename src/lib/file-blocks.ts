/**
 * Plain-text file format for AI builds. Large code files embedded in JSON
 * strings break easily (models mis-escape quotes), so builds ask for files
 * between marker lines instead — nothing inside a file needs escaping.
 */

export const FILE_BLOCK_FORMAT = `Reply in this exact plain-text format (NOT JSON, no markdown code fences):
=== SUMMARY ===
One or two sentences describing the change.
=== FILE: UPDATE path/to/file.ext ===
...the COMPLETE file content, written exactly as it should be saved...
=== END FILE ===
Use "FILE: CREATE" for new files and "FILE: UPDATE" for changed files. To delete a file write the single line "=== DELETE: path ===". To rename write "=== RENAME: old/path -> new/path ===". Never use "..." placeholders and never truncate a file.`;

export const NEW_PROJECT_BLOCK_FORMAT = `Reply in this exact plain-text format (NOT JSON, no markdown code fences):
=== NAME ===
Short App Title
=== DESCRIPTION ===
One sentence describing the app.
=== FILE: CREATE src/App.tsx ===
...the COMPLETE file content, written exactly as it should be saved...
=== END FILE ===
Repeat a FILE block for every file. Never use "..." placeholders and never truncate a file.`;

export type ParsedBlockOp =
  | { type: "CREATE_FILE" | "UPDATE_FILE"; path: string; content: string }
  | { type: "DELETE_FILE"; path: string }
  | { type: "RENAME_FILE"; path: string; newPath: string };

export interface ParsedBlocks {
  summary: string;
  name: string;
  description: string;
  operations: ParsedBlockOp[];
  /** Files whose END marker never arrived (the reply was cut off). */
  incomplete: string[];
}

const HEADER = /^=== (SUMMARY|NAME|DESCRIPTION|FILE:\s*(CREATE|UPDATE)\s+(.+?)|DELETE:\s*(.+?)|RENAME:\s*(.+?)\s*->\s*(.+?)|END FILE) ===\s*$/;

export function looksLikeFileBlocks(text: string): boolean {
  return /^=== (FILE:|SUMMARY|NAME|DELETE:|RENAME:)/m.test(text);
}

/** Drop a stray ```lang … ``` wrapper a model may put around one file. */
function unfence(content: string): string {
  const m = content.match(/^\s*```[\w+-]*\n([\s\S]*?)\n```\s*$/);
  return m ? m[1]! + "\n" : content;
}

export function parseFileBlocks(text: string): ParsedBlocks {
  const out: ParsedBlocks = { summary: "", name: "", description: "", operations: [], incomplete: [] };
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let section: "summary" | "name" | "description" | null = null;
  let file: { type: "CREATE_FILE" | "UPDATE_FILE"; path: string; lines: string[] } | null = null;
  const textBuf: Record<string, string[]> = { summary: [], name: [], description: [] };

  for (const line of lines) {
    const h = line.match(HEADER);
    if (file) {
      // Models sometimes forget END FILE between files; the next file header closes the previous one.
      const nextBlock = h && /^(FILE:|DELETE:|RENAME:)/.test(h[1]!);
      if (!h || (!nextBlock && h[1] !== "END FILE")) {
        file.lines.push(line);
        continue;
      }
      out.operations.push({ type: file.type, path: file.path, content: unfence(file.lines.join("\n") + "\n") });
      file = null;
      if (!nextBlock) continue;
    } else if (h?.[1] === "END FILE") continue;
    if (!h) {
      if (section) textBuf[section]!.push(line);
      continue;
    }
    section = null;
    if (h[1] === "SUMMARY") section = "summary";
    else if (h[1] === "NAME") section = "name";
    else if (h[1] === "DESCRIPTION") section = "description";
    else if (h[2] && h[3])
      file = { type: h[2] === "CREATE" ? "CREATE_FILE" : "UPDATE_FILE", path: h[3].trim(), lines: [] };
    else if (h[4]) out.operations.push({ type: "DELETE_FILE", path: h[4].trim() });
    else if (h[5] && h[6]) out.operations.push({ type: "RENAME_FILE", path: h[5].trim(), newPath: h[6].trim() });
  }
  if (file) out.incomplete.push(file.path);

  const clean = (k: string) => textBuf[k]!.join("\n").replace(/```/g, "").trim();
  out.summary = clean("summary");
  out.name = clean("name").split("\n")[0]!.trim();
  out.description = clean("description");
  return out;
}
