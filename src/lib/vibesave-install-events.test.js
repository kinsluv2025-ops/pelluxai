import { describe, it, expect } from "vitest";
import { cleanInstallEvent, summarizeInstallEvents } from "./vibesave-install-events.server";

describe("VibeSave install analytics", () => {
  it("accepts only the three install events", () => {
    expect(cleanInstallEvent({ event: "click", guide: "Samsung Internet" })).toEqual({ event: "click", guide: "Samsung Internet" });
    expect(cleanInstallEvent({ event: "hack" })).toBeNull();
  });
  it("counts clicks, instructions per browser and installs", () => {
    const s = summarizeInstallEvents([
      { event: "click", guide: "A" }, { event: "click", guide: "A" },
      { event: "instructions", guide: "iPhone / iPad (Safari)" }, { event: "installed", guide: null },
    ]);
    expect(s).toMatchObject({ click: 2, instructions: 1, installed: 1, rate: 50 });
    expect(s.guides).toEqual([{ guide: "iPhone / iPad (Safari)", count: 1 }]);
  });
});
