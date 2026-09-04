// Provider-independent failure categories for video generation. Raw provider
// text is never shown alone: it is mapped to a plain-language reason plus the
// next step the user can take.

export type VideoErrorCategory =
  | "not_configured"
  | "rate_limited"
  | "credits"
  | "credentials"
  | "content_policy"
  | "timeout"
  | "provider_failure"
  | "network"
  | "unknown";

export interface VideoFailureInfo {
  category: VideoErrorCategory;
  title: string;
  detail: string;
  nextStep: string;
  /** Whether retrying the same prompt is likely to help. */
  retryable: boolean;
  /** Suggested wait before retrying, in seconds (0 = retry now). */
  retryAfterSeconds: number;
}

const RULES: Array<{ match: RegExp; category: VideoErrorCategory }> = [
  { match: /not configured|no provider|missing key/i, category: "not_configured" },
  { match: /rate limit|too many requests|429/i, category: "rate_limited" },
  { match: /credit|quota|billing|402/i, category: "credits" },
  { match: /credential|unauthorized|forbidden|401|403/i, category: "credentials" },
  { match: /policy|safety|blocked|moderation|nsfw/i, category: "content_policy" },
  { match: /timed out|timeout|stale/i, category: "timeout" },
  { match: /unreachable|network|fetch failed|connection/i, category: "network" },
  { match: /failed job|provider reported|could not/i, category: "provider_failure" },
];

const COPY: Record<VideoErrorCategory, Omit<VideoFailureInfo, "category" | "detail">> = {
  not_configured: {
    title: "Video provider not configured",
    nextStep: "An administrator needs to add a video provider key before jobs can run.",
    retryable: false,
    retryAfterSeconds: 0,
  },
  rate_limited: {
    title: "Provider rate limit reached",
    nextStep: "Wait about a minute, then retry. Avoid queueing several jobs at once.",
    retryable: true,
    retryAfterSeconds: 60,
  },
  credits: {
    title: "Out of provider credits",
    nextStep: "Add credits on the workspace account, then retry this job.",
    retryable: false,
    retryAfterSeconds: 0,
  },
  credentials: {
    title: "Provider rejected the credentials",
    nextStep: "An administrator needs to check the configured video provider key. Retrying will not help.",
    retryable: false,
    retryAfterSeconds: 0,
  },
  content_policy: {
    title: "Prompt blocked by the provider's content policy",
    nextStep: "Edit the prompt to remove restricted content (people, brands, violence) and submit again.",
    retryable: false,
    retryAfterSeconds: 0,
  },
  timeout: {
    title: "The provider did not finish in time",
    nextStep: "Retry now, or shorten the clip / lower the quality tier to speed rendering up.",
    retryable: true,
    retryAfterSeconds: 0,
  },
  provider_failure: {
    title: "The provider failed while rendering",
    nextStep: "Retry now — these failures are usually transient. If it repeats, try another model.",
    retryable: true,
    retryAfterSeconds: 15,
  },
  network: {
    title: "Could not reach the video provider",
    nextStep: "Check back shortly, then retry. The job itself may still be running upstream.",
    retryable: true,
    retryAfterSeconds: 30,
  },
  unknown: {
    title: "Video generation failed",
    nextStep: "Retry once; if it fails again, adjust the prompt or pick a different model.",
    retryable: true,
    retryAfterSeconds: 10,
  },
};

export function categorizeVideoError(message?: string | null): VideoErrorCategory {
  if (!message) return "unknown";
  return RULES.find((rule) => rule.match.test(message))?.category ?? "unknown";
}

export function describeVideoFailure(
  message?: string | null,
  category?: string | null,
): VideoFailureInfo {
  const resolved = (category as VideoErrorCategory) in COPY
    ? (category as VideoErrorCategory)
    : categorizeVideoError(message);
  return {
    category: resolved,
    detail: message?.trim() || "The provider did not return a reason.",
    ...COPY[resolved],
  };
}
