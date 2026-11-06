import { transform } from "sucrase";

/** Returns a short error message when a source file cannot be parsed, otherwise null. */
export function checkSyntax(path: string, content: string): string | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (["ts", "tsx", "js", "jsx", "mjs", "cjs"].includes(ext)) {
    // Truncation placeholders the AI sometimes leaves behind.
    if (/^\s*(\.\.\.|\/\/\s*\.\.\.\s*(rest|existing|remaining)?[^\n]*)\s*$/im.test(content)) {
      return "File contains a '...' placeholder instead of real code.";
    }
    const transforms: ("typescript" | "jsx")[] = [];
    if (ext === "ts" || ext === "tsx") transforms.push("typescript");
    if (ext === "tsx" || ext === "jsx" || ext === "js") transforms.push("jsx");
    try {
      transform(content, { transforms, filePath: path });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message.slice(0, 300) : "Syntax error";
    }
  }
  if (ext === "json") {
    try {
      JSON.parse(content);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message.slice(0, 300) : "Invalid JSON";
    }
  }
  return null;
}
