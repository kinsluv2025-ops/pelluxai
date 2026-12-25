/** Longest project name the app accepts. */
export const PROJECT_NAME_MAX = 80;

const SUFFIX = " (Copy)";

/** Default name offered for a duplicate: "<name> (Copy)", shortened so it always fits. */
export function duplicateName(name: string): string {
  const base = name.trim() || "Untitled project";
  return `${base.slice(0, PROJECT_NAME_MAX - SUFFIX.length).trimEnd()}${SUFFIX}`;
}
