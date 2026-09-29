import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app-shell";
import { getUsage } from "@/lib/app.functions";

export const Route = createFileRoute("/_authenticated/usage")({
  head: () => ({
    meta: [
      { title: "AI usage — Pellux AI" },
      {
        name: "description",
        content: "See every chat message and image you generated, with models and token counts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsagePage,
});

const RANGES = [7, 14, 30] as const;

type Entry = {
  key: string;
  at: string;
  label: string;
  model: string;
  provider: string;
  detail: string;
};

function pelluxLabel(value: string | null) {
  if (!value) return "—";
  const lower = value.toLowerCase();
  if (lower.includes("image")) return "Pellux Image";
  if (lower.includes("video") || lower.includes("veo")) return "Pellux Video";
  if (lower.includes("gemini") || lower.includes("openai") || lower.includes("gpt")) return "Pellux AI";
  return value;
}

function UsagePage() {
  const [days, setDays] = useState<number>(30);
  const usage = useQuery({
    queryKey: ["usage", days],
    queryFn: () => getUsage({ data: { days } }),
  });

  const data = usage.data;
  const entries: Entry[] = [
    ...(data?.recent ?? []).map((row, i) => ({
      key: `u-${i}-${row.created_at}`,
      at: row.created_at,
      label: row.operation ?? "request",
      model: pelluxLabel(row.model),
      provider: pelluxLabel(row.provider),
      detail: `${row.input_tokens ?? 0} in / ${row.output_tokens ?? 0} out tokens`,
    })),
    ...(data?.generations ?? []).map((row) => ({
      key: `g-${row.id}`,
      at: row.created_at,
      label: row.type === "video" ? "video" : "image",
      model: pelluxLabel(row.model),
      provider: pelluxLabel(row.provider),
      detail: `${row.status}${row.prompt ? ` — ${row.prompt}` : ""}`,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title="AI usage"
        description="Every chat message and image generation, so you can keep an eye on your Pellux AI allowance."
      />

      <div className="mb-4 flex gap-2">
        {RANGES.map((range) => (
          <Button
            key={range}
            size="sm"
            variant={days === range ? "default" : "outline"}
            onClick={() => setDays(range)}
          >
            Last {range} days
          </Button>
        ))}
      </div>

      {usage.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading your usage…
        </p>
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-4">
            <Stat label="Requests" value={String(data?.total ?? 0)} />
            <Stat label="Words in" value={String(data?.inputTokens ?? 0)} />
            <Stat label="Words out" value={String(data?.outputTokens ?? 0)} />
            <Stat label="Images & videos" value={String(data?.generations?.length ?? 0)} />
          </div>

          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">What</th>
                  <th className="px-3 py-2">Model</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                      Nothing yet — send a chat message or generate an image and it will appear here.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => (
                    <tr key={entry.key} className="border-t border-border">
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                        {new Date(entry.at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 capitalize">{entry.label}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {entry.provider} · {entry.model}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{entry.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
