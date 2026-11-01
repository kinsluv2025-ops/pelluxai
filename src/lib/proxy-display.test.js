import { expect, test } from "bun:test";
import { maskProxyAddress } from "./proxy-display";

test("saved URL proxy passwords are masked without hiding the host", () => {
  expect(maskProxyAddress("http://demo:fake-password@proxy.example:80")).toBe("http://demo:••••••••@proxy.example:80");
  expect(maskProxyAddress("demo:fake:password@proxy.example:80")).toBe("demo:••••••••@proxy.example:80");
});

test("saved colon-format proxy passwords are fully masked", () => {
  expect(maskProxyAddress("proxy.example:80:demo:fake:password")).toBe("proxy.example:80:demo:••••••••");
});

test("proxy addresses without credentials remain readable", () => {
  expect(maskProxyAddress("46.203.30.107")).toBe("46.203.30.107");
  expect(maskProxyAddress("proxy.example:80")).toBe("proxy.example:80");
  expect(maskProxyAddress("")).toBe("");
});

test("unrecognised credentials fail closed", () => {
  expect(maskProxyAddress("demo@proxy.example:80")).toBe("Proxy configured");
});