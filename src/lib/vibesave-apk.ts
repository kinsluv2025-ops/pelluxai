export const APK_PROJECT = "4cbbd551-5c10-459f-816c-90bfaa1ef40a";
export const APK_MAX_BYTES = 50 * 1024 * 1024;
export function validateApk(name: string, size: number, entries: string[]) {
  if (!/\.apk$/i.test(name)) throw new Error("Choose an Android .apk file.");
  if (size <= 0 || size > APK_MAX_BYTES) throw new Error("Choose an APK under 50 MB.");
  if (!entries.includes("AndroidManifest.xml")) throw new Error("This file is not an Android APK.");
}