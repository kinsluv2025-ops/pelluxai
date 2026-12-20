import { createServerFn } from "@tanstack/react-start";

import { requireActiveUser } from "@/lib/active-user.server";
import { publicConnectors } from "@/lib/connectors";

/** Connectors switched on in Admin, by name and kind only. Keys, addresses and key hints never leave the server. */
export const listAvailableConnectors = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async () => {
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const blob = await readSettingsBlob();
    return { connectors: publicConnectors(blob["connectors"]) };
  });
