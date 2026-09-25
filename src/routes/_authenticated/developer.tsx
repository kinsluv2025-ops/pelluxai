import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/app-shell";
import { DeveloperKeysPanel } from "@/components/developer-keys";

export const Route = createFileRoute("/_authenticated/developer")({
  head: () => ({
    meta: [
      { title: "Developer API — One Click AI" },
      {
        name: "description",
        content: "Create and revoke personal API keys for calling One Click AI from your own software.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeveloperPage,
});

function DeveloperPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <PageHeader
        title="Developer API"
        description="Create a public API key and call One Click AI from anywhere."
      />
      <DeveloperKeysPanel />
    </div>
  );
}
