import { describe, it, expect } from "vitest";
import { validateApk, APK_MAX_BYTES } from "./vibesave-apk";
describe("APK validation", () => {
  it("accepts an Android APK", () => expect(() => validateApk("VibeSave.apk", 1000, ["AndroidManifest.xml", "classes.dex"])).not.toThrow());
  it("rejects renamed non-Android archives", () => expect(() => validateApk("VibeSave.apk", 1000, ["index.html"])).toThrow("not an Android APK"));
  it("rejects non-APK extensions", () => expect(() => validateApk("app.zip", 1000, ["AndroidManifest.xml"])).toThrow(".apk"));
  it("rejects files over 50 MB", () => expect(() => validateApk("app.apk", APK_MAX_BYTES + 1, ["AndroidManifest.xml"])).toThrow("50 MB"));
  it("rejects empty files", () => expect(() => validateApk("app.apk", 0, ["AndroidManifest.xml"])).toThrow("50 MB"));
});