import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const phone = z.string().trim().regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +15551234567");
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("signup"),
    projectId: z.string().uuid(),
    email: z.string().trim().email().max(255).optional(),
    phone: phone.optional(),
    password: z.string().min(8).max(200),
    displayName: z.string().trim().max(100).optional(),
  }),
  z.object({
    action: z.literal("signin"),
    projectId: z.string().uuid(),
    email: z.string().trim().email().max(255).optional(),
    phone: phone.optional(),
    password: z.string().min(1).max(200),
  }),
  z.object({ action: z.literal("session"), projectId: z.string().uuid(), token: z.string().min(10).max(200) }),
  z.object({ action: z.literal("owner-session"), projectId: z.string().uuid(), workspaceToken: z.string().min(10).max(8000) }),
  z.object({ action: z.literal("signout"), projectId: z.string().uuid(), token: z.string().min(10).max(200) }),
  z.object({ action: z.literal("config"), projectId: z.string().uuid() }),
  z.object({ action: z.literal("verify"), projectId: z.string().uuid(), email: z.string().trim().email().max(255), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }),
  z.object({ action: z.literal("resend"), projectId: z.string().uuid(), email: z.string().trim().email().max(255) }),
  z.object({ action: z.literal("forgot"), projectId: z.string().uuid(), email: z.string().trim().email().max(255) }),
  z.object({ action: z.literal("reset"), projectId: z.string().uuid(), email: z.string().trim().email().max(255), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"), password: z.string().min(8).max(200) }),
  z.object({ action: z.literal("verify-phone"), projectId: z.string().uuid(), phone, code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }),
  z.object({ action: z.literal("resend-phone"), projectId: z.string().uuid(), phone }),
  z.object({ action: z.literal("claim"), projectId: z.string().uuid(), nonce: z.string().regex(/^[a-f0-9]{32,64}$/) }),
]);

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

export const Route = createFileRoute("/api/public/project-auth")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
        const d = parsed.data;
        const auth = await import("@/lib/project-auth.server");
        try {
          if (!(await auth.projectExists(d.projectId))) return json({ error: "Unknown project" }, 404);
          if (d.action === "config") return json(await auth.getAuthMethods(d.projectId));
          if (d.action === "owner-session") {
            const owner = await import("@/lib/vibesave-owner.server");
            if (d.projectId !== owner.VIBESAVE_OWNER_PROJECT) return json({ error: "not_found" }, 404);
            const url = process.env["SUPABASE_URL"];
            const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
            if (!url || !key) return json({ error: "Owner sign-in is temporarily unavailable." }, 503);
            const { enforceRateLimit } = await import("@/lib/api-guard.server");
            enforceRateLimit("project-auth", `${request.headers.get("cf-connecting-ip") ?? "anon"}:${d.projectId}`);
            return json(await owner.vibeSaveOwnerSession({ workspaceToken: d.workspaceToken }, { url, key }));
          }
          if (d.action === "signup" || d.action === "signin") {
            if (d.action === "signup" && (await import("@/lib/project-signup-closed")).isSignupClosed(d.projectId)) return json({ error: "New accounts are not being accepted for this app." }, 403);
            if (!d.email === !d.phone) return json({ error: "Provide an email or a phone number." }, 400);
            const m = await auth.getAuthMethods(d.projectId);
            if (d.email && !m.email) return json({ error: "Email sign-in is turned off for this app." }, 403);
            if (d.phone && !m.phone) return json({ error: "Phone sign-in is turned off for this app." }, 403);
            const ip = request.headers.get("cf-connecting-ip") ?? "anon";
            const { enforceRateLimit } = await import("@/lib/api-guard.server");
            enforceRateLimit("project-auth", `${ip}:${d.projectId}`);
            if (d.action === "signin" && d.projectId === "4cbbd551-5c10-459f-816c-90bfaa1ef40a" && d.email?.toLowerCase() === "kinsluv2025@gmail.com") {
              const url = process.env["SUPABASE_URL"];
              const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
              if (!url || !key) return json({ error: "Owner sign-in is temporarily unavailable." }, 503);
              const { vibeSaveOwnerSession } = await import("@/lib/vibesave-owner.server");
              return json(await vibeSaveOwnerSession({ email: d.email, password: d.password }, { url, key }));
            }
            const r = d.action === "signup" ? await auth.signUp(d.projectId, d) : await auth.signIn(d.projectId, d);
            return json(r);
          }
          if (d.action === "verify" || d.action === "resend" || d.action === "forgot" || d.action === "reset") {
            const ip = request.headers.get("cf-connecting-ip") ?? "anon";
            const { enforceRateLimit } = await import("@/lib/api-guard.server");
            enforceRateLimit("project-auth", `${ip}:${d.projectId}`);
            if (d.action === "verify") return json(await auth.verifyEmail(d.projectId, d.email, d.code));
            if (d.action === "reset") return json(await auth.resetPassword(d.projectId, d.email, d.code, d.password));
            if (d.action === "resend") await auth.resendVerification(d.projectId, d.email);
            else await auth.requestPasswordReset(d.projectId, d.email);
            return json({ ok: true });
          }
          if (d.action === "verify-phone" || d.action === "resend-phone") {
            const ip = request.headers.get("cf-connecting-ip") ?? "anon";
            const { enforceRateLimit } = await import("@/lib/api-guard.server");
            enforceRateLimit("project-auth", `${ip}:${d.projectId}`);
            if (d.action === "verify-phone") return json(await auth.verifyPhone(d.projectId, d.phone, d.code));
            await auth.resendPhoneCode(d.projectId, d.phone);
            return json({ ok: true });
          }
          if (d.action === "session") return json({ user: await auth.getSessionUser(d.projectId, d.token) });
          if (d.action === "claim") return json((await auth.claimHandoff(d.projectId, d.nonce)) ?? { pending: true });
          await auth.signOut(d.token);
          return json({ ok: true });
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 400);
        }
      },
    },
  },
});
