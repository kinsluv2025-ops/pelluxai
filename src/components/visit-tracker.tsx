import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { createClientId } from "@/lib/client-id";

/** Sends one anonymous beacon per page view for the Admin Analytics tab. */
export function VisitTracker() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    if (path.startsWith("/admin")) return;
    // Optional analytics must never break the page, even with blocked storage.
    try {
      let sid = "";
      try { sid = sessionStorage.getItem("pellux_sid") ?? ""; } catch { /* storage blocked */ }
      if (!sid) {
        sid = createClientId();
        try { sessionStorage.setItem("pellux_sid", sid); } catch { /* use this visit's ID */ }
      }
      const body = JSON.stringify({ s: sid, p: path, r: document.referrer });
      void fetch("/api/public/visit", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => undefined);
    } catch { /* Analytics is best-effort, including synchronous browser failures. */ }
  }, [path]);
  return null;
}
