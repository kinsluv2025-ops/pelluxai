import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

const API = "https://api.github.com";

async function gh(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "Pellux-AI",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  return { ok: res.ok, status: res.status, body };
}

/** Pushes all project files to a user's GitHub repo as one commit. The token is used once and never stored. */
export const pushProjectToGithub = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        token: z.string().min(20).max(300),
        repo: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/, "Use letters, numbers, dots, dashes."),
        isPrivate: z.boolean(),
        message: z.string().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: files, error } = await context.supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", data.projectId);
    if (error) throw new Error(error.message);
    if (!files?.length) throw new Error("This project has no files to send yet.");

    const me = await gh(data.token, "/user");
    if (!me.ok) throw new Error("GitHub did not accept this token. Check it has the 'repo' permission.");
    const owner: string = me.body.login;

    let repo = await gh(data.token, `/repos/${owner}/${data.repo}`);
    if (repo.status === 404) {
      repo = await gh(data.token, "/user/repos", {
        method: "POST",
        body: JSON.stringify({ name: data.repo, private: data.isPrivate, auto_init: true }),
      });
      if (!repo.ok) throw new Error(`Could not create the repository: ${repo.body?.message ?? repo.status}`);
      await new Promise((r) => setTimeout(r, 1500));
    } else if (!repo.ok) {
      throw new Error(`Could not open the repository: ${repo.body?.message ?? repo.status}`);
    }
    const branch: string = repo.body.default_branch || "main";

    const ref = await gh(data.token, `/repos/${owner}/${data.repo}/git/ref/heads/${branch}`);
    const parentSha: string | undefined = ref.ok ? ref.body.object.sha : undefined;

    const tree = await gh(data.token, `/repos/${owner}/${data.repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content ?? "" })),
      }),
    });
    if (!tree.ok) throw new Error(`Could not upload files: ${tree.body?.message ?? tree.status}`);

    const commit = await gh(data.token, `/repos/${owner}/${data.repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({
        message: data.message || "Update from Pellux AI",
        tree: tree.body.sha,
        parents: parentSha ? [parentSha] : [],
      }),
    });
    if (!commit.ok) throw new Error(`Could not save the commit: ${commit.body?.message ?? commit.status}`);

    const update = parentSha
      ? await gh(data.token, `/repos/${owner}/${data.repo}/git/refs/heads/${branch}`, {
          method: "PATCH",
          body: JSON.stringify({ sha: commit.body.sha, force: true }),
        })
      : await gh(data.token, `/repos/${owner}/${data.repo}/git/refs`, {
          method: "POST",
          body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.body.sha }),
        });
    if (!update.ok) throw new Error(`Could not update the branch: ${update.body?.message ?? update.status}`);

    return {
      url: `https://github.com/${owner}/${data.repo}`,
      editUrl: `https://github.dev/${owner}/${data.repo}`,
      fileCount: files.length,
    };
  });
