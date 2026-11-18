import { describe, expect, it } from "vitest";
import { assertBuilderEnabled, builderControlsFrom } from "./builder-controls";

describe("project-agent controls", () => {
  it("blocks project AI when the admin turns it off", () => {
    expect(() => assertBuilderEnabled(builderControlsFrom({ builderControls: { enabled: false } }))).toThrow("Project AI is turned off");
  });
  it("disables only the selected coding provider", () => {
    expect(builderControlsFrom({ builderControls: { providers: { openai: false } } }).providers).toEqual({ openai: false, gemini: true, grok: true, lovable: true });
  });
  it("keeps existing builds enabled until an admin changes the settings", () => {
    expect(builderControlsFrom({}).enabled).toBe(true);
  });
});
import { primaryBuilderFrom } from "./builder-controls";
describe("primary builder", () => {
  it("defaults to Grok", () => expect(primaryBuilderFrom({})).toBe("grok"));
  it("keeps the admin's choice", () => expect(primaryBuilderFrom({ builderControls: { primary: "platform" } })).toBe("platform"));
});
