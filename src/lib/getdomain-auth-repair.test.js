import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { repairGetDomainAuthScript } from "./getdomain-auth-repair";

const recovery = readFileSync(new URL("../project-templates/getdomain/auth-recovery.js", import.meta.url), "utf8");
describe("truncated GetDomain auth recovery", () => {
  it("restores callable sign-in handlers from a truncated saved auth section", () => {
    const broken = "let authMode = 'signin';\n// All GetDomain auth entry points use the same visible, closable popup.\nlet getDomainAuthBusy";
    const context = vm.createContext({});
    vm.runInContext(repairGetDomainAuthScript(broken, recovery), context);
    expect(typeof context.openAuthModal).toBe("function");
    expect(typeof context.handleAuthSubmit).toBe("function");
    expect(typeof context.restoreGetDomainHeader).toBe("function");
  });
  it("can be reapplied without redeclaring the shared sign-in state", () => {
    const once = repairGetDomainAuthScript(recovery, recovery);
    const context = vm.createContext({});
    expect(() => vm.runInContext(repairGetDomainAuthScript(once, recovery), context)).not.toThrow();
    expect(typeof context.handleAuthSubmit).toBe("function");
  });
});