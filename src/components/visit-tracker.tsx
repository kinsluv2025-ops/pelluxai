import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";

/** Sends one anonymous beacon per page view for the Admin Analytics tab. */
export function VisitTracker() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    if (path.startsWith("/admin")) return;
    let sid = "";
    try { sid = sessionStorage.getItem("pellux_sid") ?? ""; if (!sid) { sid = crypto.randomUUID(); sessionStorage.setItem("pellux_sid", sid); } } catch { sid = crypto.randomUUID(); }
    const body = JSON.stringify({ s: sid, p: path, r: document.referrer });
    void fetch("/api/public/visit", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => undefined);
  }, [path]);
  return null;
}
