/** Apps whose owner closed new account creation; existing accounts still sign in. Checked server-side in project-auth. */
export const SIGNUP_CLOSED_PROJECTS: ReadonlySet<string> = new Set([
  "4cbbd551-5c10-459f-816c-90bfaa1ef40a", // VibeSave
]);

export const isSignupClosed = (projectId: string) => SIGNUP_CLOSED_PROJECTS.has(projectId);

/** Apps where only the Pellux project owner's own email may create an account (owner-run dashboards such as a trading bot). */
export const OWNER_ONLY_SIGNUP_PROJECTS: ReadonlySet<string> = new Set([
  "251ad423-3c6b-4c0d-9bb1-20a19ad38453", // Ghdtrade one
]);

/** True when this sign-up may go ahead. Owner-only apps fail closed when the owner's email is unknown. */
export function signupAllowedFor(projectId: string, email: string | null | undefined, ownerEmail: string | null | undefined) {
  if (isSignupClosed(projectId)) return false;
  if (!OWNER_ONLY_SIGNUP_PROJECTS.has(projectId)) return true;
  if (!email || !ownerEmail) return false;
  return email.trim().toLowerCase() === ownerEmail.trim().toLowerCase();
}
