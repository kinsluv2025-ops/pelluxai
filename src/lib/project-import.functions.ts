import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

const MAX_FILE = 500_000;
const MAX_FILES = 200;

const fileSchema = z.object({
  path: z
    .string()
    .min(1)
    .max(200)
    .refine((p) => !p.includes("..") && !p.startsWith("/"), "Unsafe file path"),
  content: z.string().max(MAX_FILE),
});

/** Create a project from a list of files (ZIP or folder upload, done in the browser). */
export const importProjectFiles = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { name: string; files: { path: string; content: string }[] }) =>
    z
      .object({ name: z.string().min(1).max(80), files: z.array(fileSchema).min(1).max(MAX_FILES) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: project, error } = await context.supabase
      .from("projects")
      .insert({ user_id: context.userId, name: data.name, description: "Imported project" })
      .select("id")
      .single();
    if (error || !project) throw new Error(error?.message ?? "Could not create project");
    const { error: fErr } = await context.supabase.from("project_files").insert(
      data.files.map((f) => ({
        project_id: project.id,
        user_id: context.userId,
        path: f.path,
        content: f.content,
      })),
    );
    if (fErr) throw new Error(fErr.message);
    return { projectId: project.id, fileCount: data.files.length };
  });

function isPrivateHost(host: string) {
  const h = host.toLowerCase();
  return (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.startsWith("[")
  );
}

const GH_TEXT_EXT = /\.(html?|css|scss|js|jsx|ts|tsx|json|md|txt|svg|xml|ya?ml|mjs|cjs|toml|sql|env\.example)$/i;
const GH_SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|coverage)\//;

/** Import a whole GitHub repository (all folders) using the user's connected GitHub account. */
export const importGithubRepo = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { url: string }) => z.object({ url: z.string().min(3).max(300) }).parse(input))
  .handler(async ({ data, context }) => {
    const m = data.url
      .trim()
      .replace(/\.git$/, "")
      .match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+)(?:\/tree\/([\w./-]+))?\/?$/i);
    if (!m) throw new Error("Paste a GitHub link like https://github.com/owner/repo");
    const [, owner, repo, branch] = m as unknown as [string, string, string, string | undefined];
    // Only plain owner/repo names and safe branch names; never path tricks that reach other GitHub API endpoints.
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === "." || repo === "..") {
      throw new Error("Paste a GitHub link like https://github.com/owner/repo");
    }
    if (branch && (branch.length > 200 || branch.split("/").some((seg) => !seg || seg === "." || seg === ".."))) {
      throw new Error("That branch name isn't valid.");
    }
    const { storedGithubToken } = await import("@/lib/github.server");
    const token = await storedGithubToken(context.userId);
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "Pellux-AI",
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/zipball${branch ? `/${encodeURIComponent(branch)}` : ""}`,
      { headers, redirect: "follow", signal: AbortSignal.timeout(30_000) },
    );
    if (res.status === 404) {
      throw new Error(
        token
          ? "Repository not found, or your connected GitHub account can't see it."
          : "Repository not found. If it's private, connect GitHub first (open any project → GitHub button).",
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error("GitHub turned down your saved connection. Open any project, tap GitHub, disconnect and connect again, then retry.");
    }
    if (!res.ok) throw new Error(`GitHub could not send that repository (code ${res.status}).`);
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > 50_000_000) throw new Error("This repository is too large to import (over 50 MB).");
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 50_000_000) throw new Error("This repository is too large to import (over 50 MB).");
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buf);
    const files: { path: string; content: string }[] = [];
    for (const f of Object.values(zip.files)) {
      if (f.dir) continue;
      const path = f.name.split("/").slice(1).join("/"); // strip "owner-repo-sha/"
      if (!path || GH_SKIP.test(path) || path.includes("..") || path.length > 200) continue;
      if (!GH_TEXT_EXT.test(path) && !/(^|\/)(Dockerfile|\.gitignore)$/.test(path)) continue;
      if (/package-lock\.json$|bun\.lockb?$|yarn\.lock$|pnpm-lock\.yaml$/.test(path)) continue;
      const content = await f.async("string");
      if (content.length > MAX_FILE) continue;
      files.push({ path, content });
      if (files.length >= MAX_FILES) break;
    }
    if (!files.length) throw new Error("No code files were found in that repository.");
    const { data: project, error } = await context.supabase
      .from("projects")
      .insert({ user_id: context.userId, name: repo!.slice(0, 80), description: `Imported from github.com/${owner}/${repo}` })
      .select("id")
      .single();
    if (error || !project) throw new Error(error?.message ?? "Could not create project");
    const { error: fErr } = await context.supabase.from("project_files").insert(
      files.map((f) => ({ project_id: project.id, user_id: context.userId, path: f.path, content: f.content })),
    );
    if (fErr) throw new Error(fErr.message);
    return { projectId: project.id, fileCount: files.length };
  });
