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

/** Whether the signed-in user has connected GitHub, and whether the admin set up OAuth. */
export const getGithubStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { githubOAuthConfig } = await import("@/lib/github.server");
    const cfg = await githubOAuthConfig();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let { data } = await supabaseAdmin
      .from("github_connections")
      .select("login, avatar_url, access_token")
      .eq("user_id", context.userId)
      .maybeSingle();
    // Tokens from the old GitHub App (ghu_) can't create repos; drop them so the user reconnects.
    if (data?.access_token?.startsWith("ghu_") && !cfg.clientId?.startsWith("Iv")) {
      await supabaseAdmin.from("github_connections").delete().eq("user_id", context.userId);
      data = null;
    }
    return {
      available: Boolean(cfg.clientId && cfg.clientSecret),
      connected: Boolean(data),
      login: data?.login ?? null,
      avatarUrl: data?.avatar_url ?? null,
    };
  });

/** Returns the GitHub authorize URL for a one-click connect. */
export const startGithubConnect = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => z.object({ origin: z.string().url() }).parse(input))
  .handler(async ({ data, context }) => {
    const { safeReturnBase } = await import("@/lib/site");
    const u = new URL(data.origin);
    const isLocal = u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
    const origin = isLocal ? u.origin : safeReturnBase(data.origin);
    const { githubOAuthConfig } = await import("@/lib/github.server");
    const { clientId } = await githubOAuthConfig();
    if (!clientId) throw new Error("GitHub connect is not set up yet. Ask the admin to add the GitHub keys.");
    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("github_oauth_states").insert({ state, user_id: context.userId });
    if (error) throw new Error(error.message);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${origin}/api/public/github/callback`,
      scope: "repo read:user",
      state,
      allow_signup: "true",
    });
    return { url: `https://github.com/login/oauth/authorize?${params}` };
  });

export const disconnectGithub = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("github_connections").delete().eq("user_id", context.userId);
    return { ok: true };
  });

export const listGithubRepos = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { storedGithubToken } = await import("@/lib/github.server");
    const token = await storedGithubToken(context.userId);
    if (!token) return [];
    const res = await gh(token, "/user/repos?per_page=100&sort=updated&affiliation=owner");
    if (!res.ok) throw new Error("Could not load your repositories. Try reconnecting GitHub.");
    return (res.body as { name: string; full_name: string; private: boolean }[]).map((r) => ({
      name: r.name,
      fullName: r.full_name,
      private: r.private,
    }));
  });

/** Pushes all project files to a user's GitHub repo as one commit. Uses the connected account, or a one-time token. */
export const pushProjectToGithub = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        token: z.string().min(20).max(300).optional(),
        repo: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/, "Use letters, numbers, dots, dashes."),
        isPrivate: z.boolean(),
        message: z.string().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Only the project's owner may export its files.
    const { data: project } = await context.supabase
      .from("projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!project) throw new Error("Only the project owner can send it to GitHub.");
    const { data: files, error } = await context.supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", data.projectId);
    if (error) throw new Error(error.message);
    if (!files?.length) throw new Error("This project has no files to send yet.");

    let token = data.token;
    if (!token) {
      const { storedGithubToken } = await import("@/lib/github.server");
      token = (await storedGithubToken(context.userId)) ?? undefined;
    }
    if (!token) throw new Error("Connect your GitHub account first.");

    const me = await gh(token, "/user");
    if (!me.ok) throw new Error("GitHub did not accept this connection. Try reconnecting GitHub.");
    const owner: string = me.body.login;


    let repo = await gh(token, `/repos/${owner}/${data.repo}`);
    if (repo.status === 404) {
      repo = await gh(token, "/user/repos", {
        method: "POST",
        body: JSON.stringify({ name: data.repo, private: data.isPrivate, auto_init: true }),
      });
      if (!repo.ok) {
        const msg = String(repo.body?.message ?? repo.status);
        if (/not accessible by integration/i.test(msg)) {
          throw new Error(
            "GitHub blocked creating a new repository with this connection. The site's GitHub key is a GitHub App, but creating repositories needs an OAuth App. Paste a personal access token below (Use a token), or create the empty repository on github.com first and push to it.",
          );
        }
        throw new Error(`Could not create the repository: ${msg}`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    } else if (!repo.ok) {
      throw new Error(`Could not open the repository: ${repo.body?.message ?? repo.status}`);
    } else if (repo.body?.owner?.login !== owner || repo.body?.permissions?.admin !== true) {
      // The destination must be a repository the connected account itself owns.
      throw new Error("You can only send projects to a repository you own on GitHub.");
    }
    const branch: string = repo.body.default_branch || "main";

    let ref = await gh(token, `/repos/${owner}/${data.repo}/git/ref/heads/${branch}`);
    if (!ref.ok) {
      // Empty repositories reject the Git data API; seed one file so the branch exists.
      const seed = await gh(token, `/repos/${owner}/${data.repo}/contents/.pellux`, {
        method: "PUT",
        body: JSON.stringify({ message: "Initialize repository", content: btoa("pellux\n"), branch }),
      });
      if (!seed.ok && seed.status !== 422) {
        throw new Error(`Could not prepare the repository: ${seed.body?.message ?? seed.status}`);
      }
      ref = await gh(token, `/repos/${owner}/${data.repo}/git/ref/heads/${branch}`);
    }
    const parentSha: string | undefined = ref.ok ? ref.body.object.sha : undefined;

    const tree = await gh(token, `/repos/${owner}/${data.repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content ?? "" })),
      }),
    });
    if (!tree.ok) throw new Error(`Could not upload files: ${tree.body?.message ?? tree.status}`);

    const commit = await gh(token, `/repos/${owner}/${data.repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({
        message: data.message || "Update from Pellux AI",
        tree: tree.body.sha,
        parents: parentSha ? [parentSha] : [],
      }),
    });
    if (!commit.ok) throw new Error(`Could not save the commit: ${commit.body?.message ?? commit.status}`);

    const update = parentSha
      ? await gh(token, `/repos/${owner}/${data.repo}/git/refs/heads/${branch}`, {
          method: "PATCH",
          body: JSON.stringify({ sha: commit.body.sha, force: true }),
        })
      : await gh(token, `/repos/${owner}/${data.repo}/git/refs`, {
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
