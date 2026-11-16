/** Never acknowledge a code until the managed sender accepts it. */
export async function deliverProjectCode(send: () => Promise<{ sent: boolean; reason?: string }>) {
  const result = await send();
  if (!result.sent) {
    throw Object.assign(new Error("Code email was not sent"), { code: result.reason ?? "send_failed" });
  }
}

export function codeDeliveryMessage(error: unknown): string {
  const details = typeof error === "object" && error !== null ? error as { code?: string; status?: number; retryAfterSeconds?: number } : {};
  if (details.code === "domain_not_verified") {
    return "We couldn't send your code because the email sender is still being verified. Please try again later.";
  }
  if (details.code === "no_matching_sender" || details.code === "emails_disabled") {
    return "We couldn't send your code because email sending is unavailable. Please contact the app owner.";
  }
  if (details.code === "recipient_suppressed") {
    return "We couldn't send a code to this email address because delivery is blocked. Please contact the app owner.";
  }
  if (details.status === 429) {
    const seconds = Math.max(1, Math.ceil(details.retryAfterSeconds ?? 60));
    return `Too many email requests. Please wait ${seconds} seconds before requesting another code.`;
  }
  return "We couldn't send your code email. Please try again in a minute. If it keeps failing, contact the app owner.";
}