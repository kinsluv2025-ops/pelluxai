import { z } from "zod";
import { looksLikeFileBlocks, parseFileBlocks } from "@/lib/file-blocks";
import { extractJson, fileOperationSchema } from "@/lib/validation";

export type BuildOperation = z.infer<typeof fileOperationSchema>;

export const BUILD_EDIT_RETRY_PROMPT =
  "Your previous reply did not edit any project files. In Build mode, a chat reply alone is not enough: return at least one FILE block in the exact required format that applies the user's request to the current project's files.";

export function parseBuildReply(raw: string): {
  summary: string;
  operations: BuildOperation[];
  cutOff: string[];
} {
  let summary = "";
  let rawOps: unknown[] = [];
  let cutOff: string[] = [];
  try {
    if (looksLikeFileBlocks(raw)) {
      const blocks = parseFileBlocks(raw);
      summary = blocks.summary;
      rawOps = blocks.operations;
      cutOff = blocks.incomplete;
    } else {
      const j = z
        .object({ summary: z.string().default(""), operations: z.array(z.unknown()) })
        .parse(extractJson(raw));
      summary = j.summary;
      rawOps = j.operations;
    }
  } catch {
    summary = "";
    rawOps = [];
  }
  const operations = rawOps.slice(0, 40).flatMap((op) => {
    const r = fileOperationSchema.safeParse(op);
    return r.success ? [r.data] : [];
  });
  return { summary: summary.slice(0, 600), operations, cutOff };
}