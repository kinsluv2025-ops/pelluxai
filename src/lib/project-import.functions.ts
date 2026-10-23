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

/** Fetch a public website and save its page as an editable project. */
export const importWebsite = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { url: string }) =>
    z.object({ url: z.string().url().max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const url = new URL(data.url);
    if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname)) {
      throw new Error("Enter a public website address starting with https://");
    }
    let res: Response;
    try {
      res = await fetch(url.toString(), {
        headers: { "User-Agent": "PelluxAI-Importer/1.0", Accept: "text/html" },
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("Could not reach that website. Check the address and try again.");
    }
    if (!res.ok) throw new Error(`The website answered with error ${res.status}.`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html")) throw new Error("That address is not a web page.");
    let html = (await res.text()).slice(0, MAX_FILE);
    // Make relative images, styles and links still load from the original site.
    if (!/<base\s/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>\n<base href="${url.origin}${url.pathname}">`);
    }
    const title =
      html.match(/<title[^>]*>([^<]{1,80})<\/title>/i)?.[1]?.trim() || url.hostname;

    const { data: project, error } = await context.supabase
      .from("projects")
      .insert({
        user_id: context.userId,
        name: title.slice(0, 80),
        description: `Imported from ${url.hostname}`,
      })
      .select("id")
      .single();
    if (error || !project) throw new Error(error?.message ?? "Could not create project");
    const { error: fErr } = await context.supabase.from("project_files").insert({
      project_id: project.id,
      user_id: context.userId,
      path: "index.html",
      content: html,
    });
    if (fErr) throw new Error(fErr.message);
    return { projectId: project.id, name: title };
  });
