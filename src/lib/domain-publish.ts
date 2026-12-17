/** Save first; a failed save must never publish. Report partial success honestly. */
export async function publishWithDomain(save: (() => Promise<unknown>) | undefined, publish: () => Promise<unknown>) {
  if (save) await save();
  try {
    return await publish();
  } catch (error) {
    if (save) throw new Error("Domain saved, but publishing failed. Retry Publish. DNS and SSL still need verification.");
    throw error;
  }
}