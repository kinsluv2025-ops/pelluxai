import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveUser } from "@/lib/active-user.server";

const keyInput = z.object({
  projectId: z.string().uuid(),
  replyKey: z.string().min(1).max(200),
  kind: z.enum(["chat", "build"]),
  rating: z.enum(["up", "down"]).nullable(),
  prompt: z.string().max(4000).default(""),
  reply: z.string().max(20000).default(""),
});

/** Save, change or clear the signed-in user's rating on one reply. Row rules limit it to their own projects. */
export const setReplyFeedback = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((d: unknown) => keyInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = (context as { supabase: any }).supabase;
    const userId = (context as { userId: string }).userId;
    if (data.rating === null) {
      const { error } = await db.from("reply_feedback").delete().eq("user_id", userId).eq("reply_key", data.replyKey);
      if (error) throw new Error("Could not clear your rating.");
      return { rating: null };
    }
    const { error } = await db.from("reply_feedback").upsert({
      user_id: userId, project_id: data.projectId, reply_key: data.replyKey, reply_kind: data.kind,
      rating: data.rating, prompt: data.prompt, reply: data.reply, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,reply_key" });
    if (error) throw new Error("Could not save your rating.");
    return { rating: data.rating };
  });

/** The signed-in user's saved ratings for one project, keyed by reply. */
export const listReplyFeedback = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((d: unknown) => z.object({ projectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = (context as { supabase: any }).supabase;
    const { data: rows, error } = await db.from("reply_feedback").select("reply_key, rating").eq("project_id", data.projectId).limit(1000);
    if (error) throw new Error("Could not load ratings.");
    return Object.fromEntries((rows ?? []).map((r: { reply_key: string; rating: string }) => [r.reply_key, r.rating])) as Record<string, "up" | "down">;
  });
