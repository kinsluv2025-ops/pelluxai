/** Apps whose owner closed new account creation; existing accounts still sign in. Checked server-side in project-auth. */
export const SIGNUP_CLOSED_PROJECTS: ReadonlySet<string> = new Set([
  "4cbbd551-5c10-459f-816c-90bfaa1ef40a", // VibeSave
]);

export const isSignupClosed = (projectId: string) => SIGNUP_CLOSED_PROJECTS.has(projectId);
