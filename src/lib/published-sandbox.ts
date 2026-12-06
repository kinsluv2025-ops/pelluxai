/** File downloads do not grant access to the host's cookies or storage. */
export function publishedSandbox(ownOrigin = false) {
  const permissions = "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";
  return ownOrigin ? `${permissions} allow-same-origin` : permissions;
}