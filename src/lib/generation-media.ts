/** Inline media belongs on a raw HTTP response, not in a serialized gallery. */
export function generationOutputUrl(id: string, outputUrl: string | null) {
  return outputUrl?.startsWith("data:")
    ? `/api/generations/${encodeURIComponent(id)}/media`
    : outputUrl;
}

export function isPrivateGenerationMedia(url: string) {
  return /^\/api\/generations\/[0-9a-f-]+\/media$/i.test(url);
}