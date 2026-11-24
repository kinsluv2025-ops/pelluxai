import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { videoRequestSchema } from '@/lib/validation';
import { categorizeVideoError } from '@/lib/video-errors';
import { isVideoSettled, shouldPollVideo } from '@/lib/video-progress';

type VideoContext = { supabase: SupabaseClient<Database>; userId: string };
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }
function friendly(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  return message.length > 300 ? fallback : message;
}

/** Shared start for authenticated pages and tools: one charge and one provider job. */
export async function startVideoJob(input: unknown, context: VideoContext) {
  const data = videoRequestSchema.parse(input);
    const { videoProvider, resolveProvider } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    const { spendCredits, refundCredits, InsufficientCreditsError } = await import(
      "@/lib/credits.server"
    );
    const { getCreditRules } = await import('@/lib/credits.server');
    const { RateLimitError } = await import("@/lib/rate-limit.server");
    // A deferred clip has not spent credits or reached the provider. The studio
    // can safely wait and submit this same part without replaying earlier parts.
    try {
      enforceRateLimit("video", context.userId);
    } catch (error) {
      if (error instanceof RateLimitError) {
        return { ok: false as const, error: error.message, retryAfterMs: error.retryAfterMs };
      }
      throw error;
    }
    // Resolve the selected service before charging. Each adapter checks its own
    // saved credentials; gateway-only readiness cannot gate saved-key services.
    const resolvedVideo = await resolveProvider("video", data.model);
    const chargeAmount = (await getCreditRules()).costs.video;
    try {
      await spendCredits(context.userId, "video", chargeAmount);
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        return { ok: false as const, error: `A video needs ${chargeAmount} purchased credits. Top up your credits to create it; daily free credits cannot be used for videos.` };
      }
      throw error;
    }
    let job: { id: string; status: string };
    try {
      const { seriesId: _s, part, parts, ...request } = data;
      const providerPrompt =
        parts && parts > 1
          ? `${data.prompt}\n\n(This is part ${part} of ${parts} of one continuous video. Keep the same subjects, style and setting, and continue smoothly from the previous part.)`
          : data.prompt;
      job = await videoProvider.createVideo({
        ...request,
        prompt: providerPrompt,
        // Only the first part starts from the uploaded photo or clip.
        ...(part && part > 1 ? { sourceUrl: undefined, sourceKind: undefined } : {}),
        model: resolvedVideo.model,
      });
    } catch (error) {
      await refundCredits(context.userId, "video", chargeAmount);
      const message = friendly(error, "Video job could not be created.");
      await context.supabase.from("error_logs").insert({
        user_id: context.userId,
        service: "video",
        severity: "error",
        message,
      });
      return { ok: false as const, error: message };
    }
    void context.supabase.from("api_usage").insert({
      user_id: context.userId,
      provider: videoProvider.id,
      model: resolvedVideo.model ?? null,
      operation: "video",
    });
    const { data: row, error } = await context.supabase
      .from("generations")
      .insert({
        user_id: context.userId,
        type: "video",
        provider: videoProvider.id,
        model: resolvedVideo.model ?? null,
        prompt: data.prompt,
        // Even an immediately finished render must pass through archival.
        status: job.status === 'completed' ? 'processing' : job.status,
        job_id: job.id,
        metadata: {
          durationSeconds: data.durationSeconds,
          aspectRatio: data.aspectRatio,
          attempts: 1,
          // Only remember links; uploaded files are too large to store here.
          sourceKind: data.sourceUrl ? (data.sourceKind ?? "image") : null,
          sourceUrl: data.sourceUrl?.startsWith("https://") ? data.sourceUrl : null,
          seriesId: data.seriesId ?? null,
          part: data.part ?? null,
          parts: data.parts ?? null,
        },
      })
      .select("id, status, job_id")
      .single();
    fail(error);
    if (!row) throw new Error("The video could not be saved.");
    return { ok: true as const, job: row };
}

/** Poll only: no credit spend, inference replay, or timeout-based replacement. */
export async function refreshVideoJob(db: SupabaseClient<Database>, id: string) {
  const { data: row, error } = await db.from('generations')
    .select('id, user_id, job_id, type, status, output_url, prompt, model, metadata, created_at')
    .eq('id', id).eq('type', 'video').single();
  fail(error);
  if (!row) throw new Error('Video not found.');
  const { signVideoUrl } = await import('@/lib/video-link.server');
  const respond = async (saved: typeof row) => ({ ...saved, output_url: await signVideoUrl(saved.output_url, saved.id) });
  if (!row.job_id || isVideoSettled(row.status) || !shouldPollVideo(row.metadata)) return respond(row);
  const meta = { ...((row.metadata ?? {}) as Record<string, string | number | boolean | null>), lastCheckedAt: new Date().toISOString() };
  let status: { status: string; url?: string | undefined };
  try {
    const { videoProvider } = await import('@/lib/ai/providers.server');
    status = await videoProvider.getVideoStatus(row.job_id);
  } catch (error) {
    const message = friendly(error, 'Video status is temporarily unavailable.');
    const httpStatus = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
    // Stop automated provider reads on terminal account/resource errors; retain
    // the remote job rather than silently creating a replacement.
    const terminal = [400, 401, 402, 403, 404].includes(httpStatus);
    const next = { ...meta, lastPollError: message,
      ...(terminal ? { lastError: message, errorCategory: categorizeVideoError(message) } : {}) };
    await db.from('generations').update({ metadata: next, ...(terminal ? { status: 'failed' } : {}) })
      .eq('id', id).eq('status', row.status).eq('job_id', row.job_id);
    return respond({ ...row, metadata: next, ...(terminal ? { status: 'failed' } : {}) });
  }
  const failed = status.status === 'failed';
  let outputUrl = status.url ?? null;
  let storedVideo = false;
  if (status.status === 'completed') {
    try {
      const { archiveVideo } = await import('@/lib/video-archive.server');
      outputUrl = await archiveVideo(row.user_id, row.id, row.job_id, status.url);
      storedVideo = true;
    } catch (error) {
      const message = friendly(error, 'Saving the finished video; checking again shortly.');
      const httpStatus = error && typeof error === 'object' && 'httpStatus' in error ? Number(error.httpStatus) : 0;
      const terminal = [400, 401, 402, 403, 404].includes(httpStatus);
      const next = { ...meta, lastPollError: message, ...(terminal ? { lastError: message, errorCategory: 'provider_failure' } : {}) };
      await db.from('generations').update({ metadata: next, ...(terminal ? { status: 'failed' } : {}) }).eq('id', id).eq('status', row.status).eq('job_id', row.job_id);
      return respond({ ...row, metadata: next, ...(terminal ? { status: 'failed' } : {}) });
    }
  }
  const next = { ...meta, lastPollError: null, ...(storedVideo ? { storedVideo: true } : {}),
    ...(failed ? { lastError: 'The video service reported a failed job.', errorCategory: 'provider_failure', failedAt: new Date().toISOString() } : {}) };
  // Compare-and-set prevents a stale poll from reverting completion/deletion.
  const { data: saved, error: saveError } = await db.from('generations')
    .update({ status: status.status, output_url: outputUrl, metadata: next })
    .eq('id', id).eq('status', row.status).eq('job_id', row.job_id)
    .select('id, user_id, job_id, type, status, output_url, prompt, model, metadata, created_at').maybeSingle();
  fail(saveError);
  if (saved) return respond(saved);
  const { data: current, error: currentError } = await db.from('generations')
    .select('id, user_id, job_id, type, status, output_url, prompt, model, metadata, created_at').eq('id', id).single();
  fail(currentError);
  if (!current) throw new Error('Video not found.');
  return respond(current);
}

/** Bounded, sequential status reads shared by lists and the existing scheduler. */
export async function refreshPendingVideos(db: SupabaseClient<Database>, userId?: string, limit = 10) {
  let query = db.from('generations').select('id').eq('type', 'video')
    .not('status', 'in', '(completed,failed)').not('job_id', 'is', null)
    .order('metadata->>lastCheckedAt', { ascending: true, nullsFirst: true }).limit(limit);
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query;
  fail(error);
  let checked = 0;
  for (const row of data ?? []) {
    try { await refreshVideoJob(db, row.id); checked++; } catch { /* next run retries reads, never generation */ }
  }
  return checked;
}
