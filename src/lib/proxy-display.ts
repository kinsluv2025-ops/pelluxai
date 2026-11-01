/** Display-only masking; never save this result as a proxy credential. */
export function maskProxyAddress(value: string): string {
  const address = value.trim();
  if (!address) return "";
  const at = address.lastIndexOf("@");
  if (at >= 0) {
    const schemeEnd = address.indexOf("://");
    const credentialsStart = schemeEnd >= 0 ? schemeEnd + 3 : 0;
    const colon = address.indexOf(":", credentialsStart);
    if (colon >= credentialsStart && colon < at) {
      return `${address.slice(0, colon + 1)}••••••••${address.slice(at)}`;
    }
    return "Proxy configured";
  }
  const parts = address.split(":");
  if (parts.length >= 4 && /^\d+$/.test(parts[1] ?? "")) {
    return `${parts.slice(0, 3).join(":")}:••••••••`;
  }
  // Unrecognised credential formats fail closed instead of displaying a password.
  if (parts.length > 2 && !address.startsWith("http://") && !address.startsWith("https://")) {
    return "Proxy configured";
  }
  return address;
}