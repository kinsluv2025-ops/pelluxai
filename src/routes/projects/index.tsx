import { createFileRoute, redirect } from "@tanstack/react-router";

// Compatibility only: saved alerts, emails and bookmarks still use this URL.
export const Route = createFileRoute("/projects/")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/build",
      search: location.search,
      hash: location.hash,
      replace: true,
      statusCode: 301,
    });
  },
});