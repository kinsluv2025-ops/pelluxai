/** Provider failures are handled service errors, not failures of the app gateway. */
export function voiceProviderError(status: number) {
  if (status === 401 || status === 403) {
    return {
      status: 503,
      message: "ElevenLabs refused the saved key or its permissions. Check the ElevenLabs key in Admin. Your credits were returned.",
    };
  }
  if (status === 402 || status === 429) {
    return {
      status: 503,
      message: "ElevenLabs has reached its quota or request limit. Check your ElevenLabs plan or try again later. Your credits were returned.",
    };
  }
  return {
    status: 503,
    message: "The voice service couldn't make this audio. Please try again later. Your credits were returned.",
  };
}