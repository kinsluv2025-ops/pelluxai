import { describe, expect, it } from "vitest";
import { isSignupClosed } from "./project-signup-closed";

describe("closed app sign-up", () => {
  it("blocks new VibeSave accounts", () => expect(isSignupClosed("4cbbd551-5c10-459f-816c-90bfaa1ef40a")).toBe(true));
  it("leaves other apps open", () => expect(isSignupClosed("b982a485-6ccf-4e89-bc4b-81022e272ed4")).toBe(false));
});
