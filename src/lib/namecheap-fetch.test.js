import { expect, test } from "vitest";
import { namecheapFetch } from "./namecheap-fetch.server";

test("an invalid saved proxy is refused instead of silently going direct", async () => {
  await expect(namecheapFetch({ PROXY: "localhost:80:u:p" }, "https://api.sandbox.namecheap.com/xml.response")).rejects.toThrow(/proxy/i);
});
