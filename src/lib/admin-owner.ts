/** The only account allowed into the Pellux AI Admin panel. */
export const OWNER_EMAIL = "kinsluv2025@gmail.com";
export function isOwnerEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === OWNER_EMAIL;
}
