/** Server-only helpers for per-project AI keys used by the project builder and admin. */
export type ProjectKeyProvider = "openai" | "gemini" | "grok" | "lovable";

export const PROJECT_KEY_COLUMNS: Record<ProjectKeyProvider, string> = {
  openai: "openai_api_key",
  gemini: "gemini_api_key",
  grok: "grok_api_key",
  lovable: "lovable_api_key",
};

const ENDPOINTS: Record<ProjectKeyProvider, { chat: string; models: string; model: string }> = {
  openai: { chat: "https://api.openai.com/v1/chat/completions", models: "https://api.openai.com/v1/models", model: "gpt-4o-mini" },
  gemini: {
    chat: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    models: "https://generativelanguage.googleapis.com/v1beta/openai/models",
    model: "gemini-3.8-flash",
  },
  grok: { chat: "https://api.x.ai/v1/chat/completions", models: "https://api.x.ai/v1/models", model: "" },
  lovable: {
    chat: "https://ai.gateway.lovable.dev/v1/chat/completions",
    models: "https://ai.gateway.lovable.dev/v1/models",
    model: "google/gemini-3.8-flash",
  },
};

export type KeyHealth = "active" | "invalid" | "quota" | "unreachable";

/** Live check of a key. Never returns or logs key material. */
export async function testProjectKey(provider: ProjectKeyProvider, key: string): Promise<KeyHealth> {
  const res = await fetch(ENDPOINTS[provider].models, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res) return "unreachable";
  await res.body?.cancel();
  if (res.ok) return "active";
  if (res.status === 402 || res.status === 429) return "quota";
  if (res.status === 400 || res.status === 401 || res.status === 403) return "invalid";
  return "unreachable";
}

/** Project builder order: OpenAI → Gemini → Grok → Lovable, using the project's own keys. */
export const BUILD_ORDER: ProjectKeyProvider[] = ["openai", "gemini", "grok", "lovable"];

/** Resolve only text models actually available to this credential; never guess a provider ID. */
export async function availableGrokBuildModel(key: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(ENDPOINTS.grok.models, {
    headers: { Authorization: `Bearer ${key}` },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`project-key grok models ${response.status}`);
  }
  const payload = await response.json() as { data?: Array<{ id?: string }> };
  const ids = (payload.data ?? []).flatMap(row => typeof row.id === "string" && /^grok-/.test(row.id) && !/image|video|audio|vision|imagine|build/i.test(row.id) ? [row.id] : []);
  const preferred = ["grok-4-1-fast-non-reasoning", "grok-4-fast-non-reasoning", "grok-3-mini", "grok-3", "grok-2-latest"];
  const chosen = preferred.find(id => ids.includes(id)) ?? ids.sort()[0];
  if (!chosen) throw new Error("No Grok text model is available for this key.");
  return chosen;
}

export async function projectKeyText(
  provider: ProjectKeyProvider,
  key: string,
  messages: Array<{ role: string; content: string }>,
  model?: string,
  signal?: AbortSignal,
  onText?: (text: string) => void,
): Promise<string> {
  const ep = ENDPOINTS[provider];
  const selectedModel = provider === "grok" ? await availableGrokBuildModel(key, signal) : provider === "lovable" && model ? model : ep.model;
  const res = await fetch(ep.chat, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: selectedModel, messages, ...(onText ? { stream: true } : {}) }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`project-key ${provider} ${res.status}`);
  }
  if (onText && res.body) {
    const { readChatStream } = await import("@/lib/chat-stream");
    let got = "";
    try {
      got = (await readChatStream(res.body, (t) => { got = t; onText(t); }, signal)).text;
    } catch (error) {
      signal?.throwIfAborted();
      if (!got.trim()) throw error;
    }
    if (!got.trim()) throw new Error(`project-key ${provider} empty`);
    return got;
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = json.choices?.[0]?.message?.content ?? "";
  if (!content) throw new Error(`project-key ${provider} empty`);
  return content;
}

export async function getBuilderFallback(): Promise<boolean> {
  try {
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const blob = await readSettingsBlob();
    return blob["builderPlatformFallback"] !== false;
  } catch {
    return true;
  }
}
